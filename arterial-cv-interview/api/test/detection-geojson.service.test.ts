// Service layer test — real DetectionGeoJsonService, mock repository (no PostGIS).
// Sits between route tests (mock service) and repository tests (real DB).

import { describe, expect, test } from 'bun:test';

import type { DetectionsRepository } from '../src/repositories/detections.repository';
import { DetectionGeoJsonService } from '../src/services/detection-geojson.service';
import { validFeature } from './fixtures';

describe('DetectionGeoJsonService', () => {
  test('maps repository features into a FeatureCollection', async () => {
    // record the filter argument passed to the repository
    let receivedFilter: { classLabel?: string } | undefined;

    // Mock repo — only listGeoJsonFeatures is implemented; rest unused
    const repository = {
      listGeoJsonFeatures: async (filter: { classLabel?: string }) => {
        receivedFilter = filter;
        return [validFeature]; // pretend DB returned one row as GeoJSON Feature
      },
    } as unknown as DetectionsRepository;

    // Real service class, fake repo injected via constructor
    const service = new DetectionGeoJsonService(repository);
    const collection = await service.getFeatureCollection({
      classLabel: 'vehicle',
    });

    // Service should forward filter unchanged to repository
    expect(receivedFilter).toEqual({ classLabel: 'vehicle' });
    // Service wraps repo rows in standard GeoJSON FeatureCollection envelope
    expect(collection.type).toBe('FeatureCollection');
    expect(collection.features).toHaveLength(1);
    // Feature data passes through from repository (no field dropped/renamed)
    expect(collection.features[0]?.properties.detectionId).toBe(
      validFeature.properties.detectionId,
    );
  });
});
