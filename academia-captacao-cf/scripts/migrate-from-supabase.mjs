#!/usr/bin/env node
/**
 * Exporta os dados atuais da Academia (Supabase Postgres) e gera um SQL
 * idempotente (INSERT OR IGNORE) para importar no Cloudflare D1.
 *
 * Uso:
 *   SUPABASE_URL=https://SEU-PROJETO.supabase.co \
 *   SUPABASE_SERVICE_ROLE_KEY=... \
 *   npm run db:export:supabase
 *
 * Opções:
 *   --out <caminho>   arquivo de saída (padrão: imports/supabase_import.sql)
 *   --dry-run         só imprime as contagens, sem escrever o arquivo
 *   --admin-only      começa limpo: importa apenas perfis admin/proprietário
 *                     (alunos, matrículas e progresso deles ficam de fora)
 *
 * Somente leitura na origem: usa a API REST (PostgREST) com service role.
 * O arquivo gerado contém dados reais — nunca faça commit dele (ver .gitignore).
 */

function sqlValue(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  return `'${String(value).replace(/'/g, "''")}'`;
}

function insertStmt(table, columns, row) {
  const values = columns.map((col) => sqlValue(row[col])).join(', ');
  return `INSERT OR IGNORE INTO ${table} (${columns.join(', ')}) VALUES (${values});`;
}

function boolToInt(value) {
  return value ? 1 : 0;
}

export function mapRole(papel) {
  const normalized = String(papel ?? '').toLowerCase();
  // Valores reais da base atual: 'proprietario' (dono) e 'aluno'.
  return normalized.includes('admin') || normalized.includes('proprietario') || normalized.includes('owner')
    ? 'admin'
    : 'student';
}

/** Filtra a exportação para apenas administradores/proprietários (base nova vazia de alunos). */
export function filterAdminOnly(data) {
  const profiles = (data.profiles ?? []).filter((p) => mapRole(p.papel) === 'admin');
  const keepIds = new Set(profiles.map((p) => p.id));
  return {
    ...data,
    profiles,
    enrollments: (data.enrollments ?? []).filter((e) => keepIds.has(e.user_id)),
    progress: (data.progress ?? []).filter((pr) => keepIds.has(pr.user_id)),
  };
}

export function d1UserId(supabaseUserId) {
  return `usr-${supabaseUserId}`;
}

function looksLikeHumanName(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 80) return false;
  if (/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(trimmed)) return false; // UUID não é nome
  return /[a-zà-ÿ]/i.test(trimmed);
}

function deriveMediaType(lesson) {
  if (lesson.video_key || lesson.hls_key) return 'video';
  if (lesson.file_key) return 'pdf';
  if (lesson.link_url) return 'link';
  return 'video';
}

