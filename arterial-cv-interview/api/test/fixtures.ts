import type { NormalizedPrediction } from '../src/routes/detections.schemas';

export const validPrediction: NormalizedPrediction = {
  batchId: 'batch-unit-test',
  model: {
    family: 'yolo',
    name: 'test-model',
    version: 'test-v1',
  },
  images: [
    {
      imageId: 'img-test-001',
      sourcePath: 'data/images/img-test-001.jpg',
      location: {
        longitude: -104.98979,
        latitude: 39.73933,
        heading: 63,
      },
      detections: [
        {
          detectionId: 'batch-unit-test:img-test-001:vehicle:0',
          classLabel: 'vehicle',
          confidence: 0.91,
          centroid: {
            type: 'Point',
            coordinates: [-104.98979, 39.73933],
          },
          polygon: null,
          raw: { maskIndex: 0 },
        },
      ],
    },
    {
      imageId: 'img-test-002',
      sourcePath: 'data/images/img-test-002.jpg',
      location: null,
      detections: [
        {
          detectionId: 'batch-unit-test:img-test-002:vehicle:0',
          classLabel: 'vehicle',
          confidence: 0.77,
          centroid: {
            type: 'Point',
            coordinates: [-104.98958, 39.73946],
          },
          polygon: null,
          raw: { maskIndex: 0 },
        },
      ],
    },
  ],
};

export const validFeature = {
  type: 'Feature' as const,
  id: 'batch-unit-test:img-test-001:vehicle:0',
  geometry: {
    type: 'Point',
    coordinates: [-104.98979, 39.73933],
  },
  properties: {
    detectionId: 'batch-unit-test:img-test-001:vehicle:0',
    batchId: 'batch-unit-test',
    imageId: 'img-test-001',
    classLabel: 'vehicle',
    confidence: 0.91,
  },
};
