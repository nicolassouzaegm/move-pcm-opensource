-- Desfaz a 045. APAGA os motivos registrados: exporte antes. Publique antes a versão anterior do aplicativo.
alter table public.vendas_negocios drop column motivo_perda;
