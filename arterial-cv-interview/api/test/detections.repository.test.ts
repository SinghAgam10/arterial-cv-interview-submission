// Integration test — hits real PostGIS via db client (docker compose must be running).
// Unlike route/service tests, this cannot mock SQL: we need to prove ON CONFLICT dedup works.

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { sql as drizzleSql } from 'drizzle-orm';

import { db } from '../src/db/client';
import { DetectionsRepository } from '../src/repositories/detections.repository';
import { ImportBatchesRepository } from '../src/repositories/import-batches.repository';
import { SourceImagesRepository } from '../src/repositories/source-images.repository';
import { validPrediction } from './fixtures';

// Unique batch id per test run so parallel/repeated runs don't collide
const testBatchId = `batch-repo-test-${Date.now()}`;

describe('DetectionsRepository.insertDetections', () => {
  beforeAll(async () => {
    // Mirror real import flow: batch + source image rows must exist first
    // (same order as detection-import.service.ts, minus actual detection inserts)
    const payload = {
      ...validPrediction,
      batchId: testBatchId,
      images: [
        {
          ...validPrediction.images[0]!,
          detections: [
            {
              ...validPrediction.images[0]!.detections[0]!,
              // detectionId must match what the test inserts below
              detectionId: `${testBatchId}:img-test-001:vehicle:0`,
            },
          ],
        },
      ],
    };

    await new ImportBatchesRepository(db).upsertImportBatch(payload, {
      imported: 0,
      skipped: 0,
      failed: 0,
    });
    await new SourceImagesRepository(db).upsertImages({
      batchId: testBatchId,
      images: payload.images,
    });
  });

  afterAll(async () => {
    // Delete test batch; source_images cascade via FK onDelete: 'cascade'
    await db.execute(
      drizzleSql`DELETE FROM import_batches WHERE batch_id = ${testBatchId}`,
    );
  });

  test('skips duplicate detection ids on re-insert', async () => {
    const repository = new DetectionsRepository(db);

    // Row shape insertDetections expects (batchId/imageId added vs fixture detection)
    const detection = {
      ...validPrediction.images[0]!.detections[0]!,
      detectionId: `${testBatchId}:img-test-001:vehicle:0`,
      batchId: testBatchId,
      imageId: 'img-test-001',
    };

    // insertDetections uses INSERT ... ON CONFLICT (detection_id) DO NOTHING
    const first = await repository.insertDetections([detection]);
    const second = await repository.insertDetections([detection]);

    expect(first.imported).toBe(1);
    expect(first.skipped).toBe(0);
    expect(second.imported).toBe(0);
    expect(second.skipped).toBe(1);
  });
});
