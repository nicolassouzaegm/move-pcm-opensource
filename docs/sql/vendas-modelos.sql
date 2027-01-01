-- Modelos de equipamento da biblioteca de Propostas. Rodar uma vez, depois de vendas-propostas.sql.
-- A proposta guarda uma cópia dos dados: mudar ou arquivar um modelo não altera proposta já feita.
create table public.move_equipment_models (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  description text not null default '' check (length(description) <= 4000),
  specs jsonb not null default '{}' check (jsonb_typeof(specs)='object' and length(specs::text) <= 20000),
  extras jsonb not null default '[]' check (jsonb_typeof(extras)='array' and length(extras::text) <= 20000),
  unit_price numeric(14,2) check (unit_price between 0 and 1000000000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index move_models_active_name_idx on public.move_equipment_models (lower(btrim(name))) where active;
alter table public.move_equipment_models enable row level security;
revoke all on public.move_equipment_models from anon, authenticated;
grant select, insert, update on public.move_equipment_models to authenticated;
create policy gestor_le on public.move_equipment_models for select to authenticated using ((select vendas_privado.autorizado()));
create policy gestor_cria on public.move_equipment_models for insert to authenticated with check ((select vendas_privado.autorizado()));
create policy gestor_altera on public.move_equipment_models for update to authenticated using ((select vendas_privado.autorizado())) with check ((select vendas_privado.autorizado()));
create trigger move_models_touch before update on public.move_equipment_models for each row execute function vendas_privado.propostas_carimbo();

-- A mesma função de vendas-propostas.sql, agora com os modelos na cópia de segurança.
create or replace function vendas_privado.propostas_copiar(p_motivo text) returns uuid language plpgsql security definer set search_path='' as $$
declare t text; linhas jsonb; tabelas jsonb := '{}'; contagem jsonb; v jsonb; novo uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(740023);
  if p_motivo='manual' and exists (select 1 from vendas_privado.propostas_copias where created_at>clock_timestamp()-interval '2 minutes') then raise exception 'Já existe uma cópia recente. Aguarde dois minutos ou baixe a cópia existente.'; end if;
  foreach t in array array['move_clients','move_proposals','move_revisions','move_attachments','move_settings','move_service_catalog','move_norm_catalog','move_equipment_models','move_status_events'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by x.id),''[]'') from public.%I x', t) into linhas;
    tabelas := tabelas || jsonb_build_object(t,linhas);
  end loop;
  -- O formato original também traz pessoas e auditoria de acesso; aqui quem cuida disso é o PCM.
  tabelas := tabelas || jsonb_build_object('member_audit','[]'::jsonb,'move_members',(select coalesce(jsonb_agg(jsonb_build_object('user_id',id,'display_name',name,'role','admin','active',active) order by id),'[]') from public.profiles where role='admin'));
  select jsonb_object_agg(key,jsonb_array_length(value)) into contagem from jsonb_each(tabelas);
  v := jsonb_build_object('format','move-propostas-backup','version',1,'created_at',clock_timestamp(),'tables',tabelas,'counts',contagem);
  if octet_length(v::text)>8388608 then raise exception 'Cópia acima de 8 MB. Configure backup externo antes de continuar.'; end if;
  insert into vendas_privado.propostas_copias(reason,payload,counts,bytes,sha256) values (p_motivo,v,contagem,octet_length(v::text),encode(sha256(convert_to(v::text,'UTF8')),'hex')) returning id into novo;
  delete from vendas_privado.propostas_copias where id in (select id from vendas_privado.propostas_copias order by created_at desc, id desc offset 7);
  return novo;
end $$;

-- Nomes e normas da tabela de Alex (23/12/2026). Passageiros: 75 kg por pessoa. O resto da ficha é preenchido na tela.
insert into public.move_equipment_models (name, specs) values
  ('Acme MRL 450', '{"tipo": "Passageiros", "passageiros": "6", "capacidade": "450", "casa": "Sem casa de máquinas (MRL)", "acionamento": "Elétrico", "norma": "ABNT NBR 16858-1"}'),
  ('Acme MRL 600', '{"tipo": "Passageiros", "passageiros": "8", "capacidade": "600", "casa": "Sem casa de máquinas (MRL)", "acionamento": "Elétrico", "norma": "ABNT NBR 16858-1"}'),
  ('Acme MRL 750', '{"tipo": "Passageiros", "passageiros": "10", "capacidade": "750", "casa": "Sem casa de máquinas (MRL)", "acionamento": "Elétrico", "norma": "ABNT NBR 16858-1"}'),
  ('Move Hydro 450', '{"tipo": "Passageiros", "passageiros": "6", "capacidade": "450", "acionamento": "Hidráulico", "norma": "ABNT NBR 16858-1"}'),
  ('Move Hydro 600', '{"tipo": "Passageiros", "passageiros": "8", "capacidade": "600", "acionamento": "Hidráulico", "norma": "ABNT NBR 16858-1"}'),
  ('Acme Home 300', '{"tipo": "Residencial unifamiliar", "passageiros": "4", "capacidade": "300", "norma": "ABNT NBR 12892"}'),
  ('Acme Home 375', '{"tipo": "Residencial unifamiliar", "passageiros": "5", "capacidade": "375", "norma": "ABNT NBR 12892"}'),
  ('Move Access 250', '{"tipo": "Plataforma de acessibilidade", "capacidade": "250", "norma": "ABNT NBR ISO 9386-1"}'),
  ('Move Access 300', '{"tipo": "Plataforma de acessibilidade", "capacidade": "300", "norma": "ABNT NBR ISO 9386-1"}'),
  ('Acme Cargo 500', '{"tipo": "Cargas", "capacidade": "500"}'),
  ('Acme Cargo 1000', '{"tipo": "Cargas", "capacidade": "1000"}');
