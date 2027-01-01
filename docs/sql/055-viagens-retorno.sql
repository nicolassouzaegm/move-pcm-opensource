-- Desfaz a 055. APAGA as viagens guardadas. Se a 056 estiver aplicada, rode antes o retorno dela.
drop function public.pcm_void_trip(bigint);
drop function public.pcm_save_trip(date, text, bigint, jsonb);
drop table public.trip_records;
drop function pcm_private.trip_record_guard();
