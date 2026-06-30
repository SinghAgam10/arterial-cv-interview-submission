#!/usr/bin/env python3
"""YOLO segmentation adapter for the Arterial CV interview exercise."""

from __future__ import annotations

import argparse
import json
import math
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any

COCO_TO_CLASS_LABEL: dict[str, str] = {
    "person": "person",
    "bicycle": "cyclist",
    "car": "vehicle",
    "motorcycle": "vehicle",
    "bus": "vehicle",
    "train": "vehicle",
    "truck": "vehicle",
    "boat": "vehicle",
    "traffic light": "traffic_sign",
    "stop sign": "traffic_sign",
    "fire hydrant": "road_hazard",
    "parking meter": "road_hazard",
}

HFOV_DEG = 90.0
MIN_RANGE_M = 5.0
MAX_RANGE_M = 50.0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--images", default="data/images")
    parser.add_argument("--metadata", default="data/image-metadata.json")
    parser.add_argument("--weights", default="data/models/yolo26s-seg.pt")
    parser.add_argument("--model-name", default="yolo26seg")
    parser.add_argument("--model-version", default="yolo26s-seg")
    parser.add_argument("--confidence-threshold", type=float, default=0.25)
    parser.add_argument("--batch-id")
    parser.add_argument("--output", required=True)
    return parser.parse_args()


def map_class_label(name: str) -> str:
    key = name.strip().lower()
    return COCO_TO_CLASS_LABEL.get(key, key.replace(" ", "_"))


#If the same weights path is used, the model is cached and returned immediately.
@lru_cache(maxsize=4)
def get_model(weights_path: str) -> Any:
    from ultralytics import YOLO

    return YOLO(weights_path)


def clamp_box(box: list[float], width: int, height: int) -> list[float]:
    x1, y1, x2, y2 = box
    x1 = max(0.0, min(float(x1), width)) #In case of bounding box coordinates outside the image, they are clamped to the image boundaries.
    x2 = max(0.0, min(float(x2), width))
    y1 = max(0.0, min(float(y1), height))
    y2 = max(0.0, min(float(y2), height))
    if x2 <= x1:
        x2 = min(width, x1 + 1.0) #If the bounding box is invalid (x2 <= x1), it is corrected to a valid rectangle.
    if y2 <= y1:
        y2 = min(height, y1 + 1.0) 
    return [x1, y1, x2, y2]


def project_pixel(
    px: float,
    py: float,
    *,
    lon: float,
    lat: float,
    heading: float,
    width: int,
    height: int,
) -> tuple[float, float]:

    bearing = heading + ((px - width / 2) / (width / 2)) * (HFOV_DEG / 2)    # Map horizontal pixel offset to compass bearing (center = heading, edges = ±45°)
    depth = max(0.0, min(1.0, py / height)) # Normalize vertical pixel position to 0 (top) 1 (bottom), clamped to image bounds
    range_m = MIN_RANGE_M + depth * (MAX_RANGE_M - MIN_RANGE_M)   # Lower in frame is farther away; linear range from MIN_RANGE_M to MAX_RANGE_M

    bearing_rad = math.radians(bearing)    # Trig needs radians; lat also converted for longitude scaling below

    lat_rad = math.radians(lat)
    d_north = range_m * math.cos(bearing_rad)    # Split slant range into north/east meter offsets (0° north, 90° east)

    d_east = range_m * math.sin(bearing_rad)
    return (
        # Meters to degrees; longitude degrees shrink by cos(lat) away from equator
        lon + d_east / (111_320.0 * math.cos(lat_rad)),
        lat + d_north / 111_320.0,
    )


def geo_bbox_polygon(
    box: list[float],
    *,
    lon: float,
    lat: float,
    heading: float,
    width: int,
    height: int,
) -> tuple[float, float, dict[str, Any] | None]:
    # Clip YOLO box [x1,y1,x2,y2] to image bounds so corners stay valid
    x1, y1, x2, y2 = clamp_box(box, width, height)

    # Four pixel corners of the bbox: top-left, top-right, bottom-right, bottom-left
    corners = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]
    
    # Project each corner to (lon, lat) on the ground plane
    geo = [project_pixel(px, py, lon=lon, lat=lat, heading=heading, width=width, height=height) for px, py in corners]

    # GeoJSON rings must be closed — repeat first point at the end if needed
    ring = geo if geo[0] == geo[-1] else [*geo, geo[0]]

    # Count distinct corners, fewer than 3 means a bad polygon
    unique = len({(round(p[0], 8), round(p[1], 8)) for p in ring[:-1]})

    # Build GeoJSON Polygon or skip if clamping ruined the shape
    polygon = {"type": "Polygon", "coordinates": [ring]} if unique >= 3 else None

    # Centroid = center of bbox projected to map
    centroid = project_pixel((x1 + x2) / 2, (y1 + y2) / 2, lon=lon, lat=lat, heading=heading, width=width, height=height)
    return centroid[0], centroid[1], polygon


