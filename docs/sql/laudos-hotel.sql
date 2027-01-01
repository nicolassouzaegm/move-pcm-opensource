-- Separa os laudos de hotéis (Manutenção) dos laudos dos outros clientes (Vendas). Rodar uma vez, depois de laudos-avisos.sql.
-- Os laudos que já existem ficam como de hotel; em seguida, marcar os outros clientes com hotel=false.
alter table public.laudos add column hotel boolean not null default true;
comment on column public.laudos.hotel is 'true: controle Laudos Hotéis, na Manutenção. false: controle de laudos dos outros clientes, em Vendas.';
