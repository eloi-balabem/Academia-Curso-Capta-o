import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/index.ts';
import type { Env } from '../src/types.ts';

const TEST_SECRET = 'test-only-jwt-secret-with-at-least-32-chars';

function base64UrlEncode(input: string | Uint8Array): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : Buffer.from(input);
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function signJwt(payload: Record<string, unknown>, secret = TEST_SECRET): Promise<string> {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(data)));
  return `${data}.${base64UrlEncode(sig)}`;
}

function createMockEnv(): Env {
  const users = new Map<string, Record<string, unknown>>([
    [
      'supa-admin-0001',
      {
        id: 'usr-admin-demo',
        supabase_user_id: 'supa-admin-0001',
        email: 'admin@demo.example.com',
        full_name: 'Admin Demo',
        role: 'admin',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ],
    [
      'supa-student-0001',
      {
        id: 'usr-student-enrolled',
        supabase_user_id: 'supa-student-0001',
        email: 'aluna.matriculada@demo.example.com',
        full_name: 'Aluna Matriculada',
        role: 'student',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ],
    [
      'supa-student-0002',
      {
        id: 'usr-student-free',
        supabase_user_id: 'supa-student-0002',
        email: 'aluno.sem.matricula@demo.example.com',
        full_name: 'Aluno Sem Matrícula',
        role: 'student',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ],
    [
      'supa-blocked-0001',
      {
        id: 'usr-student-blocked',
        supabase_user_id: 'supa-blocked-0001',
        email: 'bloqueado@demo.example.com',
        full_name: 'Aluno Bloqueado',
        role: 'student',
        is_blocked: 1,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ],
  ]);

  const courses = new Map<string, Record<string, unknown>>([
    [
      'crs-captacao-101',
      {
        id: 'crs-captacao-101',
        slug: 'captacao-imobiliaria-na-pratica',
        title: 'Captação Imobiliária na Prática',
        description: 'Curso demo',
        thumbnail_key: null,
        is_published: 1,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ],
  ]);

  const extraCourses: Record<string, unknown>[] = [
    {
      id: 'crs-em-breve',
      slug: 'curso-em-breve',
      title: 'Curso Em Breve',
      description: 'Em produção',
      thumbnail_key: null,
      is_published: 0,
      coming_soon: 1,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'crs-rascunho',
      slug: 'curso-rascunho',
      title: 'Curso Rascunho',
      description: 'Não publicar',
      thumbnail_key: null,
      is_published: 0,
      coming_soon: 0,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
  ];
  for (const c of extraCourses) courses.set(String(c.id), c);

  const modules = [
    { id: 'mod-1', course_id: 'crs-captacao-101', title: 'Módulo 1', sort_order: 1 },
  ];

  const lessons = new Map<string, Record<string, unknown>>([
    [
      'les-preview-1',
      {
        id: 'les-preview-1',
        module_id: 'mod-1',
        title: 'Aula Preview',
        description: 'Grátis',
        content: 'Texto público da preview',
        media_key: 'courses/crs-captacao-101/preview.mp4',
        media_type: 'video',
        duration_seconds: 120,
        is_preview: 1,
        available_from: null,
        sort_order: 1,
        course_id: 'crs-captacao-101',
        is_published: 1,
      },
    ],
    [
      'les-paid-1',
      {
        id: 'les-paid-1',
        module_id: 'mod-1',
        title: 'Aula Paga',
        description: 'Exclusiva',
        content: 'SEGREDO-PAGO-NAO-EXIBIR',
        media_key: 'courses/crs-captacao-101/paid.mp4',
        media_type: 'video',
        duration_seconds: 600,
        is_preview: 0,
        available_from: null,
        sort_order: 2,
        course_id: 'crs-captacao-101',
        is_published: 1,
      },
    ],
  ]);

  const enrollments = new Set<string>(['usr-student-enrolled:crs-captacao-101']);
  const progress = new Map<string, { id: string; user_id: string; lesson_id: string; completed: number; position_seconds: number; updated_at: string }>();

  const r2Objects = new Map<string, Uint8Array>([
    ['courses/crs-captacao-101/preview.mp4', new TextEncoder().encode('PREVIEW-VIDEO-BYTES-0123456789')],
    ['courses/crs-captacao-101/paid.mp4', new TextEncoder().encode('PAID-VIDEO-CONTENT-ABCDEFGHIJ')],
  ]);

  const mockDB = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          args = values;
          return stmt;
        },
        async first<T>(): Promise<T | null> {
          if (sql.includes('FROM users') && sql.includes('WHERE supabase_user_id = ?')) {
            return (users.get(String(args[0])) as T) ?? null;
          }
          if (sql.includes('FROM users') && sql.includes('WHERE id = ?')) {
            for (const u of users.values()) {
              if (u.id === args[0]) return u as T;
            }
            return null;
          }
          if (sql.includes('FROM enrollments')) {
            const key = `${args[0]}:${args[1]}`;
            return enrollments.has(key) ? ({ status: 'active', expires_at: null } as T) : null;
          }
          if (sql.includes('FROM courses') && sql.includes('WHERE slug = ? OR id = ?')) {
            for (const c of courses.values()) {
              if (c.slug === args[0] || c.id === args[1]) return c as T;
            }
            return null;
          }
          if (sql.includes('FROM lessons l') && sql.includes('WHERE l.id = ?')) {
            return (lessons.get(String(args[0])) as T) ?? null;
          }
          if (sql.includes('SELECT id FROM lesson_progress')) {
            const row = progress.get(`${args[0]}:${args[1]}`);
            return row ? ({ id: row.id } as T) : null;
          }
          return null;
        },
        async all<T>(): Promise<{ results: T[] }> {
          if (sql.includes('FROM courses')) {
            const list = [...courses.values()].filter((c) => {
              if (!sql.includes('is_published = 1')) return true;
              if (sql.includes('coming_soon = 1')) return c.is_published === 1 || c.coming_soon === 1;
              return c.is_published === 1;
            });
            return { results: list as T[] };
          }
          if (sql.includes('FROM modules')) {
            return { results: modules.filter((m) => m.course_id === args[0]) as T[] };
          }
          if (sql.includes('FROM lessons l')) {
            return { results: [...lessons.values()].filter((l) => l.course_id === args[0]) as T[] };
          }
          if (sql.includes('FROM lesson_progress')) {
            return {
              results: [...progress.values()].filter((p) => p.user_id === args[0]) as T[],
            };
          }
          if (sql.includes('FROM users')) {
            return { results: [...users.values()] as T[] };
          }
          return { results: [] };
        },
        async run() {
          if (sql.includes('INSERT INTO users')) {
            const [id, sub, email, fullName] = args as string[];
            users.set(sub, {
              id,
              supabase_user_id: sub,
              email,
              full_name: fullName,
              role: 'student',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            });
          } else if (sql.includes('INSERT INTO courses')) {
            const [id, slug, title, description, isPublished] = args as [string, string, string, string, number];
            courses.set(id, { id, slug, title, description, is_published: isPublished, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
          } else if (sql.includes('INSERT INTO lesson_progress')) {
            const [id, userId, lessonId, completed, pos] = args as [string, string, string, number, number];
            progress.set(`${userId}:${lessonId}`, { id, user_id: userId, lesson_id: lessonId, completed, position_seconds: pos, updated_at: new Date().toISOString() });
          } else if (sql.includes('UPDATE lesson_progress')) {
            const [completed, pos, , id] = args as [number, number, string | null, string];
            for (const row of progress.values()) {
              if (row.id === id) {
                row.completed = completed;
                row.position_seconds = pos;
              }
            }
          }
          return { success: true };
        },
      };
      return stmt;
    },
  } as unknown as D1Database;

  const mockR2 = {
    async put(key: string, value: unknown) {
      let bytes: Uint8Array;
      if (value instanceof Uint8Array) bytes = value;
      else if (typeof value === 'string') bytes = new TextEncoder().encode(value);
      else bytes = new Uint8Array(await new Response(value as BodyInit).arrayBuffer());
      r2Objects.set(key, bytes);
      return {};
    },
    async get(key: string, options?: { range?: { offset: number; length?: number } }) {
      const data = r2Objects.get(key);
      if (!data) return null;
      const start = options?.range?.offset ?? 0;
      const len = options?.range?.length ?? data.byteLength - start;
      const slice = data.slice(start, start + len);
      return {
        size: data.byteLength,
        body: new Response(slice).body,
        range: options?.range ? { offset: start, length: slice.byteLength } : undefined,
        httpMetadata: { contentType: 'video/mp4' },
      };
    },
  } as unknown as R2Bucket;

  return {
    DB: mockDB,
    MEDIA_BUCKET: mockR2,
    SUPABASE_URL: 'https://test.supabase.co',
    SUPABASE_ANON_KEY: 'anon-public-test-key',
    SUPABASE_JWT_SECRET: TEST_SECRET,
    ENVIRONMENT: 'test',
    ALLOWED_ORIGINS: 'http://localhost:8787',
  };
}

const futureExp = () => Math.floor(Date.now() / 1000) + 3600;

test('GET /api/health returns 200 ok', async () => {
  const env = createMockEnv();
  const res = await worker.fetch(new Request('http://localhost:8787/api/health'), env);
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean };
  assert.equal(body.ok, true);
});

test('GET /api/me rejects missing and expired tokens', async () => {
  const env = createMockEnv();

  const missing = await worker.fetch(new Request('http://localhost:8787/api/me'), env);
  assert.equal(missing.status, 401);

  const expiredToken = await signJwt({
    sub: 'supa-student-0001',
    exp: Math.floor(Date.now() / 1000) - 10,
  });
  const expired = await worker.fetch(
    new Request('http://localhost:8787/api/me', {
      headers: { Authorization: `Bearer ${expiredToken}` },
    }),
    env,
  );
  assert.equal(expired.status, 401);
});

test('Spoofed user_metadata.role=admin in JWT is ignored; D1 role wins', async () => {
  const env = createMockEnv();
  const token = await signJwt({
    sub: 'supa-student-0002',
    exp: futureExp(),
    role: 'admin',
    user_metadata: { role: 'admin' },
  });

  const meRes = await worker.fetch(
    new Request('http://localhost:8787/api/me', {
      headers: { Authorization: `Bearer ${token}` },
    }),
    env,
  );
  assert.equal(meRes.status, 200);
  const meBody = (await meRes.json()) as { user: { role: string } };
  assert.equal(meBody.user.role, 'student');

  const adminRes = await worker.fetch(
    new Request('http://localhost:8787/api/admin/users', {
      headers: { Authorization: `Bearer ${token}` },
    }),
    env,
  );
  assert.equal(adminRes.status, 403);
});

test('Preview media is public; paid media blocks unenrolled and allows enrolled with Range', async () => {
  const env = createMockEnv();

  const preview = await worker.fetch(new Request('http://localhost:8787/api/media/les-preview-1'), env);
  assert.equal(preview.status, 200);

  const paidAnon = await worker.fetch(new Request('http://localhost:8787/api/media/les-paid-1'), env);
  assert.equal(paidAnon.status, 401);

  const freeToken = await signJwt({ sub: 'supa-student-0002', exp: futureExp() });
  const paidUnenrolled = await worker.fetch(
    new Request('http://localhost:8787/api/media/les-paid-1', {
      headers: { Authorization: `Bearer ${freeToken}` },
    }),
    env,
  );
  assert.equal(paidUnenrolled.status, 403);

  const enrolledToken = await signJwt({ sub: 'supa-student-0001', exp: futureExp() });
  const paidEnrolledRange = await worker.fetch(
    new Request('http://localhost:8787/api/media/les-paid-1', {
      headers: { Authorization: `Bearer ${enrolledToken}`, Range: 'bytes=0-9' },
    }),
    env,
  );
  assert.equal(paidEnrolledRange.status, 206);
  assert.match(paidEnrolledRange.headers.get('Content-Range') ?? '', /^bytes 0-9\/\d+$/);
  const chunk = await paidEnrolledRange.text();
  assert.equal(chunk, 'PAID-VIDEO');
});

test('Progress is blocked for unenrolled student and saved for enrolled student', async () => {
  const env = createMockEnv();

  const freeToken = await signJwt({ sub: 'supa-student-0002', exp: futureExp() });
  const denied = await worker.fetch(
    new Request('http://localhost:8787/api/lessons/les-paid-1/progress', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${freeToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: true, position_seconds: 100 }),
    }),
    env,
  );
  assert.equal(denied.status, 403);

  const enrolledToken = await signJwt({ sub: 'supa-student-0001', exp: futureExp() });
  const ok = await worker.fetch(
    new Request('http://localhost:8787/api/lessons/les-paid-1/progress', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${enrolledToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: true, position_seconds: 240 }),
    }),
    env,
  );
  assert.equal(ok.status, 200);
  const saved = (await ok.json()) as { completed: boolean; position_seconds: number };
  assert.equal(saved.completed, true);
  assert.equal(saved.position_seconds, 240);
});

