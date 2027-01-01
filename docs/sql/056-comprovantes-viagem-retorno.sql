-- Desfaz a 056. Os arquivos continuam no bucket pcm-trips: baixe a cópia antes; o bucket é removido pelo painel, à mão.
-- Publique antes a versão anterior do aplicativo.
drop function public.pcm_add_trip_file(bigint, text);
drop policy pcm_trips_read on storage.objects;
drop policy pcm_trips_upload on storage.objects;
drop table public.trip_files;
drop function pcm_private.trip_file_guard();
