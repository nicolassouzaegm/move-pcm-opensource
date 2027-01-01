-- Cliente pessoa física nas propostas. Rodar depois de vendas-propostas.sql.
-- A coluna cnpj passa a guardar o documento do cliente: CNPJ (14) ou CPF (11 dígitos). Nenhum cadastro existente muda.
alter table public.move_clients drop constraint move_clients_cnpj_check;
alter table public.move_clients add constraint move_clients_cnpj_check check (cnpj is null or cnpj ~ '^([A-Z0-9]{12}[0-9]{2}|[0-9]{11})$');
comment on column public.move_clients.cnpj is 'Documento do cliente: CNPJ (14) ou CPF (11 dígitos).';
