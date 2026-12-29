import { requireAuth } from '../auth.ts';
import { HttpError, jsonResponse, readJsonBody } from '../http.ts';
import type { Env } from '../types.ts';
import { isUserEnrolled } from './courses.ts';

interface ProgressPayload {
  completed?: boolean;
  position_seconds?: number;
}

export async function handleUpsertProgress(
  request: Request,
  env: Env,
  lessonId: string,
): Promise<Response> {
  const user = await requireAuth(request, env);

  const lesson = await env.DB.prepare(
    `SELECT l.id, l.is_preview, m.course_id
     FROM lessons l
     INNER JOIN modules m ON m.id = l.module_id
     WHERE l.id = ?`,
  )
    .bind(lessonId)
    .first<{ id: string; is_preview: number; course_id: string }>();

  if (!lesson) {
    throw new HttpError(404, 'Aula não encontrada.', 'LESSON_NOT_FOUND');
  }

  const enrolled = await isUserEnrolled(env, user, lesson.course_id);
  if (!enrolled && lesson.is_preview !== 1) {
    throw new HttpError(403, 'Matrícula ativa necessária para registrar progresso.', 'ENROLLMENT_REQUIRED');
  }

  const body = await readJsonBody<ProgressPayload>(request);
  const completed = body.completed ? 1 : 0;
  const positionSeconds =
    typeof body.position_seconds === 'number' && Number.isFinite(body.position_seconds)
      ? Math.max(0, Math.floor(body.position_seconds))
      : 0;

  const existing = await env.DB.prepare(
    `SELECT id FROM lesson_progress WHERE user_id = ? AND lesson_id = ?`,
  )
    .bind(user.id, lessonId)
    .first<{ id: string }>();

  const completedAt = completed === 1 ? new Date().toISOString() : null;

  if (existing) {
    await env.DB.prepare(
      `UPDATE lesson_progress
       SET completed = ?, position_seconds = ?, completed_at = ?,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`,
    )
      .bind(completed, positionSeconds, completedAt, existing.id)
      .run();
  } else {
    await env.DB.prepare(
      `INSERT INTO lesson_progress (id, user_id, lesson_id, completed, position_seconds, completed_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
      .bind(`prg-${crypto.randomUUID()}`, user.id, lessonId, completed, positionSeconds, completedAt)
      .run();
  }

  return jsonResponse(
    {
      lesson_id: lessonId,
      completed: completed === 1,
      position_seconds: positionSeconds,
    },
    200,
    request,
    env,
  );
}

export async function handleListMyProgress(request: Request, env: Env): Promise<Response> {
  const user = await requireAuth(request, env);
  const result = await env.DB.prepare(
    `SELECT lesson_id, completed, position_seconds, completed_at, updated_at
     FROM lesson_progress
     WHERE user_id = ?`,
  )
    .bind(user.id)
    .all<{
      lesson_id: string;
      completed: number;
      position_seconds: number;
      completed_at: string | null;
      updated_at: string;
    }>();

  return jsonResponse(
    {
      progress: result.results.map((row) => ({
        ...row,
        completed: row.completed === 1,
      })),
    },
    200,
    request,
    env,
  );
}