test('Admin can create a course; missing course returns 404', async () => {
  const env = createMockEnv();

  const notFound = await worker.fetch(new Request('http://localhost:8787/api/courses/nao-existe'), env);
  assert.equal(notFound.status, 404);

  const adminToken = await signJwt({ sub: 'supa-admin-0001', exp: futureExp() });
  const created = await worker.fetch(
    new Request('http://localhost:8787/api/admin/courses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'novo-curso', title: 'Novo Curso MVP', is_published: true }),
    }),
    env,
  );
  assert.equal(created.status, 201);
});

test('GET /api/config exposes only public Supabase config; blocked user gets 403', async () => {
  const env = createMockEnv();

  const configRes = await worker.fetch(new Request('http://localhost:8787/api/config'), env);
  assert.equal(configRes.status, 200);
  const config = (await configRes.json()) as {
    supabaseUrl: string;
    supabaseAnonKey: string;
    authEnabled: boolean;
  };
  assert.equal(config.supabaseUrl, 'https://test.supabase.co');
  assert.equal(config.authEnabled, true);

  const blockedToken = await signJwt({ sub: 'supa-blocked-0001', exp: futureExp() });
  const blocked = await worker.fetch(
    new Request('http://localhost:8787/api/me', {
      headers: { Authorization: `Bearer ${blockedToken}` },
    }),
    env,
  );
  assert.equal(blocked.status, 403);
});

