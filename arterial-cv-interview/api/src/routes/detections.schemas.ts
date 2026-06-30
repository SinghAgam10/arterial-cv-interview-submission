import { z } from 'zod';

const longitudeSchema = z.number().min(-180).max(180);
const latitudeSchema = z.number().min(-90).max(90);

const positionSchema = z.tuple([longitudeSchema, latitudeSchema]);

const linearRingSchema = z.array(positionSchema).min(4).superRefine(
  (ring, ctx) => {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (!first || !last || first[0] !== last[0] || first[1] !== last[1]) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'polygon rings must be closed',
      });
    }
  },
);

export const pointGeometrySchema = z.strictObject({
  type: z.literal('Point'),
  coordinates: positionSchema,
});

export const polygonGeometrySchema = z.strictObject({
  type: z.literal('Polygon'),
  coordinates: z.array(linearRingSchema).min(1),
});

export const imageLocationSchema = z.strictObject({
  longitude: longitudeSchema,
  latitude: latitudeSchema,
  heading: z.number().nullable().optional(),
  altitude: z.number().nullable().optional(),
  accuracyMeters: z.number().nonnegative().nullable().optional(),
});

export const modelMetadataSchema = z.strictObject({
  family: z.string().trim().min(1),
  name: z.string().trim().min(1),
  version: z.string().trim().min(1).optional(),
  weightsPath: z.string().trim().min(1).optional(),
  confidenceThreshold: z.number().min(0).max(1).optional(),
  runtime: z.record(z.unknown()).optional(),
});

export const normalizedDetectionSchema = z.strictObject({
  detectionId: z.string().trim().min(1),
  classLabel: z.string().trim().min(1),
  confidence: z.number().min(0).max(1),
  centroid: pointGeometrySchema,
  polygon: polygonGeometrySchema.nullable(),
  raw: z.record(z.unknown()),
});

export const normalizedImageSchema = z.strictObject({
  imageId: z.string().trim().min(1),
  sourcePath: z.string().trim().min(1),
  location: imageLocationSchema.nullable(), //Edited this to allow nullable, because some images do not have GPS data
  detections: z.array(normalizedDetectionSchema),
});

export const normalizedPredictionSchema = z.strictObject({
  batchId: z.string().trim().min(1),
  model: modelMetadataSchema,
  images: z.array(normalizedImageSchema).min(1),
});

export const detectionClassFilterSchema = z.strictObject({
  classLabel: z.string().trim().min(1).optional(),
});

const tileCoordinateSchema = z
  .string()
  .regex(/^\d+$/)
  .transform((value) => Number(value))
  .refine((value) => Number.isInteger(value) && value >= 0, {
    message: 'tile coordinate must be a non-negative integer',
  });

export const tileParamsSchema = z.strictObject({
  z: tileCoordinateSchema.refine((value) => value <= 22, {
    message: 'z must be <= 22',
  }),
  x: tileCoordinateSchema,
  y: tileCoordinateSchema,
}).superRefine((tile, ctx) => {
  const maxCoordinate = 2 ** tile.z;
  if (tile.x >= maxCoordinate) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'x is outside the valid range for z',
      path: ['x'],
    });
  }
  if (tile.y >= maxCoordinate) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'y is outside the valid range for z',
      path: ['y'],
    });
  }
});

export type NormalizedPrediction = z.infer<
  typeof normalizedPredictionSchema
>;
export type NormalizedImage = z.infer<typeof normalizedImageSchema>;
export type NormalizedDetection = z.infer<typeof normalizedDetectionSchema>;
export type DetectionClassFilter = z.infer<
  typeof detectionClassFilterSchema
>;
export type TileParams = z.infer<typeof tileParamsSchema>;
