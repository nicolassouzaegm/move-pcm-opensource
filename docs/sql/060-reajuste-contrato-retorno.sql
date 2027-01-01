-- Apaga os valores cadastrados e o histórico de reajustes.
drop function public.pcm_contract_prices();
drop function public.pcm_set_contract_price(uuid, bigint, date);
drop function public.pcm_apply_adjustment(uuid, bigint, text, numeric, date);
drop table public.contract_adjustments;
drop table public.contract_prices;
