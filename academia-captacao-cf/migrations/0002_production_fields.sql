-- Academia da Captação — Campos de produção (Fase 2)
-- Adiciona, sem remover nada da 0001, os campos usados pela base real atual
-- (Supabase: profiles/cursos/aulas em português) para a migração de dados.
-- Todas as colunas novas são opcionais para manter compatibilidade com o seed demo.

-- courses: subtitulo, categoria, nivel, horas, cover/poster, preco, sales_url...
ALTER TABLE courses ADD COLUMN subtitle TEXT;
ALTER TABLE courses ADD COLUMN category TEXT;
ALTER TABLE courses ADD COLUMN level TEXT;
ALTER TABLE courses ADD COLUMN hours REAL;
ALTER TABLE courses ADD COLUMN cover_key TEXT;
ALTER TABLE courses ADD COLUMN price_cents INTEGER;
ALTER TABLE courses ADD COLUMN old_price_cents INTEGER;
ALTER TABLE courses ADD COLUMN sales_url TEXT;
ALTER TABLE courses ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1));
ALTER TABLE courses ADD COLUMN coming_soon INTEGER NOT NULL DEFAULT 0 CHECK (coming_soon IN (0, 1));
ALTER TABLE courses ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;

-- lessons: conteudo, tipo, link_url, anexos, file_key (PDF), hls_key...
ALTER TABLE lessons ADD COLUMN content TEXT;
ALTER TABLE lessons ADD COLUMN lesson_type TEXT;
ALTER TABLE lessons ADD COLUMN file_key TEXT;
ALTER TABLE lessons ADD COLUMN link_url TEXT;
ALTER TABLE lessons ADD COLUMN attachment_key TEXT;
ALTER TABLE lessons ADD COLUMN attachment_name TEXT;
ALTER TABLE lessons ADD COLUMN hls_key TEXT;

-- users (origem: profiles): telefone, bloqueado, lembretes por e-mail
ALTER TABLE users ADD COLUMN phone TEXT;
ALTER TABLE users ADD COLUMN is_blocked INTEGER NOT NULL DEFAULT 0 CHECK (is_blocked IN (0, 1));
ALTER TABLE users ADD COLUMN email_reminders INTEGER NOT NULL DEFAULT 1 CHECK (email_reminders IN (0, 1));

-- enrollments: origem (checkout manual, gratuito, pacote...)
ALTER TABLE enrollments ADD COLUMN source TEXT;

-- lesson_progress: quando concluiu (origem: progress.concluida_em)
ALTER TABLE lesson_progress ADD COLUMN completed_at TEXT;