test('Course detail hides paid lesson content from unenrolled student', async () => {
  const env = createMockEnv();
  const freeToken = await signJwt({ sub: 'supa-student-0002', exp: futureExp() });

  const res = await worker.fetch(
    new Request('http://localhost:8787/api/courses/captacao-imobiliaria-na-pratica', {
      headers: { Authorization: `Bearer ${freeToken}` },
    }),
    env,
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    enrolled: boolean;
    modules: { lessons: { id: string; content: string | null; locked: boolean }[] }[];
  };
  assert.equal(body.enrolled, false);
  const lessons = body.modules.flatMap((m) => m.lessons);
  const paid = lessons.find((l) => l.id === 'les-paid-1');
  const preview = lessons.find((l) => l.id === 'les-preview-1');
  assert.equal(paid?.locked, true);
  assert.equal(paid?.content, null);
  assert.equal(preview?.content, 'Texto público da preview');
});

test('Short-lived media token plays paid media without Authorization header', async () => {
  const env = createMockEnv();

  // Aluno sem matrícula não consegue emitir token
  const freeToken = await signJwt({ sub: 'supa-student-0002', exp: futureExp() });
  const denied = await worker.fetch(
    new Request('http://localhost:8787/api/media/les-paid-1/token', {
      method: 'POST',
      headers: { Authorization: `Bearer ${freeToken}` },
    }),
    env,
  );
  assert.equal(denied.status, 403);

  // Aluna matriculada emite o token (5 min)
  const enrolledToken = await signJwt({ sub: 'supa-student-0001', exp: futureExp() });
  const issued = await worker.fetch(
    new Request('http://localhost:8787/api/media/les-paid-1/token', {
      method: 'POST',
      headers: { Authorization: `Bearer ${enrolledToken}` },
    }),
    env,
  );
  assert.equal(issued.status, 200);
  const issuedBody = (await issued.json()) as { url: string; expires_at: string };
  assert.match(issuedBody.url, /^\/api\/media\/les-paid-1\?t=/);

  // Player (<video>) usa a URL com token, sem header Authorization
  const played = await worker.fetch(
    new Request(`http://localhost:8787${issuedBody.url}`, { headers: { Range: 'bytes=0-9' } }),
    env,
  );
  assert.equal(played.status, 206);
  assert.equal(await played.text(), 'PAID-VIDEO');

  // Token adulterado é rejeitado
  const tampered = `${issuedBody.url}AAAA`;
  const rejected = await worker.fetch(new Request(`http://localhost:8787${tampered}`), env);
  assert.equal(rejected.status, 401);
});

