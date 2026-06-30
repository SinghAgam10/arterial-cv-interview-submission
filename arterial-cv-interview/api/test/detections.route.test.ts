// Route handler tests — call handlers directly (no HTTP server, no database).
// Services are mocked via deps so we only test routing + validation wiring.

import { describe, expect, test } from 'bun:test';

import {
  handleGetDetectionsGeoJson,
  handleImportDetections,
} from '../src/routes/detections.route';
import type { DetectionClassFilter } from '../src/routes/detections.schemas';
import type { DetectionGeoJsonService } from '../src/services/detection-geojson.service';
import type { DetectionImportService } from '../src/services/detection-import.service';
import { validFeature, validPrediction } from './fixtures';

// POST /detections/import
describe('handleImportDetections', () => {
  test('returns 400 for malformed payloads', async () => {
    // Fake Request object — Bun's Web Request API, same as production
    const response = await handleImportDetections(
      new Request('http://localhost/detections/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bad: true }), // fails normalizedPredictionSchema
      }),
      {
        // Mock import service: if this runs, validation was bypassed (test should fail)
        importService: {
          importBatch: async () => {
            throw new Error('should not import malformed payload');
          },
        } as unknown as DetectionImportService,
        geoJsonService: {} as DetectionGeoJsonService, // unused for import
      },
    );

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe('validation_error');
  });

  test('returns import counts for valid payloads', async () => {
    const response = await handleImportDetections(
      new Request('http://localhost/detections/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(validPrediction), // passes schema from fixtures.ts
      }),
      {
        // Mock returns fixed counts — we're not testing DB insert logic here
        importService: {
          importBatch: async () => ({
            batchId: validPrediction.batchId,
            imported: 1,
            skipped: 1,
            failed: 0,
          }),
        } as unknown as DetectionImportService,
        geoJsonService: {} as DetectionGeoJsonService,
      },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      imported: number;
      skipped: number;
    };
    // Handler jsonResponse()'s whatever importBatch returns
    expect(body.imported).toBe(1);
    expect(body.skipped).toBe(1);
  });
});

// GET /detections.geojson?classLabel=...
describe('handleGetDetectionsGeoJson', () => {
  test('passes class filters to the geojson service', async () => {
    // Spy variable: capture what the handler passes to the service
    let receivedFilter: { classLabel?: string } | undefined;

    const response = await handleGetDetectionsGeoJson(
      new Request('http://localhost/detections.geojson?classLabel=vehicle'),
      {
        importService: {} as DetectionImportService, // unused for geojson
        geoJsonService: {
          getFeatureCollection: async (filter: DetectionClassFilter) => {
            receivedFilter = filter;
            return { type: 'FeatureCollection', features: [validFeature] };
          },
        } as unknown as DetectionGeoJsonService,
      },
    );

    expect(response.status).toBe(200);
    // parseClassFilter() in the route should parse ?classLabel=vehicle → this object
    expect(receivedFilter).toEqual({ classLabel: 'vehicle' });

    const body = (await response.json()) as {
      features: Array<{ properties: { classLabel: string } }>;
    };
    // Handler returns service result as JSON unchanged
    expect(body.features[0]?.properties.classLabel).toBe('vehicle');
  });
});
