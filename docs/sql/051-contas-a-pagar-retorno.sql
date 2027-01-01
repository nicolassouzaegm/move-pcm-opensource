-- Desfaz a 051. APAGA o radar de contas a pagar: anote antes o que estiver em aberto.
drop function public.fin_a_pagar_marcar(bigint, text, date);
drop function public.fin_a_pagar_guardar(text, text, bigint, date, text);
drop table public.fin_a_pagar;
