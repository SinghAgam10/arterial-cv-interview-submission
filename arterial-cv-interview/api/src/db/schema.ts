import {
  customType,
  doublePrecision,
  geometry,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export type JsonRecord = Record<string, unknown>;

export type ImageLocation = {
  longitude: number;
  latitude: number;
  heading?: number | null;
  altitude?: number | null;
  accuracyMeters?: number | null;
};

const polygonGeometry = customType<{
  data: unknown;
  driverData: string;
}>({
  dataType() {
    return 'geometry(Polygon, 4326)';
  },
});

const timestamps = {
  createdAt: timestamp('created_at', {
    mode: 'string',
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', {
    mode: 'string',
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
};

export const importBatches = pgTable('import_batches', {
  batchId: text('batch_id').primaryKey(),
  model: jsonb('model').$type<JsonRecord>().notNull(),
  sourceSummary: jsonb('source_summary').$type<JsonRecord>().notNull().default({}),
  status: text('status').notNull().default('complete'),
  importedCount: integer('imported_count').notNull().default(0),
  skippedCount: integer('skipped_count').notNull().default(0),
  failedCount: integer('failed_count').notNull().default(0),
  ...timestamps,
});

export const sourceImages = pgTable(
  'source_images',
  {
    batchId: text('batch_id')
      .notNull()
      .references(() => importBatches.batchId, { onDelete: 'cascade' }),
    imageId: text('image_id').notNull(),
    sourcePath: text('source_path').notNull(),
    location: jsonb('location').$type<ImageLocation | null>(),
    locationStatus: text('location_status').notNull(),
    ...timestamps,
  },
  (table) => [primaryKey({ columns: [table.batchId, table.imageId] })],
);

export const detections = pgTable('detections', {
  detectionId: text('detection_id').primaryKey(),
  batchId: text('batch_id').notNull(),
  imageId: text('image_id').notNull(),
  classLabel: text('class_label').notNull(),
  confidence: doublePrecision('confidence').notNull(),
  centroid: geometry('centroid', {
    type: 'point',
    srid: 4326,
  }).notNull(),
  polygon: polygonGeometry('polygon'),
  raw: jsonb('raw').$type<JsonRecord>().notNull(),
  ...timestamps,
});

export const detectionMapFeatures = pgTable('detection_map_features', {
  id: text('id'),
  detectionId: text('detection_id'),
  batchId: text('batch_id'),
  imageId: text('image_id'),
  classLabel: text('class_label'),
  confidence: doublePrecision('confidence'),
  geom: geometry('geom', { srid: 4326 }),
});

export type ImportBatchRecord = typeof importBatches.$inferSelect;
export type SourceImageRecord = typeof sourceImages.$inferSelect;
export type DetectionRecord = typeof detections.$inferSelect;
