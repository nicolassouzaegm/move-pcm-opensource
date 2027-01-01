set check_function_bodies=off;
-- 077: lista curta de EPI, igual à usada na ficha do Iago. Só muda dado: os demais ficam inativos, com o histórico.
-- Aplicada na produção em 30/12/2026. Retorno: update public.pcm_epi_catalog set active=true;
update public.pcm_epi_catalog set active=(name in ('Balaclava','Bota','Capacete','Cinto paraquedista + talabarte','Luva','Óculos','Protetor auricular')),updated_at=now();
