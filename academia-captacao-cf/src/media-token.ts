import type { Env } from './types.ts';

/**
 * Token curto de mídia para uso em <video>/<iframe>, que não conseguem enviar
 * o header Authorization. Formato: base64url(payload).base64url(hmac)
 * payload = { uid, lid, exp } — amarrado ao usuário (D1) e à aula, com
 * validade curta. A rota de mídia ainda revalida usuário e matrícula no D1,
 * então revogar uma matrícula cancela o acesso mesmo com token ainda válido.
 */

export interface MediaTokenClaims {
  uid: string;
  lid: string;
  exp: number;
}

export const MEDIA_TOKEN_TTL_SECONDS = 300;

function getMediaTokenSecret(env: Env): string | null {
  return env.MEDIA_TOKEN_SECRET || env.SUPABASE_JWT_SECRET || null;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function sign(payloadB64: string, secret: string): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(payloadB64)));
}

export async function issueMediaToken(
  env: Env,
  userId: string,
  lessonId: string,
  ttlSeconds = MEDIA_TOKEN_TTL_SECONDS,
): Promise<{ token: string; expiresAt: string }> {
  const secret = getMediaTokenSecret(env);
  if (!secret) {
    throw new Error('MEDIA_TOKEN_SECRET/SUPABASE_JWT_SECRET não configurado.');
  }
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payloadB64 = bytesToBase64Url(
    new TextEncoder().encode(JSON.stringify({ uid: userId, lid: lessonId, exp })),
  );
  const signature = await sign(payloadB64, secret);
  return {
    token: `${payloadB64}.${bytesToBase64Url(signature)}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

/** Retorna as claims se a assinatura e a validade estiverem ok; senão, null. */
export async function verifyMediaToken(
  env: Env,
  token: string,
  lessonId: string,
): Promise<MediaTokenClaims | null> {
  const secret = getMediaTokenSecret(env);
  if (!secret) return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, signatureB64] = parts;

  let claims: MediaTokenClaims;
  try {
    claims = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadB64))) as MediaTokenClaims;
  } catch {
    return null;
  }

  if (!claims.uid || !claims.lid || !claims.exp) return null;
  if (claims.lid !== lessonId) return null;
  if (claims.exp <= Math.floor(Date.now() / 1000)) return null;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  let valid = false;
  try {
    valid = await crypto.subtle.verify(
      'HMAC',
      key,
      base64UrlToBytes(signatureB64),
      encoder.encode(payloadB64),
    );
  } catch {
    return null;
  }
  return valid ? claims : null;
}
