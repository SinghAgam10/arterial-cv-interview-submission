import { sql as drizzleSql } from 'drizzle-orm';

import type { DbClient } from '../db/client';
import { importBatches } from '../db/schema';
import type { NormalizedPrediction } from '../routes/detections.schemas';

export type ImportBatchCounts = {
  imported: number;
  skipped: number;
  failed: number;
};

export class ImportBatchesRepository {
  public constructor(private readonly db: DbClient) {}

  public async upsertImportBatch(
    payload: NormalizedPrediction,
    counts: ImportBatchCounts,
  ): Promise<void> {
    const sourceSummary = {
      imageCount: payload.images.length,
      detectionCount: payload.images.reduce(
        (total, image) => total + image.detections.length,
        0,
      ),
      imagesWithLocation: payload.images.filter((image) => image.location)
        .length,
      imagesMissingLocation: payload.images.filter((image) => !image.location)
        .length,
    };

    await this.db
      .insert(importBatches)
      .values({
        batchId: payload.batchId,
        model: payload.model,
        sourceSummary,
        status: 'complete',
        importedCount: counts.imported,
        skippedCount: counts.skipped,
        failedCount: counts.failed,
      })
      .onConflictDoUpdate({
        target: importBatches.batchId,
        set: {
          model: payload.model,
          sourceSummary,
          status: 'complete',
          importedCount: counts.imported,
          skippedCount: counts.skipped,
          failedCount: counts.failed,
          updatedAt: drizzleSql`now()`,
        },
      });
  }
}