def run_model_for_image(
    image_path: Path,
    weights_path: Path,
    confidence_threshold: float,
) -> list[dict[str, Any]]:

    # Run YOLO segmentation
    result = get_model(str(weights_path.resolve())).predict(
        source=str(image_path),
        conf=confidence_threshold,
        verbose=False,
    )[0] # [0] = first image result from ultralytics

    # No detections above confidence threshold, return empty list
    if result.boxes is None or len(result.boxes) == 0:
        return []

    # orig_shape is (height, width) we need width then height for projection
    width, height = int(result.orig_shape[1]), int(result.orig_shape[0])
    detections: list[dict[str, Any]] = []

    for index in range(len(result.boxes)): #loop through all detections
        class_id = int(result.boxes.cls[index]) #classify
        # xyxy = [x1, y1, x2, y2] pixel coords of bounding box
        box = result.boxes.xyxy[index].tolist()
        pixel_polygon = None
        # Segmentation mask (optional)
        if result.masks is not None and result.masks.xy is not None and len(result.masks.xy) > index:
            contour = result.masks.xy[index]
            if contour is not None and len(contour) >= 3:
                pixel_polygon = contour.astype(float).tolist()

        detections.append(
            {
                "classLabel": map_class_label(result.names[class_id]),
                "modelClassName": result.names[class_id],
                "confidence": float(result.boxes.conf[index]),
                "maskIndex": index,  # stable index used in detectionId
                "box": box,
                # Keep mask in raw; fall back to bbox corners if no segmentation contour
                "pixelPolygon": pixel_polygon or [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]],
                "frameWidth": width,
                "frameHeight": height,
            }
        )

    return detections


def normalize_raw_detection(
    batch_id: str,
    image: dict[str, Any],
    raw: dict[str, Any],
) -> dict[str, Any]:

    # GPS and heading from metadata
    location = image["location"]
    # Prefer image-level dimensions, fall back to values captured during inference
    width = int(image.get("frameWidth") or raw["frameWidth"])
    height = int(image.get("frameHeight") or raw["frameHeight"])
    lon = float(location["longitude"])
    lat = float(location["latitude"])
    heading = float(location.get("heading") or 0.0)

    # Pixel bbox to map centroid and GeoJSON polygon
    centroid_lon, centroid_lat, polygon = geo_bbox_polygon(
        raw["box"],
        lon=lon,
        lat=lat,
        heading=heading,
        width=width,
        height=height,
    )
    class_label = raw["classLabel"]
    mask_index = int(raw["maskIndex"])

    return {
        # Deterministic id for dedup on re-import (batchId:imageId:classLabel:maskIndex)
        "detectionId": f"{batch_id}:{image['imageId']}:{class_label}:{mask_index}",
        "classLabel": class_label,
        "confidence": float(raw["confidence"]),
        "centroid": {"type": "Point", "coordinates": [centroid_lon, centroid_lat]},
        "polygon": polygon,
        "raw": {
            "maskIndex": mask_index,
            "modelClassName": raw["modelClassName"],
            "box": raw["box"],
            "pixelPolygon": raw["pixelPolygon"],
            # Document georef assumptions so downstream knows map geometry is approximate
            "projection": {
                "method": "heading_ground_plane",
                "mapGeometry": "bounding_box",
                "horizontalFovDeg": HFOV_DEG,
                "heading": heading,
            },
        },
    }


def build_prediction(args: argparse.Namespace) -> dict[str, Any]:

    # image-metadata.json lists imageId, sourcePath
    metadata = json.loads(Path(args.metadata).read_text())
    images_dir = Path(args.images)
    weights_path = Path(args.weights)

    # Fixed batch-id for reproducible detectionIds or else UTC timestamp batch id
    batch_id = args.batch_id or f"batch-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}"

    normalized_images: list[dict[str, Any]] = []
    for image in metadata.get("images", []):
        # sourcePath may be "data/images/img-022.jpg" use filename under --images dir
        image_path = images_dir / Path(image["sourcePath"]).name
        if not image_path.exists():
            raise FileNotFoundError(f"Missing image file: {image_path}")

        # YOLO inference to pixel-space detections
        raw_detections = run_model_for_image(
            image_path,
            weights_path,
            args.confidence_threshold,
        )
        
        # Georef only when location present or null GPS is empty detections list
        normalized = (
            [normalize_raw_detection(batch_id, image, raw) for raw in raw_detections]
            if image.get("location") is not None
            else []
        )
        normalized_images.append(
            {
                "imageId": image["imageId"],
                "sourcePath": image["sourcePath"],
                "location": image.get("location"),
                "detections": normalized,
            }
        )

    return {
        "batchId": batch_id,
        "model": {
            "family": "yolo",
            "name": args.model_name,
            "version": args.model_version,
            "confidenceThreshold": args.confidence_threshold,
            "weightsPath": str(weights_path),
            "runtime": {"adapter": "predict.py", "classMapping": COCO_TO_CLASS_LABEL},
        },
        "images": normalized_images,
    }


def main() -> None:
    args = parse_args()
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    prediction = build_prediction(args)
    output_path.write_text(json.dumps(prediction, indent=2) + "\n")
    count = sum(len(image["detections"]) for image in prediction["images"])
    print(f"Wrote normalized predictions to {output_path}")
    print(f"Batch {prediction['batchId']}: {len(prediction['images'])} images, {count} detections")


if __name__ == "__main__":
    main()
