-- 08-3: motivo de perda do negócio. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: uma coluna com padrão vazio; nada existente muda. Retorno: 045-motivo-perda-retorno.sql.
alter table public.vendas_negocios add column motivo_perda text not null default ''
  constraint vendas_negocios_motivo_perda_check check (motivo_perda in ('','Preço','Prazo','Escolheu outra empresa','Cliente desistiu','Sem resposta','Outro'));
grant insert (motivo_perda), update (motivo_perda) on public.vendas_negocios to authenticated;
