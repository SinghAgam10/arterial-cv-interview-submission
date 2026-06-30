import type {
  DetectionFeature,
  DetectionsRepository,
} from '../repositories/detections.repository';
import type { DetectionClassFilter } from '../routes/detections.schemas';

export type DetectionFeatureCollection = {
  type: 'FeatureCollection';
  features: Array<DetectionFeature>;
};

export class DetectionGeoJsonService {
  public constructor(
    private readonly detectionsRepository: DetectionsRepository,
  ) {}

  // GET /detections.geojson — fetch Features from repo, wrap in FeatureCollection
  public async getFeatureCollection(
    filter: DetectionClassFilter,
  ): Promise<DetectionFeatureCollection> {
    const features =
      await this.detectionsRepository.listGeoJsonFeatures(filter);

    return {
      type: 'FeatureCollection',
      features,
    };
  }

  // GET /detections/classes — wrap repository GROUP BY counts for the viewer
  public async getClassCounts(): Promise<{
    classes: Awaited<ReturnType<DetectionsRepository['listClassCounts']>>;
  }> {
    const classes = await this.detectionsRepository.listClassCounts();
    return { classes };
  }
}

