-- 08-4: prazos de retorno das propostas, ajustáveis. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: uma coluna com o padrão que já valia (3, 7 e 15 dias). Retorno: 048-prazos-retorno-retorno.sql.
alter table public.vendas_ajustes add column retorno_dias integer[] not null default '{3,7,15}'
  constraint vendas_ajustes_retorno_dias_check check (
    cardinality(retorno_dias) = 3 and array_position(retorno_dias, null) is null
    and retorno_dias[1] >= 1 and retorno_dias[1] < retorno_dias[2] and retorno_dias[2] < retorno_dias[3] and retorno_dias[3] <= 365);
grant update (retorno_dias) on public.vendas_ajustes to authenticated;
