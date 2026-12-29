import { getOptionalAuth, getUserById, requireAuth } from '../auth.ts';
import { getSecurityHeaders, HttpError, jsonResponse } from '../http.ts';
import { issueMediaToken, verifyMediaToken } from '../media-token.ts';
import type { AppUser, Env } from '../types.ts';
import { isUserEnrolled } from './courses.ts';

function parseRangeHeader(
  rangeHeader: string | null,
): { offset: number; length?: number } | null {
  if (!rangeHeader) return null;
  const match = rangeHeader.match(/^bytes=(\d+)-(\d*)$/);
  if (!match) return null;

  const start = Number.parseInt(match[1], 10);
  const end = match[2] ? Number.parseInt(match[2], 10) : undefined;
  if (!Number.isFinite(start) || start < 0) return null;
  if (end !== undefined && (!Number.isFinite(end) || end < start)) return null;

  return {
    offset: start,
    length: end !== undefined ? end - start + 1 : undefined,
  };
}

interface LessonMediaRow {
  id: string;
  media_key: string | null;
  file_key: string | null;
  hls_key: string | null;
  media_type: string;
  is_preview: number;
  course_id: string;
  is_published: number;
}

async function loadLessonMedia(env: Env, lessonId: string): Promise<LessonMediaRow | null> {
  return env.DB.prepare(
    `SELECT l.id, l.media_key, l.file_key, l.hls_key, l.media_type, l.is_preview,
            m.course_id, c.is_published
     FROM lessons l
     INNER JOIN modules m ON m.id = l.module_id
     INNER JOIN courses c ON c.id = m.course_id
     WHERE l.id = ?`,
  )
    .bind(lessonId)
    .first<LessonMediaRow>();
}

/**
 * Resolve o usuário para a entrega de mídia:
 * 1) header Authorization (fetch/XHR), ou
 * 2) token curto de mídia na query (?t=...), usado pelo player <video>/PDF,
 *    sempre revalidando o usuário no D1 (bloqueio e matrícula atuais).
 */
async function resolveMediaUser(
  request: Request,
  env: Env,
  url: URL,
  lessonId: string,
): Promise<AppUser | null> {
  const bearerUser = await getOptionalAuth(request, env);
  if (bearerUser) return bearerUser;

  const token = url.searchParams.get('t');
  if (!token) return null;

  const claims = await verifyMediaToken(env, token, lessonId);
  if (!claims) {
    throw new HttpError(401, 'Token de mídia inválido ou expirado.', 'INVALID_MEDIA_TOKEN');
  }
  const user = await getUserById(env, claims.uid);
  if (!user) {
    throw new HttpError(401, 'Usuário do token de mídia não encontrado.', 'INVALID_MEDIA_TOKEN');
  }
  return user;
}

async function assertLessonAccess(
  env: Env,
  user: AppUser | null,
  lesson: LessonMediaRow,
): Promise<void> {
  if (lesson.is_preview === 1) return;
  if (!user) {
    throw new HttpError(401, 'Faça login para acessar este conteúdo.', 'UNAUTHORIZED');
  }
  const enrolled = await isUserEnrolled(env, user, lesson.course_id);
  if (!enrolled) {
    throw new HttpError(403, 'Acesso negado: matrícula ativa necessária.', 'ENROLLMENT_REQUIRED');
  }
}

/**
 * Emite a URL protegida com token curto para o player.
 * POST /api/media/:id/token (requer login; aula paga exige matrícula ativa).
 */
export async function handleIssueMediaToken(
  request: Request,
  env: Env,
  lessonId: string,
): Promise<Response> {
  const user = await requireAuth(request, env);
  const lesson = await loadLessonMedia(env, lessonId);

  if (!lesson || (!lesson.is_published && user.role !== 'admin')) {
    throw new HttpError(404, 'Mídia não encontrada.', 'MEDIA_NOT_FOUND');
  }
  await assertLessonAccess(env, user, lesson);

  const { token, expiresAt } = await issueMediaToken(env, user.id, lessonId);
  return jsonResponse(
    {
      lesson_id: lessonId,
      url: `/api/media/${encodeURIComponent(lessonId)}?t=${encodeURIComponent(token)}`,
      expires_at: expiresAt,
    },
    200,
    request,
    env,
  );
}

/**
 * Entrega mídia armazenada no bucket R2 privado somente após validação de
 * matrícula ativa (ou aula preview / papel admin / token curto válido).
 * Suporta HTTP Range para streaming e seeking de vídeo no player HTML5.
 */
export async function handleGetMedia(
  request: Request,
  env: Env,
  lessonId: string,
): Promise<Response> {
  const url = new URL(request.url);
  const user = await resolveMediaUser(request, env, url, lessonId);

  const lesson = await loadLessonMedia(env, lessonId);

  if (!lesson || (!lesson.is_published && user?.role !== 'admin')) {
    throw new HttpError(404, 'Mídia não encontrada.', 'MEDIA_NOT_FOUND');
  }

  await assertLessonAccess(env, user, lesson);

  const mediaKey = lesson.media_key ?? lesson.file_key;
  if (!mediaKey) {
    if (lesson.hls_key) {
      throw new HttpError(
        409,
        'Esta aula usa HLS; a migração para MP4 progressivo ainda é necessária.',
        'HLS_NOT_MIGRATED',
      );
    }
    throw new HttpError(404, 'Nenhum arquivo associado a esta aula.', 'MEDIA_NOT_FOUND');
  }

  const rangeHeader = request.headers.get('Range');
  const parsedRange = parseRangeHeader(rangeHeader);
  const object = parsedRange
    ? await env.MEDIA_BUCKET.get(mediaKey, { range: parsedRange })
    : await env.MEDIA_BUCKET.get(mediaKey);

  if (!object) {
    throw new HttpError(404, 'Arquivo não encontrado no armazenamento privado.', 'OBJECT_NOT_FOUND');
  }

  const headers = new Headers(getSecurityHeaders(request, env));
  const contentType =
    object.httpMetadata?.contentType ??
    (lesson.media_type === 'pdf' || lesson.file_key === mediaKey ? 'application/pdf' : 'video/mp4');
  headers.set('Content-Type', contentType);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', 'private, max-age=0, must-revalidate');

  if (parsedRange && object.range && 'offset' in object.range) {
    const start = object.range.offset ?? parsedRange.offset;
    const length = object.range.length ?? object.size - start;
    const end = start + length - 1;
    headers.set('Content-Range', `bytes ${start}-${end}/${object.size}`);
    headers.set('Content-Length', String(length));
    return new Response(object.body, { status: 206, headers });
  }

  headers.set('Content-Length', String(object.size));
  return new Response(object.body, { status: 200, headers });
}