export function buildImportSql({ profiles = [], courses = [], modules = [], lessons = [], enrollments = [], progress = [] }) {
  const lines = [
    '-- Gerado por scripts/migrate-from-supabase.mjs — NÃO commitar (contém dados reais).',
    '-- Idempotente: INSERT OR IGNORE permite reexecutar sem duplicar.',
    'PRAGMA foreign_keys = ON;',
    '',
  ];

  for (const p of profiles) {
    lines.push(
      insertStmt('users', ['id', 'supabase_user_id', 'email', 'full_name', 'role', 'phone', 'is_blocked', 'email_reminders', 'created_at', 'updated_at'], {
        id: d1UserId(p.id),
        supabase_user_id: p.id,
        email: String(p.email ?? '').toLowerCase(),
        full_name: p.nome ?? '',
        role: mapRole(p.papel),
        phone: p.telefone ?? null,
        is_blocked: boolToInt(p.bloqueado),
        email_reminders: p.email_lembretes === false ? 0 : 1,
        created_at: p.criado_em ?? null,
        updated_at: p.criado_em ?? null,
      }),
    );
  }

  for (const c of courses) {
    lines.push(
      insertStmt(
        'courses',
        ['id', 'slug', 'title', 'subtitle', 'description', 'category', 'level', 'hours', 'cover_key', 'thumbnail_key', 'instructor_name', 'price_cents', 'old_price_cents', 'sales_url', 'is_featured', 'coming_soon', 'sort_order', 'is_published', 'created_at', 'updated_at'],
        {
          id: c.id,
          slug: c.slug || c.codigo || c.id,
          title: c.titulo ?? '',
          subtitle: c.subtitulo ?? null,
          description: c.descricao ?? '',
          category: c.categoria ?? null,
          level: c.nivel ?? null,
          hours: c.horas ?? null,
          cover_key: c.cover || c.poster || c.hero || null,
          thumbnail_key: c.poster || c.cover || null,
          instructor_name: looksLikeHumanName(c.instructor_id) ? c.instructor_id.trim() : null,
          price_cents: c.preco ?? null,
          old_price_cents: c.preco_antigo ?? null,
          sales_url: c.sales_url ?? null,
          is_featured: boolToInt(c.destaque),
          coming_soon: boolToInt(c.em_breve),
          sort_order: c.ordem ?? 0,
          is_published: c.publicado === false ? 0 : 1,
          created_at: c.criado_em ?? null,
          updated_at: c.atualizado_em ?? c.criado_em ?? null,
        },
      ),
    );
  }

  for (const m of modules) {
    lines.push(
      insertStmt('modules', ['id', 'course_id', 'title', 'sort_order'], {
        id: m.id,
        course_id: m.course_id,
        title: m.titulo ?? '',
        sort_order: m.posicao ?? 0,
      }),
    );
  }

  for (const l of lessons) {
    lines.push(
      insertStmt(
        'lessons',
        ['id', 'module_id', 'title', 'description', 'content', 'lesson_type', 'media_key', 'file_key', 'link_url', 'attachment_key', 'attachment_name', 'hls_key', 'media_type', 'duration_seconds', 'is_preview', 'sort_order'],
        {
          id: l.id,
          module_id: l.module_id,
          title: l.titulo ?? '',
          description: l.descricao ?? '',
          content: l.conteudo ?? null,
          lesson_type: l.tipo ? String(l.tipo) : null,
          media_key: l.video_key ?? null,
          file_key: l.file_key ?? null,
          link_url: l.link_url ?? null,
          attachment_key: l.attachment_key ?? null,
          attachment_name: l.attachment_nome ?? null,
          hls_key: l.hls_key ?? null,
          media_type: deriveMediaType(l),
          duration_seconds: l.duracao ?? 0,
          is_preview: boolToInt(l.gratuita),
          sort_order: l.posicao ?? 0,
        },
      ),
    );
  }

  for (const e of enrollments) {
    lines.push(
      insertStmt('enrollments', ['id', 'user_id', 'course_id', 'status', 'source', 'enrolled_at'], {
        id: `enr-${e.user_id}-${e.course_id}`,
        user_id: d1UserId(e.user_id),
        course_id: e.course_id,
        status: e.ativo === false ? 'revoked' : 'active',
        source: e.origem ?? 'manual',
        enrolled_at: e.matriculado ?? null,
      }),
    );
  }

  for (const pr of progress) {
    lines.push(
      insertStmt('lesson_progress', ['id', 'user_id', 'lesson_id', 'completed', 'position_seconds', 'completed_at', 'updated_at'], {
        id: `prg-${pr.user_id}-${pr.lesson_id}`,
        user_id: d1UserId(pr.user_id),
        lesson_id: pr.lesson_id,
        completed: boolToInt(pr.concluida),
        position_seconds: pr.assistido ?? 0,
        completed_at: pr.concluida_em ?? null,
        updated_at: pr.atualizado_em ?? null,
      }),
    );
  }

  return `${lines.join('\n')}\n`;
}

async function fetchTable(baseUrl, serviceKey, table) {
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const url = `${baseUrl.replace(/\/$/, '')}/rest/v1/${table}?select=*&limit=${pageSize}&offset=${offset}`;
    const res = await fetch(url, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`Falha ao ler ${table}: HTTP ${res.status} ${await res.text()}`);
    }
    const batch = await res.json();
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return rows;
}

export async function main(argv = process.argv.slice(2)) {
  const outIndex = argv.indexOf('--out');
  const outPath = outIndex >= 0 ? argv[outIndex + 1] : 'imports/supabase_import.sql';
  const dryRun = argv.includes('--dry-run');

  const baseUrl = process.env.SUPABASE_URL;
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.SUPA_SERVICE_KEY;
  if (!baseUrl || !serviceKey) {
    throw new Error(
      'Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (somente na sua sessão local, nunca em chat/commit).',
    );
  }

  let data = {
    profiles: await fetchTable(baseUrl, serviceKey, 'profiles'),
    courses: await fetchTable(baseUrl, serviceKey, 'courses'),
    modules: await fetchTable(baseUrl, serviceKey, 'modules'),
    lessons: await fetchTable(baseUrl, serviceKey, 'lessons'),
    enrollments: await fetchTable(baseUrl, serviceKey, 'enrollments'),
    progress: await fetchTable(baseUrl, serviceKey, 'progress'),
  };

  if (argv.includes('--admin-only')) {
    data = filterAdminOnly(data);
    console.log('--admin-only: apenas administradores/proprietários serão importados (alunos fora).');
  }

  console.log(
    `Perfis: ${data.profiles.length} | Cursos: ${data.courses.length} | Módulos: ${data.modules.length} | ` +
      `Aulas: ${data.lessons.length} | Matrículas: ${data.enrollments.length} | Progresso: ${data.progress.length}`,
  );

  if (dryRun) {
    console.log('--dry-run: nenhum arquivo escrito.');
    return data;
  }

  const { mkdir, writeFile } = await import('node:fs/promises');
  const { dirname } = await import('node:path');
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, buildImportSql(data), 'utf8');
  console.log(`SQL gerado em ${outPath} (não commitar). Importe com:`);
  console.log(`  npx wrangler d1 execute <DATABASE> --remote --file=${outPath}`);
  return data;
}

const isMain = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
