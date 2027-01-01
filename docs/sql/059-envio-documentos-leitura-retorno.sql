-- Desfaz a 059.
drop policy document_sends_read on public.document_sends;
revoke select on public.document_sends from authenticated;
