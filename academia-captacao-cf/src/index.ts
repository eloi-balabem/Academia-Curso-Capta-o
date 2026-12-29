import { requireAuth } from './auth.ts';
import {
  assertValidOrigin,
  errorResponse,
  getSecurityHeaders,
  HttpError,
  jsonResponse,
} from './http.ts';
import { checkRateLimit } from './rate-limit.ts';
import {
  handleAdminCreateCourse,
  handleAdminCreateEnrollment,
  handleAdminCreateLesson,
  handleAdminCreateModule,
  handleAdminListUsers,
  handleAdminUploadMedia,
} from './routes/admin.ts';
import { handleGetCourse, handleListCourses } from './routes/courses.ts';
import { handleGetMedia, handleIssueMediaToken } from './routes/media.ts';
import { handleListMyProgress, handleUpsertProgress } from './routes/progress.ts';
import type { Env } from './types.ts';

async function routeApi(request: Request, env: Env, url: URL): Promise<Response> {
  const { pathname } = url;
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getSecurityHeaders(request, env) });
  }

  assertValidOrigin(request, env);

  const clientKey = request.headers.get('CF-Connecting-IP') ?? 'local';
  // Streaming (Range) gera várias requisições do player; não limitar o GET de mídia.
  if (!(method === 'GET' && pathname.startsWith('/api/media/'))) {
    checkRateLimit(clientKey, 120, 60_000);
  }

  if (pathname === '/api/health' && method === 'GET') {
    return jsonResponse(
      { ok: true, service: 'academia-captacao-cf', environment: env.ENVIRONMENT ?? 'development' },
      200,
      request,
      env,
    );
  }

  // Configuração pública para o frontend (URL do Supabase + chave anon, pública por design).
  if (pathname === '/api/config' && method === 'GET') {
    return jsonResponse(
      {
        supabaseUrl: env.SUPABASE_URL ?? null,
        supabaseAnonKey: env.SUPABASE_ANON_KEY ?? null,
        authEnabled: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY),
        environment: env.ENVIRONMENT ?? 'development',
      },
      200,
      request,
      env,
    );
  }

  if (pathname === '/api/me' && method === 'GET') {
    const user = await requireAuth(request, env);
    return jsonResponse({ user }, 200, request, env);
  }

  if (pathname === '/api/courses' && method === 'GET') {
    return handleListCourses(request, env);
  }

  const courseMatch = pathname.match(/^\/api\/courses\/([^/]+)$/);
  if (courseMatch && method === 'GET') {
    return handleGetCourse(request, env, decodeURIComponent(courseMatch[1]));
  }

  if (pathname === '/api/progress' && method === 'GET') {
    return handleListMyProgress(request, env);
  }

  const progressMatch = pathname.match(/^\/api\/lessons\/([^/]+)\/progress$/);
  if (progressMatch && method === 'PUT') {
    return handleUpsertProgress(request, env, decodeURIComponent(progressMatch[1]));
  }

  const mediaTokenMatch = pathname.match(/^\/api\/media\/([^/]+)\/token$/);
  if (mediaTokenMatch && method === 'POST') {
    return handleIssueMediaToken(request, env, decodeURIComponent(mediaTokenMatch[1]));
  }

  const mediaMatch = pathname.match(/^\/api\/media\/([^/]+)$/);
  if (mediaMatch && method === 'GET') {
    return handleGetMedia(request, env, decodeURIComponent(mediaMatch[1]));
  }

  // Admin routes
  if (pathname === '/api/admin/users' && method === 'GET') {
    return handleAdminListUsers(request, env);
  }
  if (pathname === '/api/admin/courses' && method === 'POST') {
    return handleAdminCreateCourse(request, env);
  }
  const adminModuleMatch = pathname.match(/^\/api\/admin\/courses\/([^/]+)\/modules$/);
  if (adminModuleMatch && method === 'POST') {
    return handleAdminCreateModule(request, env, decodeURIComponent(adminModuleMatch[1]));
  }
  const adminLessonMatch = pathname.match(/^\/api\/admin\/modules\/([^/]+)\/lessons$/);
  if (adminLessonMatch && method === 'POST') {
    return handleAdminCreateLesson(request, env, decodeURIComponent(adminLessonMatch[1]));
  }
  const adminMediaMatch = pathname.match(/^\/api\/admin\/lessons\/([^/]+)\/media$/);
  if (adminMediaMatch && method === 'PUT') {
    return handleAdminUploadMedia(request, env, decodeURIComponent(adminMediaMatch[1]));
  }
  if (pathname === '/api/admin/enrollments' && method === 'POST') {
    return handleAdminCreateEnrollment(request, env);
  }

  throw new HttpError(404, 'Rota não encontrada.', 'NOT_FOUND');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await routeApi(request, env, url);
      } catch (err) {
        return errorResponse(err, request, env);
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Static assets binding not configured.', { status: 404 });
  },
};
