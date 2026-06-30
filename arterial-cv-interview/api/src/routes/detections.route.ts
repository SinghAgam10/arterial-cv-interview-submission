import { errorResponse, jsonResponse } from '../http/json';
import type { DetectionGeoJsonService } from '../services/detection-geojson.service';
import type { DetectionImportService } from '../services/detection-import.service';
import {
  detectionClassFilterSchema,
  normalizedPredictionSchema,
} from './detections.schemas';

// Services injected by the server (or mocked in tests)
export type DetectionRoutesDeps = {
  geoJsonService: DetectionGeoJsonService;
  importService: DetectionImportService;
};

// Shared helper: parse optional ?classLabel= from GeoJSON and tile URLs
function parseClassFilter(request: Request) {
  const url = new URL(request.url);
  const classLabel = url.searchParams.get('classLabel');

  return detectionClassFilterSchema.safeParse({
    classLabel: classLabel ?? undefined,
  });
}

// POST /detections/import — validate predictions.json shape, then persist via import service
export async function handleImportDetections(
  request: Request,
  deps: DetectionRoutesDeps,
): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, 'invalid_json');
  }

  // Reject malformed payloads before touching PostGIS
  const parsed = normalizedPredictionSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(400, 'validation_error', parsed.error.flatten());
  }

  const result = await deps.importService.importBatch(parsed.data);
  return jsonResponse(result);
}

// GET /detections.geojson — optional ?classLabel= filter, returns FeatureCollection
export async function handleGetDetectionsGeoJson(
  request: Request,
  deps: DetectionRoutesDeps,
): Promise<Response> {
  const filterResult = parseClassFilter(request);
  if (!filterResult.success) {
    return errorResponse(400, 'validation_error', filterResult.error.flatten());
  }

  const collection = await deps.geoJsonService.getFeatureCollection(
    filterResult.data,
  );
  return jsonResponse(collection);
}

// GET /detections/classes — per-class detection counts for the viewer filter UI
export async function handleGetDetectionClasses(
  deps: DetectionRoutesDeps,
): Promise<Response> {
  const result = await deps.geoJsonService.getClassCounts();
  return jsonResponse(result);
}
