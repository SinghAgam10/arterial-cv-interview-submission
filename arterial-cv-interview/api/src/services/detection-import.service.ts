import type { DetectionsRepository } from '../repositories/detections.repository';
import type { ImportBatchesRepository } from '../repositories/import-batches.repository';
import type { SourceImagesRepository } from '../repositories/source-images.repository';
import type { NormalizedPrediction } from '../routes/detections.schemas';

export type ImportDetectionsResult = {
  batchId: string;
  imported: number;
  skipped: number;
  failed: number;
};

type DetectionWriter = Pick<DetectionsRepository, 'insertDetections'>;
type ImportBatchWriter = Pick<ImportBatchesRepository, 'upsertImportBatch'>;
type SourceImageWriter = Pick<SourceImagesRepository, 'upsertImages'>;

export type DetectionImportRepositories = {
  detectionsRepository: DetectionWriter;
  importBatchesRepository: ImportBatchWriter;
  sourceImagesRepository: SourceImageWriter;
};

export type DetectionImportServiceDeps = DetectionImportRepositories & {
  runInTransaction<T>(
    callback: (repositories: DetectionImportRepositories) => Promise<T>,
  ): Promise<T>;
};

export class DetectionImportService {
  public constructor(private readonly deps: DetectionImportServiceDeps) {}

  public async importBatch(
    payload: NormalizedPrediction,
  ): Promise<ImportDetectionsResult> {
    return this.deps.runInTransaction((repositories) =>
      this.importBatchWithRepositories(payload, repositories),
    );
  }

  private async importBatchWithRepositories(
    payload: NormalizedPrediction,
    repositories: DetectionImportRepositories,
  ): Promise<ImportDetectionsResult> {
    const zeroCounts = { imported: 0, skipped: 0, failed: 0 };
    await repositories.importBatchesRepository.upsertImportBatch(
      payload,
      zeroCounts,
    );
    await repositories.sourceImagesRepository.upsertImages({
      batchId: payload.batchId,
      images: payload.images,
    });

    const detections = payload.images.flatMap((image) => {
      if (!image.location) {
        return [];
      }

      return image.detections.map((detection) => ({
        ...detection,
        batchId: payload.batchId,
        imageId: image.imageId,
      }));
    });
    const skippedForMissingLocation = payload.images.reduce(
      (total, image) =>
        total + (image.location ? 0 : image.detections.length),
      0,
    );

    const detectionCounts =
      await repositories.detectionsRepository.insertDetections(detections);
    const counts = {
      imported: detectionCounts.imported,
      skipped: detectionCounts.skipped + skippedForMissingLocation,
      failed: 0,
    };

    await repositories.importBatchesRepository.upsertImportBatch(
      payload,
      counts,
    );

    return {
      batchId: payload.batchId,
      ...counts,
    };
  }
}
