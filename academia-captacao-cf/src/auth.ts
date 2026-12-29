import { HttpError } from './http.ts';
import type { AppUser, Env, JwtClaims } from './types.ts';

function base64UrlToUint8Array(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const bytes = base64UrlToUint8Array(segment);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text) as T;
}

async function verifyHs256Signature(
  signingInput: string,
  signatureB64Url: string,
  secret: string,
): Promise<boolean> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const signature = base64UrlToUint8Array(signatureB64Url);
  return crypto.subtle.verify('HMAC', key, signature, encoder.encode(signingInput));
}

export async function verifySupabaseJwt(token: string, env: Env): Promise<JwtClaims> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new HttpError(401, 'Token JWT malformado.', 'INVALID_TOKEN');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  let header: { alg?: string; typ?: string };
  let claims: JwtClaims;

  try {
    header = decodeBase64UrlJson<{ alg?: string; typ?: string }>(headerB64);
    claims = decodeBase64UrlJson<JwtClaims>(payloadB64);
  } catch {
    throw new HttpError(401, 'Token JWT inválido.', 'INVALID_TOKEN');
  }

  if (header.alg !== 'HS256') {
    throw new HttpError(401, 'Algoritmo de token não suportado neste MVP.', 'UNSUPPORTED_ALG');
  }

  const secret = env.SUPABASE_JWT_SECRET;
  if (!secret) {
    throw new HttpError(500, 'SUPABASE_JWT_SECRET não configurado no servidor.', 'AUTH_MISCONFIGURED');
  }

  const valid = await verifyHs256Signature(`${headerB64}.${payloadB64}`, signatureB64, secret);
  if (!valid) {
    throw new HttpError(401, 'Assinatura do token inválida.', 'INVALID_SIGNATURE');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!claims.exp || claims.exp <= nowSec) {
    throw new HttpError(401, 'Sessão expirada. Faça login novamente.', 'TOKEN_EXPIRED');
  }

  if (!claims.sub || typeof claims.sub !== 'string') {
    throw new HttpError(401, 'Token sem identificador de usuário (sub).', 'INVALID_TOKEN');
  }

  if (env.SUPABASE_URL && claims.iss) {
    const expectedIssuer = `${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1`;
    if (claims.iss !== expectedIssuer) {
      throw new HttpError(401, 'Emissor do token inválido.', 'INVALID_ISSUER');
    }
  }

  return claims;
}

export function extractBearerToken(request: Request): string | null {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Resolve o usuário autenticado a partir do JWT do Supabase e busca/cria
 * o registro correspondente no D1. Papéis (role) vêm EXCLUSIVAMENTE do D1;
 * nunca confiamos em claims.role ou user_metadata enviados pelo navegador.
 */
export async function requireAuth(request: Request, env: Env): Promise<AppUser> {
  const token = extractBearerToken(request);
  if (!token) {
    throw new HttpError(401, 'Autenticação necessária.', 'UNAUTHORIZED');
  }

  const claims = await verifySupabaseJwt(token, env);
  const existing = await env.DB.prepare(
    `SELECT id, supabase_user_id, email, full_name, role, phone, is_blocked, email_reminders,
            created_at, updated_at
     FROM users
     WHERE supabase_user_id = ?`,
  )
    .bind(claims.sub)
    .first<AppUser>();

  if (existing) {
    assertUserNotBlocked(existing);
    return existing;
  }

  // Primeiro login: cria usuário no D1 sempre com papel 'student'.
  const id = `usr-${crypto.randomUUID()}`;
  const email = (claims.email ?? `${claims.sub}@pending.local`).toLowerCase();
  const fullName =
    typeof claims.user_metadata?.full_name === 'string'
      ? claims.user_metadata.full_name.slice(0, 120)
      : '';

  await env.DB.prepare(
    `INSERT INTO users (id, supabase_user_id, email, full_name, role)
     VALUES (?, ?, ?, ?, 'student')`,
  )
    .bind(id, claims.sub, email, fullName)
    .run();

  const created = await env.DB.prepare(
    `SELECT id, supabase_user_id, email, full_name, role, phone, is_blocked, email_reminders,
            created_at, updated_at
     FROM users
     WHERE supabase_user_id = ?`,
  )
    .bind(claims.sub)
    .first<AppUser>();

  if (!created) {
    throw new HttpError(500, 'Falha ao sincronizar perfil do usuário.', 'USER_SYNC_FAILED');
  }

  assertUserNotBlocked(created);
  return created;
}

function assertUserNotBlocked(user: AppUser): void {
  if (user.is_blocked === 1) {
    throw new HttpError(403, 'Sua conta está bloqueada. Fale com o suporte.', 'USER_BLOCKED');
  }
}

/** Busca usuário do D1 pelo ID interno (usado na validação de token de mídia). */
export async function getUserById(env: Env, userId: string): Promise<AppUser | null> {
  const user = await env.DB.prepare(
    `SELECT id, supabase_user_id, email, full_name, role, phone, is_blocked, email_reminders,
            created_at, updated_at
     FROM users
     WHERE id = ?`,
  )
    .bind(userId)
    .first<AppUser>();
  if (user) {
    assertUserNotBlocked(user);
  }
  return user;
}

export async function getOptionalAuth(request: Request, env: Env): Promise<AppUser | null> {
  const token = extractBearerToken(request);
  if (!token) return null;
  return requireAuth(request, env);
}

export async function requireAdmin(request: Request, env: Env): Promise<AppUser> {
  const user = await requireAuth(request, env);
  if (user.role !== 'admin') {
    throw new HttpError(403, 'Acesso restrito a administradores.', 'FORBIDDEN');
  }
  return user;
}
