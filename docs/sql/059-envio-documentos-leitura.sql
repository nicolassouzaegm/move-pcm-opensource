-- 05-4b: a gestão lê as anotações de envio, para elas entrarem na cópia dos dados. Gravação continua só pela função.
-- Aditiva: uma permissão de leitura e uma regra. Retorno: 059-envio-documentos-leitura-retorno.sql.
grant select on public.document_sends to authenticated;
create policy document_sends_read on public.document_sends for select to authenticated using ((select pcm_private.is_admin()));
