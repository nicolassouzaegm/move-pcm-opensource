-- Desfaz a 061. APAGA fornecedores, títulos e baixas do livro: copie os dados antes, se houver.
-- Se a 062 foi aplicada, rode antes 062-anexo-titulo-retorno.sql.
drop function public.fin_baixa_estornar(bigint[], text);
drop function public.fin_baixar(jsonb, date, uuid, text);
drop function public.fin_titulo_cancelar(bigint, integer, text);
drop function public.fin_titulo_guardar(bigint, integer, jsonb);
drop function public.fin_fornecedor_guardar(uuid, jsonb);
drop function fin_privado.documento_valido(text);
drop view public.fin_titulos_situacao;
drop table public.fin_baixas;
drop table public.fin_titulos;
drop table public.fin_fornecedores;
