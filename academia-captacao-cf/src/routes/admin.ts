import { requireAdmin } from '../auth.ts';
import { HttpError, jsonResponse, readJsonBody } from '../http.ts';
import type { Env } from '../types.ts';

async function logAudit(
  env: Env,
  actorUserId: string,
  action: string,
  resourceType: string,
  resourceId: string,
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO audit_logs (id, actor_user_id, action, resource_type, resource_id)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(`aud-${crypto.randomUUID()}`, actorUserId, action, resourceType, resourceId)
    .run();
}

function optionalText(value: string | undefined | null): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed ? trimmed : null;
}

function optionalInt(value: number | undefined | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : null;
}

export async function handleAdminCreateCourse(request: Request, env: Env): Promise<Response> {
  const admin = await requireAdmin(request, env);
  const body = await readJsonBody<{
    slug?: string;
    title?: string;
    subtitle?: string;
    description?: string;
    category?: string;
    level?: string;
    hours?: number;
    cover_key?: string;
    instructor_name?: string;
    price_cents?: number;
    old_price_cents?: number;
    sales_url?: string;
    is_featured?: boolean;
    coming_soon?: boolean;
    sort_order?: number;
    is_published?: boolean;
  }>(request);

  if (!body.slug || !body.title) {
    throw new HttpError(400, 'Campos slug e title são obrigatórios.', 'VALIDATION_ERROR');
  }

  const id = `crs-${crypto.randomUUID()}`;
  const isPublished = body.is_published ? 1 : 0;

  await env.DB.prepare(
    `INSERT INTO courses (id, slug, title, description, is_published,
       subtitle, category, level, hours, cover_key, price_cents, old_price_cents,
       sales_url, is_featured, coming_soon, sort_order, instructor_name)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      body.slug.trim().toLowerCase(),
      body.title.trim(),
      (body.description ?? '').trim(),
      isPublished,
      optionalText(body.subtitle),
      optionalText(body.category),
      optionalText(body.level),
      typeof body.hours === 'number' && Number.isFinite(body.hours) ? body.hours : null,
      optionalText(body.cover_key),
      optionalInt(body.price_cents),
      optionalInt(body.old_price_cents),
      optionalText(body.sales_url),
      body.is_featured ? 1 : 0,
      body.coming_soon ? 1 : 0,
      Math.floor(body.sort_order ?? 0),
      optionalText(body.instructor_name),
    )
    .run();

  await logAudit(env, admin.id, 'course.create', 'course', id);
  return jsonResponse({ id, slug: body.slug, title: body.title, is_published: isPublished === 1 }, 201, request, env);
}

export async function handleAdminCreateModule(
  request: Request,
  env: Env,
  courseId: string,
): Promise<Response> {
  const admin = await requireAdmin(request, env);
  const body = await readJsonBody<{ title?: string; sort_order?: number }>(request);

  if (!body.title) {
    throw new HttpError(400, 'Campo title é obrigatório.', 'VALIDATION_ERROR');
  }

  const id = `mod-${crypto.randomUUID()}`;
  const sortOrder = typeof body.sort_order === 'number' ? Math.floor(body.sort_order) : 0;

  await env.DB.prepare(
    `INSERT INTO modules (id, course_id, title, sort_order) VALUES (?, ?, ?, ?)`,
  )
    .bind(id, courseId, body.title.trim(), sortOrder)
    .run();

  await logAudit(env, admin.id, 'module.create', 'module', id);
  return jsonResponse({ id, course_id: courseId, title: body.title, sort_order: sortOrder }, 201, request, env);
}

export async function handleAdminCreateLesson(
  request: Request,
  env: Env,
  moduleId: string,
): Promise<Response> {
  const admin = await requireAdmin(request, env);
  const body = await readJsonBody<{
    title?: string;
    description?: string;
    content?: string;
    lesson_type?: string;
    media_key?: string;
    file_key?: string;
    link_url?: string;
    attachment_key?: string;
    attachment_name?: string;
    hls_key?: string;
    media_type?: 'video' | 'pdf' | 'link';
    duration_seconds?: number;
    is_preview?: boolean;
    sort_order?: number;
  }>(request);

  if (!body.title) {
    throw new HttpError(400, 'Campo title é obrigatório.', 'VALIDATION_ERROR');
  }

  const id = `les-${crypto.randomUUID()}`;
  const mediaType = body.media_type ?? 'video';
  if (!['video', 'pdf', 'link'].includes(mediaType)) {
    throw new HttpError(400, 'media_type inválido.', 'VALIDATION_ERROR');
  }

  await env.DB.prepare(
    `INSERT INTO lessons (id, module_id, title, description, media_key, media_type, duration_seconds, is_preview, sort_order,
       content, lesson_type, file_key, link_url, attachment_key, attachment_name, hls_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      moduleId,
      body.title.trim(),
      (body.description ?? '').trim(),
      body.media_key ?? null,
      mediaType,
      Math.max(0, Math.floor(body.duration_seconds ?? 0)),
      body.is_preview ? 1 : 0,
      Math.floor(body.sort_order ?? 0),
      optionalText(body.content),
      optionalText(body.lesson_type),
      optionalText(body.file_key),
      optionalText(body.link_url),
      optionalText(body.attachment_key),
      optionalText(body.attachment_name),
      optionalText(body.hls_key),
    )
    .run();

  await logAudit(env, admin.id, 'lesson.create', 'lesson', id);
  return jsonResponse({ id, module_id: moduleId, title: body.title }, 201, request, env);
}

export async function handleAdminCreateEnrollment(request: Request, env: Env): Promise<Response> {
  const admin = await requireAdmin(request, env);
  const body = await readJsonBody<{
    user_id?: string;
    course_id?: string;
    status?: 'active' | 'revoked' | 'expired';
    expires_at?: string | null;
    source?: string;
  }>(request);

  if (!body.user_id || !body.course_id) {
    throw new HttpError(400, 'Campos user_id e course_id são obrigatórios.', 'VALIDATION_ERROR');
  }

  const status = body.status ?? 'active';
  if (!['active', 'revoked', 'expired'].includes(status)) {
    throw new HttpError(400, 'Status de matrícula inválido.', 'VALIDATION_ERROR');
  }

  const id = `enr-${crypto.randomUUID()}`;
  await env.DB.prepare(
    `INSERT INTO enrollments (id, user_id, course_id, status, expires_at, source)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, course_id) DO UPDATE SET
       status = excluded.status,
       expires_at = excluded.expires_at,
       source = excluded.source`,
  )
    .bind(id, body.user_id, body.course_id, status, body.expires_at ?? null, optionalText(body.source) ?? 'manual')
    .run();

  await logAudit(env, admin.id, 'enrollment.upsert', 'enrollment', `${body.user_id}:${body.course_id}`);
  return jsonResponse({ user_id: body.user_id, course_id: body.course_id, status }, 201, request, env);
}

export async function handleAdminListUsers(request: Request, env: Env): Promise<Response> {
  await requireAdmin(request, env);
  const result = await env.DB.prepare(
    `SELECT id, email, full_name, role, phone, is_blocked, email_reminders, created_at
     FROM users ORDER BY created_at DESC`,
  ).all();
  return jsonResponse({ users: result.results }, 200, request, env);
}

/**
 * Faz upload de vídeo ou PDF diretamente para o bucket R2 privado e associa
 * a chave gerada à aula no D1. Apenas administradores podem enviar arquivos.
 */
export async function handleAdminUploadMedia(
  request: Request,
  env: Env,
  lessonId: string,
): Promise<Response> {
  const admin = await requireAdmin(request, env);

  const lesson = await env.DB.prepare(
    `SELECT l.id, m.course_id
     FROM lessons l
     INNER JOIN modules m ON m.id = l.module_id
     WHERE l.id = ?`,
  )
    .bind(lessonId)
    .first<{ id: string; course_id: string }>();

  if (!lesson) {
    throw new HttpError(404, 'Aula não encontrada.', 'LESSON_NOT_FOUND');
  }

  const contentType = request.headers.get('Content-Type') ?? 'application/octet-stream';
  const allowed = ['video/mp4', 'video/webm', 'application/pdf'];
  if (!allowed.some((type) => contentType.toLowerCase().startsWith(type))) {
    throw new HttpError(415, 'Tipo de arquivo não suportado. Use MP4, WebM ou PDF.', 'UNSUPPORTED_MEDIA_TYPE');
  }

  const ext = contentType.toLowerCase().includes('pdf')
    ? 'pdf'
    : contentType.toLowerCase().includes('webm')
      ? 'webm'
      : 'mp4';
  const mediaKey = `courses/${lesson.course_id}/${lesson.id}-${crypto.randomUUID()}.${ext}`;

  await env.MEDIA_BUCKET.put(mediaKey, request.body, {
    httpMetadata: { contentType },
  });

  if (ext === 'pdf') {
    await env.DB.prepare(
      `UPDATE lessons SET file_key = ?, media_key = NULL, media_type = 'pdf' WHERE id = ?`,
    )
      .bind(mediaKey, lesson.id)
      .run();
  } else {
    await env.DB.prepare(
      `UPDATE lessons SET media_key = ?, file_key = NULL, media_type = 'video' WHERE id = ?`,
    )
      .bind(mediaKey, lesson.id)
      .run();
  }

  await logAudit(env, admin.id, 'lesson.media_upload', 'lesson', lesson.id);
  return jsonResponse({ lesson_id: lesson.id, media_url: `/api/media/${lesson.id}` }, 200, request, env);
}
