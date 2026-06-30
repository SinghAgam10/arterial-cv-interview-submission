import { sql as drizzleSql } from 'drizzle-orm';

import type { DbClient } from '../db/client';
import { sourceImages } from '../db/schema';
import type { NormalizedImage } from '../routes/detections.schemas';

export class SourceImagesRepository {
  public constructor(private readonly db: DbClient) {}

  public async upsertImages(params: {
    batchId: string;
    images: Array<NormalizedImage>;
  }): Promise<void> {
    if (params.images.length === 0) {
      return;
    }

    await this.db
      .insert(sourceImages)
      .values(
        params.images.map((image) => ({
          batchId: params.batchId,
          imageId: image.imageId,
          sourcePath: image.sourcePath,
          location: image.location,
          locationStatus: image.location ? 'present' : 'missing',
        })),
      )
      .onConflictDoUpdate({
        target: [sourceImages.batchId, sourceImages.imageId],
        set: {
          sourcePath: drizzleSql`excluded.source_path`,
          location: drizzleSql`excluded.location`,
          locationStatus: drizzleSql`excluded.location_status`,
          updatedAt: drizzleSql`now()`,
        },
      });
  }
}
