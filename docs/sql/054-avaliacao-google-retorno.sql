-- Desfaz a 054. APAGA o link e o histórico de pedidos de avaliação.
drop function public.pcm_record_review_request(uuid, boolean);
drop function public.pcm_set_review_link(text);
drop table public.review_requests;
drop table public.review_settings;
