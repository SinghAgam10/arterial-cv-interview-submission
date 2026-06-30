import type { NormalizedPrediction } from '../routes/detections.schemas';

// Client wrapper for calling the interview API from scripts or other apps
export class ArterialInterviewApi {
  public constructor(private readonly baseUrl: string) {}

  // POST /detections/import
  public async importDetections(payload: NormalizedPrediction): Promise<{
    batchId: string;
    imported: number;
    skipped: number;
    failed: number;
  }> {
    const response = await fetch(`${this.baseUrl}/detections/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error(`Import failed with ${response.status}`);
    }
    return (await response.json()) as {
      batchId: string;
      imported: number;
      skipped: number;
      failed: number;
    };
  }

  // GET /detections.geojson — optional ?classLabel= filter
  public async getDetectionsGeoJson(params?: {
    classLabel?: string;
  }): Promise<unknown> {
    const url = new URL(`${this.baseUrl}/detections.geojson`);
    if (params?.classLabel) {
      url.searchParams.set('classLabel', params.classLabel); // Checking for optional classLabel filter
    }

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`GeoJSON request failed with ${response.status}`);
    }

    return response.json();
  }

  // GET /detections/classes
  public async getDetectionClasses(): Promise<unknown> {
    const response = await fetch(`${this.baseUrl}/detections/classes`);
    if (!response.ok) {
      throw new Error(`Classes request failed with ${response.status}`);
    }
    return response.json();
  }

  // Build tile URL string for map libraries (no fetch — browser loads .pbf directly)
  public getDetectionTileUrl(params: {
    z: number;
    x: number;
    y: number;
    classLabel?: string;
  }): string {
    const url = new URL(
      `/tiles/detections/${params.z}/${params.x}/${params.y}.pbf`,
      this.baseUrl,
    );
    if (params.classLabel) {
      url.searchParams.set('classLabel', params.classLabel);
    }
    return url.toString();
  }
}
