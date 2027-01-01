-- Desfaz a 050. APAGA as marcações de faturado: anote as referências antes.
drop function public.pcm_void_billing_mark(bigint, text);
drop function public.pcm_mark_billed(uuid, date, text[], text);
drop table public.billing_marks;
drop function pcm_private.billing_mark_guard();
