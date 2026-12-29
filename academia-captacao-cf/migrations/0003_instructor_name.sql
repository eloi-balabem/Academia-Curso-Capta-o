-- Academia da Captação — Autor/instrutor exibido nos cards (ex.: Innovarch, MH Assessoria)
-- Origem: courses.instructor_id na base atual (nem sempre é um nome legível;
-- o script de migração só promove a texto quando parece nome, senão fica NULL
-- e o frontend usa o padrão da marca).
ALTER TABLE courses ADD COLUMN instructor_name TEXT;
