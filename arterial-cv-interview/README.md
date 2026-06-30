# Arterial SWE/CV Interview

Take-home vertical slice: YOLO predictions → normalized JSON → TypeScript API → PostGIS → GeoJSON/tiles → Leaflet viewer.

The viewer is supplied — don't rebuild it, just wire up the backend so it works.

## What's running locally

| Service | URL |
|---------|-----|
| API | http://localhost:3000 |
| Viewer | http://localhost:8080 |
| Postgres/PostGIS | localhost:54329 |
| pg_featureserv | http://localhost:9000 |
| pg_tileserv | http://localhost:7800 |

## Run the full pipeline

### 1. Docker

```bash
docker compose up
```

On Apple Silicon, use the ARM64 Docker Desktop build (not Intel/Rosetta).

### 2. API

Second terminal:

```bash
cd api
bun install
bun run dev
```

If you get `command not found: bun`:

```bash
export PATH="$HOME/.bun/bin:$PATH"
```

(or add that line to `~/.zshrc`)

```bash
curl http://localhost:3000/health
# {"ok":true}
```

Don't run the docker `api` service and local `bun run dev` at the same time — both want port 3000.

### 3. Predict

Use zsh for Python (not Rosetta bash) or PyTorch will complain about architecture.

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r python/requirements.txt

python python/predict.py \
  --images data/images \
  --metadata data/image-metadata.json \
  --weights data/models/yolo26s-seg.pt \
  --batch-id batch-demo \
  --output out/predictions.json
```

Should give you ~30 images, ~185 detections (mostly vehicles). Images without GPS show up in the JSON but won't have georeferenced detections.

### 4. Import

Truncate first if you've imported before and want a clean count:

```bash
docker exec arterial-cv-interview-postgres-1 psql -U arterial -d arterial_interview \
  -c "TRUNCATE detections, source_images, import_batches CASCADE;"
```

```bash
curl -X POST http://localhost:3000/detections/import \
  -H "content-type: application/json" \
  --data @out/predictions.json
```

Same file twice → `skipped` goes up, not duplicate rows.

### 5. Viewer

http://localhost:8080

## Endpoints

| Method | Path | What it does |
|--------|------|--------------|
| `GET` | `/health` | Health check |
| `POST` | `/detections/import` | Import `out/predictions.json` |
| `GET` | `/detections.geojson` | All detections as GeoJSON (`?classLabel=vehicle` to filter) |
| `GET` | `/detections/classes` | Counts per class |
| `GET` | `/tiles/detections/{z}/{x}/{y}.pbf` | Vector tile (`?classLabel=` works here too) |

Handy URLs (Denver area, z=14):

```text
http://localhost:3000/detections.geojson
http://localhost:3000/detections.geojson?classLabel=vehicle
http://localhost:3000/detections/classes
http://localhost:3000/tiles/detections/14/3413/6218.pbf
```

## Tests

Postgres needs to be up for the repository test.

```bash
cd api
bun test
bun run typecheck
```

## Design notes

Tradeoffs, production thoughts, and things I hit along the way: [DESIGN_NOTES.md](./DESIGN_NOTES.md)

Class labels used in the dataset:

- `person`, `vehicle`, `cyclist`, `traffic_sign`, `road_hazard`
