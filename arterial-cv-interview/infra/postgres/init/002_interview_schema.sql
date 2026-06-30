CREATE TABLE IF NOT EXISTS import_batches (
  batch_id text PRIMARY KEY,
  model jsonb NOT NULL,
  source_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'complete',
  imported_count integer NOT NULL DEFAULT 0 CHECK (imported_count >= 0),
  skipped_count integer NOT NULL DEFAULT 0 CHECK (skipped_count >= 0),
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS source_images (
  batch_id text NOT NULL REFERENCES import_batches(batch_id) ON DELETE CASCADE,
  image_id text NOT NULL,
  source_path text NOT NULL,
  location jsonb,
  location_status text NOT NULL CHECK (location_status IN ('present', 'missing')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (batch_id, image_id)
);

CREATE TABLE IF NOT EXISTS detections (
  detection_id text PRIMARY KEY,
  batch_id text NOT NULL,
  image_id text NOT NULL,
  class_label text NOT NULL,
  confidence double precision NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  centroid geometry(Point, 4326) NOT NULL,
  polygon geometry(Polygon, 4326),
  raw jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (batch_id, image_id)
    REFERENCES source_images(batch_id, image_id)
    ON DELETE CASCADE,
  CHECK (polygon IS NULL OR ST_IsValid(polygon))
);

CREATE INDEX IF NOT EXISTS detections_centroid_gix
  ON detections USING gist (centroid);

CREATE INDEX IF NOT EXISTS detections_polygon_gix
  ON detections USING gist (polygon);

CREATE INDEX IF NOT EXISTS detections_class_label_idx
  ON detections (class_label);

CREATE INDEX IF NOT EXISTS detections_batch_id_idx
  ON detections (batch_id);

CREATE INDEX IF NOT EXISTS source_images_location_status_idx
  ON source_images (location_status);

CREATE OR REPLACE VIEW detection_map_features AS
SELECT
  detection_id AS id,
  detection_id,
  batch_id,
  image_id,
  class_label,
  confidence,
  COALESCE(polygon, centroid)::geometry(Geometry, 4326) AS geom
FROM detections;
