import { errorResponse, jsonResponse } from '../http/json';

export type HealthRouteDeps = {
  checkDatabaseReadiness(): Promise<{
    ok: boolean;
    postgisVersion?: string;
  }>;
};

export async function handleHealth(deps: HealthRouteDeps): Promise<Response> {
  try {
    const database = await deps.checkDatabaseReadiness();
    return jsonResponse({
      ok: true,
      service: 'arterial-cv-interview-api',
      database,
    });
  } catch {
    return errorResponse(503, 'database_not_ready');
  }
}

