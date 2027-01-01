-- Desfaz a 041. Perde só as marcações de dia; preventivas, pendências e atendimentos não são tocados.
drop function public.pcm_set_plan_item(text, date, text, uuid);
drop table public.plan_day_items;
