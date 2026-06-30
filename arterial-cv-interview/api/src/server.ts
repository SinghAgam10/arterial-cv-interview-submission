import { checkDatabaseReadiness, db, runInTransaction } from './db/client';
import { env } from './env';
import { optionsResponse, errorResponse } from './http/json';
import { DetectionsRepository } from './repositories/detections.repository';
import { ImportBatchesRepository } from './repositories/import-batches.repository';
import { SourceImagesRepository } from './repositories/source-images.repository';
import { handleImportDetections, handleGetDetectionClasses, handleGetDetectionsGeoJson } from './routes/detections.route';
import { handleHealth } from './routes/health.route';
import { handleDetectionTile } from './routes/tiles.route';
import { DetectionGeoJsonService } from './services/detection-geojson.service';
import { DetectionImportService } from './services/detection-import.service';
import { DetectionTilesService } from './services/detection-tiles.service';

const detectionsRepository = new DetectionsRepository(db);
const importBatchesRepository = new ImportBatchesRepository(db);
const sourceImagesRepository = new SourceImagesRepository(db);

const importService = new DetectionImportService({
  detectionsRepository,
  importBatchesRepository,
  runInTransaction: async (callback) =>
    runInTransaction((transaction) =>
      callback({
        detectionsRepository: new DetectionsRepository(transaction),
        importBatchesRepository: new ImportBatchesRepository(transaction),
        sourceImagesRepository: new SourceImagesRepository(transaction),
      }),
    ),
  sourceImagesRepository,
});
const geoJsonService = new DetectionGeoJsonService(detectionsRepository);
const tileService = new DetectionTilesService(detectionsRepository, env.pgTileservUrl);

const detectionRoutesDeps = {
  geoJsonService,
  importService,
};

function notFound(): Response {
  return errorResponse(404, 'not_found');
}

const tilePathPattern = /^\/tiles\/detections\/(\d+)\/(\d+)\/(\d+)\.pbf$/;

Bun.serve({
  port: env.port,
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return optionsResponse();
    }

    const url = new URL(request.url);
    const pathname = url.pathname;

    if (request.method === 'GET' && pathname === '/health') {
      return handleHealth({ checkDatabaseReadiness });
    }

    if (request.method === 'POST' && pathname === '/detections/import') {
      return handleImportDetections(request, detectionRoutesDeps);
    }

    if (request.method === 'GET' && pathname === '/detections.geojson') {
      return handleGetDetectionsGeoJson(request, detectionRoutesDeps);
    }

    if (request.method === 'GET' && pathname === '/detections/classes') {
      return handleGetDetectionClasses(detectionRoutesDeps);
    }

    const tileMatch = pathname.match(tilePathPattern);
    if (request.method === 'GET' && tileMatch) {
      const [, z, x, y] = tileMatch;
      if (!z || !x || !y) {
        return errorResponse(400, 'invalid_tile_params');
      }
      return handleDetectionTile({
        request,
        service: tileService,
        z,
        x,
        y,
      });
    }

    return notFound();
  },
});

console.log(`Arterial CV interview API listening on http://localhost:${env.port}`);
