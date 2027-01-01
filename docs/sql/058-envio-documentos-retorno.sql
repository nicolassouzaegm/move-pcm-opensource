-- Desfaz a 058 e apaga as anotações de envio de OS e proposta. Publique antes a versão anterior do aplicativo.
drop function public.pcm_document_sends(text, uuid);
drop function public.pcm_log_document_send(text, uuid);
drop function pcm_private.document_send_check(text, uuid);
drop table public.document_sends;
