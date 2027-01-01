-- Desfaz a 049. Os arquivos continuam no bucket pcm-tools: baixe a cópia antes; o bucket é removido pelo painel, à mão.
-- Publique antes a versão anterior do aplicativo.
drop function public.pcm_set_tool_photo(uuid, text);
drop policy pcm_tool_photo_read on storage.objects;
drop policy pcm_tool_photo_upload on storage.objects;
alter table public.tools drop column photo_path;
