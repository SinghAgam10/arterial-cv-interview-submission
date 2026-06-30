const corsHeaders: Record<string, string> = {
  'access-control-allow-headers': 'content-type',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-origin': '*',
};

export function withCors(response: Response): Response {
  for (const [key, value] of Object.entries(corsHeaders)) {
    response.headers.set(key, value);
  }
  return response;
}

export function optionsResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: corsHeaders,
  });
}

export function jsonResponse(
  body: unknown,
  init?: ResponseInit,
): Response {
  return withCors(
    new Response(JSON.stringify(body), {
      ...init,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        ...init?.headers,
      },
    }),
  );
}

export function errorResponse(
  status: number,
  error: string,
  details?: unknown,
): Response {
  return jsonResponse(
    details === undefined ? { error } : { error, details },
    { status },
  );
}

