-- Retorno da 072: remove só o mecanismo de importação. Os títulos importados continuam no livro (origem 'auvo').
drop function if exists public.fin_srv_importar_auvo(jsonb, uuid, boolean);
drop table if exists public.fin_auvo_importacoes;
drop table if exists public.fin_auvo_titulos;
