// Tile route handler tests — real handleDetectionTile, mock DetectionTilesService.
// Unlike GeoJSON routes, the response is binary MVT protobuf, not JSON.

import { describe, expect, test } from 'bun:test';

import { handleDetectionTile } from '../src/routes/tiles.route';
import type { DetectionTilesService } from '../src/services/detection-tiles.service';

describe('handleDetectionTile', () => {
  test('returns 400 for invalid tile coordinates', async () => {
    // z/x/y are strings (same as URL path segments from the router)
    // At z=14, max x is 2^14 - 1 = 16383. x='99999' fails tileParamsSchema.
    const response = await handleDetectionTile({
      request: new Request('http://localhost/tiles/detections/14/99999/1.pbf'),
      service: {} as DetectionTilesService, // never called — validation fails first
      z: '14',
      x: '99999',
      y: '1',
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe('invalid_tile_params');
  });

  test('returns vector tile bytes with the expected content type', async () => {
    // Fake 4-byte tile payload — stand-in for real Mapbox Vector Tile protobuf
    const tileBytes = new Uint8Array([1, 2, 3, 4]).buffer;

    const response = await handleDetectionTile({
      // Valid Denver-area tile at zoom 14 (coords used in real slippy maps)
      request: new Request('http://localhost/tiles/detections/14/3413/6218.pbf'),
      service: {
        getTile: async () => ({
          ok: true,
          body: tileBytes,
          contentType: 'application/vnd.mapbox-vector-tile',
        }),
      } as unknown as DetectionTilesService,
      z: '14',
      x: '3413',
      y: '6218',
    });

    expect(response.status).toBe(200);
    // Viewer/Leaflet needs this MIME type to parse the tile
    expect(response.headers.get('content-type')).toBe(
      'application/vnd.mapbox-vector-tile',
    );
    // arrayBuffer() for binary body — not response.json()
    expect((await response.arrayBuffer()).byteLength).toBe(4);
  });
});
