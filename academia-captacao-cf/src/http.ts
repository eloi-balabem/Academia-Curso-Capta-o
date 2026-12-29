import type { Env } from './types.ts';

export class HttpError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getAllowedOrigins(env: Env): string[] {
  return (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

export function getSecurityHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin');
  const allowed = getAllowedOrigins(env);
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cache-Control': 'no-store',
  };

  if (origin && (allowed.includes(origin) || allowed.includes('*'))) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
    headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type, Range';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
    headers['Access-Control-Expose-Headers'] = 'Content-Range, Accept-Ranges, Content-Length';
  }

  return headers;
}

export function assertValidOrigin(request: Request, env: Env): void {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return;
  }
  const origin = request.headers.get('Origin');
  if (!origin) {
    // Non-browser clients (curl/tests/server-to-server) using Bearer token
    return;
  }
  const allowed = getAllowedOrigins(env);
  if (allowed.length > 0 && !allowed.includes(origin) && !allowed.includes('*')) {
    throw new HttpError(403, 'Origem não permitida.', 'FORBIDDEN_ORIGIN');
  }
}

export function jsonResponse(
  data: unknown,
  status: number,
  request: Request,
  env: Env,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...getSecurityHeaders(request, env),
    },
  });
}

export function errorResponse(err: unknown, request: Request, env: Env): Response {
  if (err instanceof HttpError) {
    return jsonResponse(
      { error: { code: err.code, message: err.message } },
      err.status,
      request,
      env,
    );
  }
  // Evita vazar detalhes internos ou segredos em logs/respostas
  console.error('Unhandled worker error:', err instanceof Error ? err.message : 'unknown');
  return jsonResponse(
    { error: { code: 'INTERNAL_ERROR', message: 'Erro interno no servidor.' } },
    500,
    request,
    env,
  );
}

export async function readJsonBody<T>(request: Request): Promise<T> {
  const contentType = request.headers.get('Content-Type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new HttpError(415, 'Content-Type deve ser application/json.', 'INVALID_CONTENT_TYPE');
  }
  try {
    return (await request.json()) as T;
  } catch {
    throw new HttpError(400, 'Corpo JSON inválido.', 'INVALID_JSON');
  }
}
