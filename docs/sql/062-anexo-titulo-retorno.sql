-- Desfaz a 062. Os arquivos continuam no bucket pcm-finance: baixe a cópia antes; o bucket é removido pelo painel, à mão.
-- Publique antes a versão anterior do aplicativo.
drop function public.fin_anexar(bigint, text);
drop policy pcm_finance_read on storage.objects;
drop policy pcm_finance_upload on storage.objects;
drop table public.fin_anexos;
