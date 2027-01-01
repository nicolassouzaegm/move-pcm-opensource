-- Retorno da 064, apenas para reversão deliberada/testes isolados. APAGA pedidos e assinaturas: exportar e conferir os dados antes; não executar automaticamente em produção.
drop function public.pcm_epi_receive(bigint,text);
drop function public.pcm_epi_deliver(bigint,text);
drop function public.pcm_epi_stock(bigint);
drop function public.pcm_epi_request(text[]);
drop function pcm_private.epi_receive(bigint,text);
drop function pcm_private.epi_deliver(bigint,text);
drop function pcm_private.epi_stock(bigint);
drop function pcm_private.epi_request(text[]);
drop table public.epi_requests;