test('Admin can upload media to R2; student is blocked; bad MIME gets 415', async () => {
  const env = createMockEnv();

  const enrolledToken = await signJwt({ sub: 'supa-student-0001', exp: futureExp() });
  const studentUpload = await worker.fetch(
    new Request('http://localhost:8787/api/admin/lessons/les-paid-1/media', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${enrolledToken}`, 'Content-Type': 'video/mp4' },
      body: 'FAKE-MP4',
    }),
    env,
  );
  assert.equal(studentUpload.status, 403);

  const adminToken = await signJwt({ sub: 'supa-admin-0001', exp: futureExp() });
  const badMime = await worker.fetch(
    new Request('http://localhost:8787/api/admin/lessons/les-paid-1/media', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'text/plain' },
      body: 'nao-e-video',
    }),
    env,
  );
  assert.equal(badMime.status, 415);

  const ok = await worker.fetch(
    new Request('http://localhost:8787/api/admin/lessons/les-paid-1/media', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'video/mp4' },
      body: 'FAKE-MP4-CONTENT',
    }),
    env,
  );
  assert.equal(ok.status, 200);
  const body = (await ok.json()) as { media_url: string };
  assert.equal(body.media_url, '/api/media/les-paid-1');
});

test('Coming-soon course is listable/accessible; plain draft stays hidden', async () => {
  const env = createMockEnv();

  const listRes = await worker.fetch(new Request('http://localhost:8787/api/courses'), env);
  assert.equal(listRes.status, 200);
  const listBody = (await listRes.json()) as { courses: { slug: string }[] };
  const slugs = listBody.courses.map((c) => c.slug);
  assert.ok(slugs.includes('curso-em-breve'));
  assert.ok(!slugs.includes('curso-rascunho'));

  const soonDetail = await worker.fetch(new Request('http://localhost:8787/api/courses/curso-em-breve'), env);
  assert.equal(soonDetail.status, 200);

  const draftDetail = await worker.fetch(new Request('http://localhost:8787/api/courses/curso-rascunho'), env);
  assert.equal(draftDetail.status, 404);
});
