// Schema unit tests — no HTTP server, no database.
// These call Zod directly to verify the API's input contracts.

import { describe, expect, test } from 'bun:test';

import {
  detectionClassFilterSchema,
  normalizedPredictionSchema,
  tileParamsSchema,
} from '../src/routes/detections.schemas';
import { validPrediction } from './fixtures';

// Import payload shape (predict.py → POST /detections/import)
describe('normalizedPredictionSchema', () => {
  test('accepts a valid prediction payload', () => {
    // safeParse returns { success, data? | error? } instead of throwing
    const parsed = normalizedPredictionSchema.safeParse(validPrediction);
    expect(parsed.success).toBe(true);
  });

  test('rejects payloads with missing required fields', () => {
    // batchId alone is not enough — model + images[] are required
    const parsed = normalizedPredictionSchema.safeParse({ batchId: 'x' });
    expect(parsed.success).toBe(false);
  });

  test('allows null image location', () => {
    // fixtures.ts image #2 has location: null (no GPS on that frame)
    const parsed = normalizedPredictionSchema.safeParse(validPrediction);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.images[1]?.location).toBeNull();
    }
  });
});

// Query param shape for GET /detections.geojson?classLabel=...
describe('detectionClassFilterSchema', () => {
  test('accepts an optional class label', () => {
    // No filter = return all classes
    expect(detectionClassFilterSchema.safeParse({}).success).toBe(true);
    // With filter = only that classLabel
    expect(
      detectionClassFilterSchema.safeParse({ classLabel: 'vehicle' }).success,
    ).toBe(true);
  });
});

// Path params for GET /tiles/detections/:z/:x/:y.pbf (after string→number transform)
describe('tileParamsSchema', () => {
  test('rejects tile coordinates outside the valid range for z', () => {
    // At z=14, valid x/y are 0..(2^14 - 1). x=99999 is out of range.
    const parsed = tileParamsSchema.safeParse({ z: 14, x: 99999, y: 1 });
    expect(parsed.success).toBe(false);
  });
});
