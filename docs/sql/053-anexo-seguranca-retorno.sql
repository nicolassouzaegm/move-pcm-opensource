-- Desfaz a 053. Os arquivos continuam no bucket pcm-safety: baixe a cópia antes; o bucket é removido pelo painel, à mão.
-- Publique antes a versão anterior do aplicativo.
drop function public.pcm_add_safety_file(bigint, text);
drop policy pcm_safety_read on storage.objects;
drop policy pcm_safety_upload on storage.objects;
drop table public.safety_files;
drop function pcm_private.safety_file_guard();
