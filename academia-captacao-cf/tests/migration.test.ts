import assert from 'node:assert/strict';
import test from 'node:test';
// @ts-expect-error - script .mjs sem tipos
import { buildImportSql, filterAdminOnly, mapRole } from '../scripts/migrate-from-supabase.mjs';

test('mapRole só promove admin quando o papel atual é admin', () => {
  assert.equal(mapRole('admin'), 'admin');
  assert.equal(mapRole('proprietario'), 'admin'); // papel real do dono na base atual
  assert.equal(mapRole('administrador'), 'admin');
  assert.equal(mapRole('aluno'), 'student');
  assert.equal(mapRole(null), 'student');
});

test('buildImportSql mapeia os campos reais (PT) e escapa aspas', () => {
  const sql = buildImportSql({
    profiles: [
      {
        id: '11111111-1111-1111-1111-111111111111',
        nome: "Aluna O'Brien",
        email: 'ALUNA@DEMO.EXAMPLE.COM',
        papel: 'admin',
        telefone: '+55 48 99999-0000',
        bloqueado: false,
        criado_em: '2026-01-01T00:00:00.000Z',
      },
    ],
    courses: [
      {
        id: 'crs-real-1',
        titulo: 'Captação na Prática',
        subtitulo: 'Do zero à matrícula',
        descricao: 'Curso real',
        categoria: 'Imóveis',
        nivel: 'iniciante',
        horas: 12,
        cover: 'covers/cap.jpg',
        preco: 49700,
        destaque: true,
        publicado: true,
        ordem: 1,
        slug: 'captacao-na-pratica',
        criado_em: '2026-01-01T00:00:00.000Z',
      },
    ],
    modules: [{ id: 'mod-real-1', course_id: 'crs-real-1', titulo: 'Fundamentos', posicao: 1 }],
    lessons: [
      {
        id: 'les-real-1',
        module_id: 'mod-real-1',
        titulo: 'Aula 1',
        descricao: '',
        conteudo: 'Texto da aula',
        tipo: 'video',
        video_key: 'courses/crs-real-1/aula1.mp4',
        duracao: 600,
        gratuita: true,
        posicao: 1,
      },
      {
        id: 'les-real-2',
        module_id: 'mod-real-1',
        titulo: 'PDF comercial',
        file_key: 'courses/crs-real-1/guia.pdf',
        tipo: 'pdf',
      },
    ],
    enrollments: [
      {
        user_id: '11111111-1111-1111-1111-111111111111',
        course_id: 'crs-real-1',
        matriculado: '2026-01-02T00:00:00.000Z',
        origem: 'hotmart',
        ativo: true,
      },
    ],
    progress: [
      {
        user_id: '11111111-1111-1111-1111-111111111111',
        lesson_id: 'les-real-1',
        concluida: true,
        assistido: 600,
        concluida_em: '2026-01-03T00:00:00.000Z',
        atualizado_em: '2026-01-03T00:00:00.000Z',
      },
    ],
  });

  // usuário: id determinístico a partir do UUID do Supabase, e-mail minúsculo, aspas escapadas
  assert.match(sql, /usr-11111111-1111-1111-1111-111111111111/);
  assert.match(sql, /aluna@demo\.example\.com/);
  assert.match(sql, /Aluna O''Brien/);
  assert.match(sql, /'admin'/);
  // curso: campos novos + preço em centavos
  assert.match(sql, /INSERT OR IGNORE INTO courses/);
  assert.match(sql, /49700/);
  // aula gratuita -> is_preview=1; vídeo -> media_key; PDF -> file_key/media_type pdf
  assert.match(sql, /courses\/crs-real-1\/aula1\.mp4/);
  assert.match(sql, /courses\/crs-real-1\/guia\.pdf/);
  // matrícula e progresso mapeados
  assert.match(sql, /'hotmart'/);
  assert.match(sql, /INSERT OR IGNORE INTO lesson_progress/);
});

test('filterAdminOnly keeps only owner profiles and their enrollments/progress', () => {
  const filtered = filterAdminOnly({
    profiles: [
      { id: 'owner-1', papel: 'proprietario' },
      { id: 'student-1', papel: 'aluno' },
      { id: 'student-2', papel: 'aluno' },
    ],
    courses: [],
    modules: [],
    lessons: [],
    enrollments: [
      { user_id: 'owner-1', course_id: 'c1' },
      { user_id: 'student-1', course_id: 'c1' },
      { user_id: 'student-2', course_id: 'c2' },
    ],
    progress: [{ user_id: 'student-1', lesson_id: 'l1' }],
  });
  assert.deepEqual(filtered.profiles.map((p) => p.id), ['owner-1']);
  assert.deepEqual(filtered.enrollments.map((e) => e.user_id), ['owner-1']);
  assert.equal(filtered.progress.length, 0);
});
