-- Se a 064 (EPI) estiver aplicada, rode antes 064-epi-solicitacoes-retorno.sql somente após exportação conferida.
-- Se a 053 (anexos) estiver aplicada, rode antes 053-anexo-seguranca-retorno.sql.
-- Desfaz a 043. APAGA os registros de segurança: exporte antes se já houver algum.
drop function public.pcm_acknowledge_safety_record(bigint);
drop function public.pcm_void_safety_record(bigint, text);
drop function public.pcm_add_safety_record(uuid, text, text, date, date, text, text);
drop table public.safety_records;
drop function pcm_private.safety_record_guard();
