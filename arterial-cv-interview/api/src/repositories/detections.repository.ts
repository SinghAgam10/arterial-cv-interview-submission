import { sql as drizzleSql } from 'drizzle-orm';

import type { DbClient } from '../db/client';
import type {
  DetectionClassFilter,
  NormalizedDetection,
  TileParams,
} from '../routes/detections.schemas';

export type DetectionInsert = NormalizedDetection & {
  batchId: string;
  imageId: string;
};

export type DetectionFeature = {
  type: 'Feature';
  id: string;
  geometry: unknown;
  properties: {
    detectionId: string;
    batchId: string;
    imageId: string;
    classLabel: string;
    confidence: number;
  };
};

export type DetectionClassCount = {
  classLabel: string;
  count: number;
};

type DetectionInsertJsonRow = {
  detectionId: string;
  batchId: string;
  imageId: string;
  classLabel: string;
  confidence: number;
  centroid: NormalizedDetection['centroid'];
  polygon: NormalizedDetection['polygon'];
  raw: NormalizedDetection['raw'];
};

type TileRow = {
  tile: Uint8Array | ArrayBuffer | string | null;
};

export class DetectionsRepository {
  public constructor(private readonly db: DbClient) {}

  // Bulk insert detections from import; dedup via ON CONFLICT DO NOTHING
  public async insertDetections(
    detections: Array<DetectionInsert>,
  ): Promise<{ imported: number; skipped: number }> {
    if (detections.length === 0) {
      return { imported: 0, skipped: 0 };
    }

    const rows: Array<DetectionInsertJsonRow> = detections.map((detection) => ({
      detectionId: detection.detectionId,
      batchId: detection.batchId,
      imageId: detection.imageId,
      classLabel: detection.classLabel,
      confidence: detection.confidence,
      centroid: detection.centroid,
      polygon: detection.polygon,
      raw: detection.raw,
    }));

    const result = (await this.db.execute(drizzleSql`
      WITH input AS (
        SELECT *
        FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS row(
          "detectionId" text,
          "batchId" text,
          "imageId" text,
          "classLabel" text,
          confidence double precision,
          centroid jsonb,
          polygon jsonb,
          raw jsonb
        )
      ),
      inserted AS (
        INSERT INTO detections (
          detection_id,
          batch_id,
          image_id,
          class_label,
          confidence,
          centroid,
          polygon,
          raw
        )
        SELECT
          "detectionId",
          "batchId",
          "imageId",
          "classLabel",
          confidence,
          ST_SetSRID(ST_GeomFromGeoJSON(centroid::text), 4326)::geometry(Point, 4326),
          CASE
            WHEN polygon IS NULL THEN NULL
            ELSE ST_SetSRID(ST_GeomFromGeoJSON(polygon::text), 4326)::geometry(Polygon, 4326)
          END,
          raw
        FROM input
        ON CONFLICT (detection_id) DO NOTHING
        RETURNING detection_id
      )
      SELECT count(*)::integer AS imported
      FROM inserted
    `)) as Array<{ imported: number }>;

    const imported = result[0]?.imported ?? 0;
    return {
      imported,
      skipped: detections.length - imported,
    };
  }

  // Query detections as GeoJSON Features for /detections.geojson
  public async listGeoJsonFeatures(
    filter: DetectionClassFilter,
  ): Promise<Array<DetectionFeature>> {
    // Optional filter: ?classLabel=vehicle → AND class_label = 'vehicle'; else no extra clause
    const classFilter = filter.classLabel
      ? drizzleSql`AND class_label = ${filter.classLabel}`
      : drizzleSql``;

    const rows = (await this.db.execute(drizzleSql`
      SELECT
        detection_id AS id,
        detection_id AS "detectionId",
        batch_id AS "batchId",
        image_id AS "imageId",
        class_label AS "classLabel",
        confidence,
        -- polygon if present, otherwise centroid point, exported as GeoJSON
        ST_AsGeoJSON(COALESCE(polygon, centroid))::json AS geometry
      FROM detections
      WHERE true
        ${classFilter}
      ORDER BY detection_id ASC
    `)) as Array<{
      id: string;
      detectionId: string;
      batchId: string;
      imageId: string;
      classLabel: string;
      confidence: number;
      geometry: unknown;
    }>;

    // Wrap each DB row as a standard GeoJSON Feature for the viewer
    return rows.map((row) => ({
      type: 'Feature',
      id: row.id,
      geometry: row.geometry,
      properties: {
        detectionId: row.detectionId,
        batchId: row.batchId,
        imageId: row.imageId,
        classLabel: row.classLabel,
        confidence: row.confidence,
      },
    }));
  }

  // GROUP BY class_label for /detections/classes
  public async listClassCounts(): Promise<Array<DetectionClassCount>> {
    const rows = (await this.db.execute(drizzleSql`
      SELECT
        class_label AS "classLabel",
        count(*)::integer AS count
      FROM detections
      GROUP BY class_label
      ORDER BY class_label ASC
    `)) as Array<DetectionClassCount>;

    return rows;
  }

  // Generate Mapbox Vector Tile bytes in PostGIS for /tiles/detections/{z}/{x}/{y}.pbf
  public async getVectorTile(
    params: TileParams,
    filter: DetectionClassFilter,
  ): Promise<ArrayBuffer> {
    const classFilter = filter.classLabel
      ? drizzleSql`AND class_label = ${filter.classLabel}`
      : drizzleSql``;

    const rows = (await this.db.execute(drizzleSql`
      WITH bounds AS (
        SELECT ST_TileEnvelope(${params.z}, ${params.x}, ${params.y}) AS geom
      ),
      mvt_features AS (
        SELECT
          detection_id AS "detectionId",
          batch_id AS "batchId",
          image_id AS "imageId",
          class_label AS "classLabel",
          confidence,
          ST_AsMVTGeom(
            ST_Transform(COALESCE(polygon, centroid), 3857),
            bounds.geom,
            4096,
            64,
            true
          ) AS geom
        FROM detections
        CROSS JOIN bounds
        WHERE COALESCE(polygon, centroid)
          && ST_Transform(bounds.geom, 4326)
          ${classFilter}
      )
      SELECT
        COALESCE(
          ST_AsMVT(mvt_features, 'detection_map_features', 4096, 'geom'),
          ''::bytea
        ) AS tile
      FROM mvt_features
    `)) as Array<TileRow>;

    return toArrayBuffer(rows[0]?.tile ?? new Uint8Array());
  }
}

// Normalize PostGIS bytea/driver formats to ArrayBuffer for HTTP response
function toArrayBuffer(tile: Uint8Array | ArrayBuffer | string): ArrayBuffer {
  if (tile instanceof ArrayBuffer) {
    return tile;
  }

  if (tile instanceof Uint8Array) {
    return tile.buffer.slice(
      tile.byteOffset,
      tile.byteOffset + tile.byteLength,
    ) as ArrayBuffer;
  }

  const hex = tile.startsWith('\\x') ? tile.slice(2) : tile;
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes.buffer;
}
