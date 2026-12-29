import { getOptionalAuth } from '../auth.ts';
import { HttpError, jsonResponse } from '../http.ts';
import type { AppUser, Env } from '../types.ts';

interface CourseRow {
  id: string;
  slug: string;
  title: string;
  subtitle?: string | null;
  description: string;
  category?: string | null;
  level?: string | null;
  hours?: number | null;
  cover_key?: string | null;
  thumbnail_key: string | null;
  instructor_name?: string | null;
  price_cents?: number | null;
  old_price_cents?: number | null;
  sales_url?: string | null;
  is_featured?: number;
  coming_soon?: number;
  sort_order?: number;
  lesson_count?: number;
  is_published: number;
  created_at: string;
  updated_at: string;
}

const COURSE_COLUMNS = `id, slug, title, subtitle, description, category, level, hours,
  cover_key, thumbnail_key, instructor_name, price_cents, old_price_cents, sales_url,
  is_featured, coming_soon, sort_order, is_published, created_at, updated_at`;

interface ModuleRow {
  id: string;
  course_id: string;
  title: string;
  sort_order: number;
}

interface LessonRow {
  id: string;
  module_id: string;
  title: string;
  description: string;
  content?: string | null;
  lesson_type?: string | null;
  media_key: string | null;
  file_key?: string | null;
  link_url?: string | null;
  attachment_name?: string | null;
  media_type: 'video' | 'pdf' | 'link';
  duration_seconds: number;
  is_preview: number;
  available_from: string | null;
  sort_order: number;
}

export async function isUserEnrolled(
  env: Env,
  user: AppUser | null,
  courseId: string,
): Promise<boolean> {
  if (!user) return false;
  if (user.role === 'admin') return true;

  const enrollment = await env.DB.prepare(
    `SELECT status, expires_at
     FROM enrollments
     WHERE user_id = ? AND course_id = ? AND status = 'active'`,
  )
    .bind(user.id, courseId)
    .first<{ status: string; expires_at: string | null }>();

  if (!enrollment) return false;
  if (enrollment.expires_at && new Date(enrollment.expires_at).getTime() <= Date.now()) {
    return false;
  }
  return true;
}

export async function handleListCourses(request: Request, env: Env): Promise<Response> {
  const user = await getOptionalAuth(request, env);
  const lessonCount = `(SELECT COUNT(*) FROM lessons l
     INNER JOIN modules m ON m.id = l.module_id
     WHERE m.course_id = courses.id) AS lesson_count`;
  const query =
    user?.role === 'admin'
      ? `SELECT ${COURSE_COLUMNS}, ${lessonCount} FROM courses ORDER BY sort_order ASC, created_at DESC`
      : `SELECT ${COURSE_COLUMNS}, ${lessonCount} FROM courses
         WHERE is_published = 1 OR coming_soon = 1
         ORDER BY sort_order ASC, created_at DESC`;

  const result = await env.DB.prepare(query).all<CourseRow>();
  return jsonResponse({ courses: result.results }, 200, request, env);
}

export async function handleGetCourse(
  request: Request,
  env: Env,
  slugOrId: string,
): Promise<Response> {
  const user = await getOptionalAuth(request, env);
  const course = await env.DB.prepare(
    `SELECT ${COURSE_COLUMNS} FROM courses WHERE slug = ? OR id = ?`,
  )
    .bind(slugOrId, slugOrId)
    .first<CourseRow>();

  if (!course) {
    throw new HttpError(404, 'Curso não encontrado.', 'COURSE_NOT_FOUND');
  }
  // Cursos "em breve" (não publicados) têm página pública de apresentação,
  // como no catálogo atual; rascunhos comuns continuam ocultos.
  if (!course.is_published && !course.coming_soon && user?.role !== 'admin') {
    throw new HttpError(404, 'Curso não encontrado.', 'COURSE_NOT_FOUND');
  }

  const enrolled = await isUserEnrolled(env, user, course.id);
  const modulesResult = await env.DB.prepare(
    `SELECT id, course_id, title, sort_order
     FROM modules
     WHERE course_id = ?
     ORDER BY sort_order ASC, created_at ASC`,
  )
    .bind(course.id)
    .all<ModuleRow>();

  const lessonsResult = await env.DB.prepare(
    `SELECT l.id, l.module_id, l.title, l.description, l.content, l.lesson_type,
            l.media_key, l.file_key, l.link_url, l.attachment_name, l.media_type,
            l.duration_seconds, l.is_preview, l.available_from, l.sort_order
     FROM lessons l
     INNER JOIN modules m ON m.id = l.module_id
     WHERE m.course_id = ?
     ORDER BY l.sort_order ASC, l.created_at ASC`,
  )
    .bind(course.id)
    .all<LessonRow>();

  const modules = modulesResult.results.map((mod) => ({
    ...mod,
    lessons: lessonsResult.results
      .filter((les) => les.module_id === mod.id)
      .map((les) => {
        const canAccess = enrolled || les.is_preview === 1;
        const hasMedia = Boolean(les.media_key || les.file_key);
        return {
          id: les.id,
          module_id: les.module_id,
          title: les.title,
          description: les.description,
          // Conteúdo/link/anexo só para quem pode acessar (nunca para locked)
          content: canAccess ? (les.content ?? null) : null,
          link_url: canAccess ? (les.link_url ?? null) : null,
          attachment_name: canAccess ? (les.attachment_name ?? null) : null,
          lesson_type: les.lesson_type ?? null,
          media_type: les.media_type,
          duration_seconds: les.duration_seconds,
          is_preview: les.is_preview === 1,
          available_from: les.available_from,
          sort_order: les.sort_order,
          locked: !canAccess,
          has_media: hasMedia,
          // Nunca expõe a chave bruta do bucket R2; fornece apenas a rota protegida.
          // O player troca esta URL por um token curto via POST /api/media/:id/token.
          media_url: canAccess && hasMedia ? `/api/media/${les.id}` : null,
        };
      }),
  }));

  return jsonResponse({ course, enrolled, modules }, 200, request, env);
}
