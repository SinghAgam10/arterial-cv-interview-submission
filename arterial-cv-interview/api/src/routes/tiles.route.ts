import { errorResponse, withCors } from '../http/json';
import type { DetectionTilesService } from '../services/detection-tiles.service';
import {
  detectionClassFilterSchema,
  tileParamsSchema,
} from './detections.schemas';

// GET /tiles/detections/{z}/{x}/{y}.pbf — validate coords, return binary map tile (MVT)
export async function handleDetectionTile(params: {
  request: Request;
  service: DetectionTilesService;
  z: string;
  x: string;
  y: string;
}): Promise<Response> {
  // z/x/y come from URL path as strings; must be valid slippy-map tile indices
  const tileParamsResult = tileParamsSchema.safeParse({
    z: params.z,
    x: params.x,
    y: params.y,
  });
  if (!tileParamsResult.success) {
    return errorResponse(
      400,
      'invalid_tile_params',
      tileParamsResult.error.flatten(),
    );
  }

  // Same optional ?classLabel= filter as /detections.geojson
  const url = new URL(params.request.url);
  const classLabel = url.searchParams.get('classLabel');
  const filterResult = detectionClassFilterSchema.safeParse({
    classLabel: classLabel ?? undefined,
  });
  if (!filterResult.success) {
    return errorResponse(400, 'validation_error', filterResult.error.flatten());
  }

  const result = await params.service.getTile( // Calls the getTile function in the detection-tiles.service.ts file, returns binary MVT bytes from PostGIS
    tileParamsResult.data,
    filterResult.data,
  );

  if (!result.ok) {
    return errorResponse(result.status, result.message);
  }

  // Binary protobuf tile, not JSON
  // Wrapped in CORS so viewer can fetch from different port
  return withCors(
    new Response(result.body, {
      headers: {
        'content-type': result.contentType,
      },
    }),
  );
}
