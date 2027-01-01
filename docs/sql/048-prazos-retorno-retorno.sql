-- Desfaz a 048. Os prazos voltam a 3, 7 e 15. Publique antes a versão anterior do aplicativo.
alter table public.vendas_ajustes drop column retorno_dias;
