-- Dados fictícios exclusivamente para desenvolvimento e testes locais.
-- NÃO utilize estes registros em produção.

INSERT OR IGNORE INTO users (id, supabase_user_id, email, full_name, role)
VALUES
  ('usr-admin-demo', 'supa-admin-0001', 'admin@demo.example.com', 'Admin Demonstração', 'admin'),
  ('usr-student-enrolled', 'supa-student-0001', 'aluna.matriculada@demo.example.com', 'Aluna Matriculada', 'student'),
  ('usr-student-free', 'supa-student-0002', 'aluno.sem.matricula@demo.example.com', 'Aluno Sem Matrícula', 'student');

INSERT OR IGNORE INTO courses (id, slug, title, description, is_published)
VALUES
  (
    'crs-captacao-101',
    'captacao-imobiliaria-na-pratica',
    'Captação Imobiliária na Prática',
    'Método passo a passo para prospectar, abordar proprietários e fechar exclusividades com previsibilidade.',
    1
  ),
  (
    'crs-rascunho-demo',
    'negociacao-avancada',
    'Negociação Avançada (Rascunho)',
    'Curso em preparação visível apenas para administradores.',
    0
  );

INSERT OR IGNORE INTO modules (id, course_id, title, sort_order)
VALUES
  ('mod-1', 'crs-captacao-101', 'Módulo 1 — Fundamentos da Captação', 1),
  ('mod-2', 'crs-captacao-101', 'Módulo 2 — Abordagem e Fechamento', 2);

INSERT OR IGNORE INTO lessons (id, module_id, title, description, media_key, media_type, duration_seconds, is_preview, sort_order)
VALUES
  (
    'les-preview-1',
    'mod-1',
    'Boas-vindas e visão geral do método',
    'Aula gratuita de apresentação do curso.',
    'courses/crs-captacao-101/preview-boas-vindas.mp4',
    'video',
    420,
    1,
    1
  ),
  (
    'les-paid-1',
    'mod-1',
    'Mapeamento de região e imóveis-alvo',
    'Aula exclusiva para alunos matriculados.',
    'courses/crs-captacao-101/mapeamento-regiao.mp4',
    'video',
    960,
    0,
    2
  ),
  (
    'les-paid-pdf',
    'mod-2',
    'Script de abordagem em PDF',
    'Material complementar em PDF protegido no R2.',
    'courses/crs-captacao-101/script-abordagem.pdf',
    'pdf',
    0,
    0,
    1
  );

INSERT OR IGNORE INTO enrollments (id, user_id, course_id, status)
VALUES
  ('enr-demo-1', 'usr-student-enrolled', 'crs-captacao-101', 'active');

INSERT OR IGNORE INTO lesson_progress (id, user_id, lesson_id, completed, position_seconds)
VALUES
  ('prg-demo-1', 'usr-student-enrolled', 'les-preview-1', 1, 420);
