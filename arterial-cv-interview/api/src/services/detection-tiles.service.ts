import type {
  DetectionClassFilter,
  TileParams,
} from '../routes/detections.schemas';
import type { DetectionsRepository } from '../repositories/detections.repository';

export type TileProxyResult =
  | {
      ok: true;
      body: ArrayBuffer;
      contentType: string;
    }
  | {
      ok: false;
      status: number;
      message: string;
    };

export class DetectionTilesService {
  public constructor(
    private readonly detectionsRepository: DetectionsRepository,
    private readonly pgTileservUrl: string,
  ) {}

  // GET /tiles/detections/{z}/{x}/{y}.pbf — fetch MVT bytes from PostGIS via repository
  public async getTile(
    params: TileParams,
    filter: DetectionClassFilter,
  ): Promise<TileProxyResult> {
    void this.pgTileservUrl;

    try {
      return {
        ok: true,
        body: await this.detectionsRepository.getVectorTile(params, filter),
        contentType: 'application/vnd.mapbox-vector-tile',
      };
    } catch {
      return {
        ok: false,
        status: 500,
        message:
          'Tile query failed. Confirm Docker initialized PostGIS with infra/postgres/init SQL files.',
      };
    }
  }
}
