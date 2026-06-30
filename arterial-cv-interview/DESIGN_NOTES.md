# DESIGN_NOTES

Notes for the interview review — what I built, why, and what I'd change in production.

## What I built first and why

I started with getting the environment working before writing much code. Docker up, PostGIS healthy, API responding on `/health`. That saved me a lot of time later — I hit Apple Silicon Docker issues and Bun not being on my PATH in zsh, and it was easier to fix that upfront than debug it mid-feature.

After that I did `predict.py`. Everything downstream depends on the normalized JSON shape, so I wanted real model output to test against instead of hand-typed fixtures.

Then the TypeScript API: schemas first, then repository/PostGIS, then routes. The viewer was already there — once the endpoints worked, I could actually see if the whole thing made sense on a map.

Tests came last, once the behavior was stable. One of them hits real PostGIS to confirm dedup works; the rest mock the services so they're fast and don't need the server running.

## Schema decisions

Some images in the metadata don't have GPS. I allowed `location: null` on images instead of rejecting the whole payload. Those images still show up in the JSON but with no georeferenced detections, and import skips inserting them (counts as `skipped`).

Centroids are always Points. Polygons are closed rings or null. Zod catches bad GeoJSON before it ever hits PostGIS.

`detectionId` is deterministic: `{batchId}:{imageId}:{classLabel}:{maskIndex}`. Same batch + same detection = same id, so re-import doesn't create duplicates.

GeoJSON and tiles share the same optional `classLabel` filter schema. Tile z/x/y come in as path strings and get validated.

## Import and deduplication policy

Import is one transaction: batch metadata → source images → detections → update counts.

If an image has no location, we still save the source image row but don't insert its detections. Those count toward `skipped`.

Duplicates are handled with `ON CONFLICT (detection_id) DO NOTHING`. Re-importing the same file gives you `skipped` numbers, not errors.

One gotcha: `batchId` is baked into `detectionId`. If you re-run `predict.py` without `--batch-id`, you get a new batch and new rows.

`failed` stays 0 for now — bad geometry gets rejected at validation (400) before insert.

## Geometry validation approach

YOLO sometimes returns boxes that extend past the image edge. I clamp them before georeferencing.

For the map, I use the georeferenced bounding box, not the full segmentation mask. The mask is still in `raw.pixelPolygon` if you want it. I tried projecting the actual mask polygons first and PostGIS kept rejecting self-intersecting rings — switching to bbox fixed imports immediately.

Georef is a simple ground-plane model: GPS + heading + assumed 90° FOV. Pixel position to bearing offset and estimated range (5–50m). Good enough for this slice, not survey-grade.

On the API side, Zod validates structure; PostGIS converts GeoJSON to geometry with SRID 4326 on insert.

## Tile strategy

Tiles are built in the API with PostGIS (`ST_TileEnvelope`, `ST_AsMVTGeom`, `ST_AsMVT`), not proxied to pg_tileserv at request time. pg_tileserv is still in docker-compose but I didn't want the demo depending on an extra hop.

Uses `COALESCE(polygon, centroid)` — polygon if we have one, otherwise the point. Same `classLabel` filter as GeoJSON. Empty tiles return empty bytes with the right content-type.

## Where auth, tenant scope, and role checks fit

Not built for this exercise — everything is local with no auth.

In production I'd put middleware in front of all detection/tile routes. Tenant id on every query (`WHERE tenant_id = ?`). Import would need an ingest role; GeoJSON/tiles could be read-only. Batch admin stuff (truncate, reprocess) would be a separate permission.

Import payloads would probably reference a storage key + tenant, not a local file path.

## Large import handling (rate limit + queue)

Right now import is synchronous — fine for 30 images and ~185 detections.

At scale I'd accept the payload, stash it in object storage, return `202` with a batch id, and process in a worker queue. Chunk the inserts (maybe 1k rows at a time). Rate limit per tenant on the import endpoint. Keep the same `detection_id` dedup so retries are safe.

## Production monitoring plan

Things I'd actually watch:

- Import: imported/skipped/failed per batch, latency, alert if anything fails
- API: error rate and latency on import, geojson, tiles
- PostGIS: slow tile queries, connection pool, table size on `detections`
- Predict job: inference time, throughput, Out Of Memory(OOM)
- Synthetic check: hit `/health`, fetch a known tile, sanity-check feature count

Would propagate `batchId` through logs/traces so you can follow one import end to end.

## Private image storage and signed URL strategy

Today `sourcePath` is just a local path — the API doesn't serve images.

In production images go in private object storage (S3/GCS), keyed by tenant + image id. DB stores the key and maybe a hash. The viewer asks for a short-lived signed URL from an authenticated endpoint. Never put credentials or permanent URLs in the normalized JSON.

## What changes at 2 million images

Honestly a lot:

- Prediction becomes batch GPU jobs, not a single script
- Partition `detections` by tenant and/or time
- GiST index on geometry, maybe partial indexes per tenant 
- GeoJSON endpoint probably can't return everything — tiles become the main map path
- Class counts from materialized views, not `GROUP BY` on the full table
- Dedup gets harder — same physical object across batches needs a separate reconciliation step, not just id matching

## What I had to learn and how I validated it

**YOLO weights** — README says yolo11, repo has `yolo26s-seg.pt`. Needed ultralytics ≥8.4. Bumped requirements and got a full `out/predictions.json` run.

**Mask polygons vs bbox** — Naive mask projection → self-intersecting polygons → PostGIS insert errors. Switched map geometry to georeferenced bbox; kept mask in `raw`.

**Dedup** — Confirmed with a repo test (insert same detection twice → second one skipped) and re-importing via curl.

**End to end** — Docker up, import, open viewer at `:8080`. Saw 185 features total, 174 with `?classLabel=vehicle`. That's the real acceptance test for me.
