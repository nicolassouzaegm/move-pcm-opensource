-- Propostas comerciais dentro de Vendas (antigo Move Propostas). Rodar depois de vendas.sql.
-- Os nomes "move_" são os do sistema original: a tela e as cópias de segurança já baixadas dependem deles.
-- Só gestor ativo do PCM acessa (vendas_privado.autorizado). Número, revisão e situação só mudam pelas funções.
create table public.move_clients (
  id uuid primary key default gen_random_uuid(),
  cnpj text unique check (cnpj is null or cnpj ~ '^[A-Z0-9]{12}[0-9]{2}$'),
  legal_name text not null check (length(trim(legal_name)) > 0),
  trade_name text not null default '',
  email text not null default '',
  phone text not null default '',
  address jsonb not null default '{}' check (jsonb_typeof(address)='object'),
  contacts jsonb not null default '[]' check (jsonb_typeof(contacts)='array'),
  locations jsonb not null default '[]' check (jsonb_typeof(locations)='array'),
  source text not null default 'manual',
  external_id text,
  extra jsonb not null default '{}' check (jsonb_typeof(extra)='object'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, external_id)
);
create index move_clients_legal_name_idx on public.move_clients (lower(legal_name));

create table public.move_proposals (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.move_clients(id) on delete set null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  title text not null default '',
  client_snapshot jsonb not null default '{}' check (jsonb_typeof(client_snapshot)='object'),
  content jsonb not null default '{}' check (jsonb_typeof(content)='object'),
  status text not null default 'rascunho' check (status in ('rascunho','aguardando_orcamento','em_revisao','aprovada_internamente','emitida','enviada','aceita','recusada','arquivada')),
  number_seq integer check (number_seq > 0),
  number_year integer check (number_year between 2000 and 9999),
  issued_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision_no integer not null default 0 check (revision_no >= 0),
  revision_of uuid references public.move_proposals(id) on delete restrict,
  revision_base_no integer,
  unique (number_seq, number_year),
  check ((number_seq is null and number_year is null and issued_at is null) or (number_seq is not null and number_year is not null and issued_at is not null)),
  constraint move_revision_draft_shape check ((revision_of is null and revision_base_no is null) or (revision_of is not null and revision_base_no >= 0 and revision_no=0 and number_seq is null and number_year is null and issued_at is null and status in ('rascunho','aguardando_orcamento','em_revisao') and revision_of<>id))
);
create index move_proposals_status_idx on public.move_proposals (status, updated_at desc);
create index move_proposals_client_idx on public.move_proposals (client_id);
create index move_proposals_created_by_idx on public.move_proposals (created_by);
create unique index move_one_revision_draft_idx on public.move_proposals (revision_of) where revision_of is not null;

create table public.move_revisions (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.move_proposals(id) on delete restrict,
  revision_no integer not null check (revision_no >= 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot)='object'),
  pdf_path text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  source_draft_id uuid,
  unique (proposal_id, revision_no)
);
create index move_revisions_created_by_idx on public.move_revisions (created_by);
create unique index move_revision_source_unique on public.move_revisions (source_draft_id) where source_draft_id is not null;

create table public.move_attachments (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.move_proposals(id) on delete restrict,
  file_name text not null,
  storage_path text not null unique,
  content_type text,
  size_bytes bigint check (size_bytes >= 0),
  created_at timestamptz not null default now()
);
create index move_attachments_proposal_idx on public.move_attachments (proposal_id);

create table public.move_settings (
  id integer primary key check (id = 1),
  company_name text not null default 'Acme Elevadores',
  next_number integer not null default 80 check (next_number > 0),
  validity_days integer not null default 30 check (validity_days > 0),
  timezone text not null default 'America/Sao_Paulo',
  extra jsonb not null default '{}' check (jsonb_typeof(extra)='object')
);

create table public.move_service_catalog (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 300),
  description text not null default '' check (length(description) <= 4000),
  unit_price numeric(14,2) check (unit_price between 0 and 1000000000),
  billing_type text not null default 'avulso' check (billing_type in ('avulso','mensal','hora','eventual','incluso','cortesia')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint move_catalog_courtesy_zero check (billing_type<>'cortesia' or unit_price is null or unit_price=0)
);
create unique index move_catalog_active_name_idx on public.move_service_catalog (lower(btrim(name))) where active;

create table public.move_norm_catalog (
  id uuid primary key default gen_random_uuid(),
  reference text not null check (length(btrim(reference)) between 1 and 180),
  title text not null default '' check (length(title) <= 500),
  source_url text not null default '' check (length(source_url) <= 1500 and (source_url='' or source_url ~ '^https://[^[:space:]]+$')),
  applicability text not null default '' check (length(applicability) <= 3000),
  verified boolean not null default false,
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not verified or (source_url<>'' and verified_at is not null))
);
create index move_norm_verified_by_idx on public.move_norm_catalog (verified_by);
create unique index move_norm_reference_idx on public.move_norm_catalog (lower(btrim(reference))) where active;

create table public.move_status_events (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.move_proposals(id) on delete restrict,
  revision_no integer not null check (revision_no >= 0),
  previous_status text not null,
  new_status text not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index move_status_events_proposal_idx on public.move_status_events (proposal_id, created_at);
create index move_status_events_creator_idx on public.move_status_events (created_by);

create table vendas_privado.propostas_copias (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default clock_timestamp(),
  reason text not null check (reason in ('automatico','manual','inicial')),
  payload jsonb not null,
  counts jsonb not null,
  bytes bigint not null,
  sha256 text not null
);
alter table vendas_privado.propostas_copias enable row level security;
revoke all on vendas_privado.propostas_copias from public, anon, authenticated;

-- ---------- Permissões das tabelas ----------
do $$ declare t text; begin
  foreach t in array array['move_clients','move_proposals','move_revisions','move_attachments','move_settings','move_service_catalog','move_norm_catalog','move_status_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy gestor_le on public.%I for select to authenticated using ((select vendas_privado.autorizado()))', t);
  end loop;
  foreach t in array array['move_clients','move_service_catalog','move_norm_catalog'] loop
    execute format('grant insert, update on public.%I to authenticated', t);
    execute format('create policy gestor_cria on public.%I for insert to authenticated with check ((select vendas_privado.autorizado()))', t);
    execute format('create policy gestor_altera on public.%I for update to authenticated using ((select vendas_privado.autorizado())) with check ((select vendas_privado.autorizado()))', t);
  end loop;
end $$;
-- Proposta numerada não é alterada nem apagada direto: só rascunho.
grant insert (id,client_id,title,client_snapshot,content,status), update (client_id,title,client_snapshot,content,status), delete on public.move_proposals to authenticated;
create policy gestor_cria_rascunho on public.move_proposals for insert to authenticated with check ((select vendas_privado.autorizado()) and created_by=(select auth.uid())
  and number_seq is null and status in ('rascunho','aguardando_orcamento','em_revisao') and coalesce(content->>'approved','false')='false');
create policy gestor_altera_rascunho on public.move_proposals for update to authenticated
  using ((select vendas_privado.autorizado()) and number_seq is null and status in ('rascunho','aguardando_orcamento','em_revisao'))
  with check ((select vendas_privado.autorizado()) and number_seq is null and status in ('rascunho','aguardando_orcamento','em_revisao') and coalesce(content->>'approved','false')='false');
create policy gestor_apaga_rascunho on public.move_proposals for delete to authenticated
  using ((select vendas_privado.autorizado()) and number_seq is null and status in ('rascunho','aguardando_orcamento','em_revisao'));

-- ---------- Anexos ----------
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
  values ('move-proposal-files','move-proposal-files',false,8388608,array['application/pdf','image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','image/avif']);
create policy vendas_propostas_le on storage.objects for select to authenticated using (bucket_id='move-proposal-files' and (select vendas_privado.autorizado()));
create policy vendas_propostas_envia on storage.objects for insert to authenticated
  with check (bucket_id='move-proposal-files' and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.](pdf|jpg|png|webp|gif|heic|heif|avif)$' and (select vendas_privado.autorizado()));

-- ---------- Gatilhos ----------
create function vendas_privado.propostas_carimbo() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at := now(); return new; end $$;
create trigger move_clients_touch before update on public.move_clients for each row execute function vendas_privado.propostas_carimbo();
create trigger move_catalog_touch before update on public.move_service_catalog for each row execute function vendas_privado.propostas_carimbo();
create trigger move_proposals_touch before update on public.move_proposals for each row execute function vendas_privado.propostas_carimbo();

create function vendas_privado.propostas_norma() returns trigger language plpgsql set search_path='' as $$
begin
  new.updated_at := clock_timestamp();
  if not new.verified then new.verified_at := null; new.verified_by := null;
  elsif tg_op='INSERT' or not old.verified or row(new.reference,new.title,new.source_url,new.applicability) is distinct from row(old.reference,old.title,old.source_url,old.applicability) then
    new.verified_by := auth.uid(); new.verified_at := clock_timestamp();
  else new.verified_by := old.verified_by; new.verified_at := old.verified_at; end if;
  return new;
end $$;
create trigger move_norm_stamp before insert or update on public.move_norm_catalog for each row execute function vendas_privado.propostas_norma();

-- ---------- Regras de conclusão ----------
/* Recusa proposta incompleta ou com valores inválidos antes de numerar ou revisar. */
create function vendas_privado.propostas_conferir(v jsonb) returns void language plpgsql immutable set search_path='' as $$
declare r jsonb := v->'review'; s jsonb; p jsonb := v->'paymentPlan'; m text := v->'paymentPlan'->>'mode'; numero constant text := '^[0-9]+([.][0-9]+)?$';
begin
  if jsonb_typeof(r) is distinct from 'object' or coalesce(btrim(r->>'title'),'')='' or coalesce(btrim(r->>'objective'),'')='' or coalesce(btrim(v->>'client'),'')='' then
    raise exception 'Preencha cliente, título e objetivo antes de concluir'; end if;
  if jsonb_typeof(v->'services') is distinct from 'array' or jsonb_typeof(r->'services') is distinct from 'array' then raise exception 'Serviços inválidos'; end if;
  if jsonb_array_length(v->'services') not between 1 and 30 or jsonb_array_length(v->'services')<>jsonb_array_length(r->'services') then raise exception 'Quantidade de serviços inválida'; end if;
  if coalesce(v->>'valid','') !~ '^[0-9]{1,5}$' or (v->>'valid')::integer not between 1 and 3650 then raise exception 'Validade inválida'; end if;
  if length(v::text)>262144 then raise exception 'Proposta muito extensa'; end if;
  for s in select value from jsonb_array_elements(r->'services') loop
    if coalesce(btrim(s->>'name'),'')='' or jsonb_typeof(s->'desc') is distinct from 'string' then raise exception 'Informe o nome de cada serviço'; end if;
  end loop;
  for s in select value from jsonb_array_elements(v->'services') loop
    if coalesce(s->>'price','') !~ numero or coalesce(s->>'qty','') !~ numero or coalesce(s->>'type','') not in ('avulso','mensal','hora','eventual','incluso','cortesia') then raise exception 'Valores ou tipo de cobrança inválidos'; end if;
    if (s->>'qty')::numeric<=0 then raise exception 'Quantidade inválida'; end if;
    if s->>'type'='cortesia' and (s->>'price')::numeric<>0 then raise exception 'Cortesia deve ter valor zero'; end if;
  end loop;
  if jsonb_typeof(p)='object' then
    if m is null or m not in ('vista','parcelado','entrada_entrega','entrada_parcelado') then raise exception 'Forma de pagamento inválida'; end if;
    if m like 'entrada%' then
      if coalesce(p->>'entry','') !~ '^[0-9]+([.][0-9]{1,2})?$' then raise exception 'Percentual de entrada inválido'; end if;
      if (p->>'entry')::numeric<=0 or (p->>'entry')::numeric>=100 then raise exception 'Entrada deve ser maior que zero e menor que 100 por cento'; end if;
    end if;
    if m like '%parcelado' then
      if coalesce(p->>'installments','') !~ '^[0-9]{1,3}$' then raise exception 'Quantidade de parcelas inválida'; end if;
      if (p->>'installments')::integer not between 2 and 120 then raise exception 'Informe de 2 a 120 parcelas'; end if;
    end if;
  end if;
end $$;

create function vendas_privado.propostas_exigir() returns uuid language plpgsql stable set search_path='' as $$
begin
  if not vendas_privado.autorizado() then raise exception 'Acesso restrito' using errcode='42501'; end if;
  return auth.uid();
end $$;

/* Conclui o rascunho e dá o número. Repetir devolve a mesma proposta. */
create function public.move_finalize_proposal(p_id uuid, p_expected_updated_at timestamptz) returns public.move_proposals language plpgsql security definer set search_path='' as $$
declare u uuid := vendas_privado.propostas_exigir(); r public.move_proposals; n integer; dia date; ano integer; v jsonb;
begin
  select * into r from public.move_proposals where id=p_id for update;
  if not found then raise exception 'Proposta não encontrada'; end if;
  if r.number_seq is not null then return r; end if;
  if r.revision_of is not null then raise exception 'Este rascunho é uma revisão: conclua como revisão'; end if;
  if r.updated_at is distinct from p_expected_updated_at then raise exception 'Proposta alterada em outro acesso. Reabra antes de concluir.' using errcode='40001'; end if;
  if r.status not in ('rascunho','aguardando_orcamento','em_revisao','aprovada_internamente') then raise exception 'Situação inválida para concluir'; end if;
  perform vendas_privado.propostas_conferir(r.content);
  select next_number into n from public.move_settings where id=1 for update;
  if not found then raise exception 'Configuração de numeração ausente'; end if;
  select greatest(n,coalesce(max(number_seq),0)+1) into n from public.move_proposals;
  dia := (clock_timestamp() at time zone 'America/Sao_Paulo')::date; ano := extract(year from dia);
  v := r.content || jsonb_build_object('approved',true,'status','Concluída','number','#'||lpad(n::text,greatest(3,length(n::text)),'0')||'/'||ano,'date',dia::text);
  update public.move_settings set next_number=n+1 where id=1;
  update public.move_proposals set status='aprovada_internamente',number_seq=n,number_year=ano,issued_at=clock_timestamp(),title=v->'review'->>'title',content=v where id=p_id returning * into r;
  insert into public.move_revisions(proposal_id,revision_no,snapshot,created_by) values (p_id,0,v,u);
  return r;
end $$;

/* Abre o rascunho de revisão de uma proposta numerada. Repetir devolve o mesmo rascunho. */
create function public.move_start_revision(p_id uuid, p_expected_updated_at timestamptz) returns public.move_proposals language plpgsql security definer set search_path='' as $$
declare u uuid := vendas_privado.propostas_exigir(); r public.move_proposals; d public.move_proposals; novo uuid := gen_random_uuid(); v jsonb;
begin
  select * into r from public.move_proposals where id=p_id for update;
  if not found or r.number_seq is null or r.revision_of is not null then raise exception 'Conclua e numere a proposta antes de revisar'; end if;
  if r.updated_at is distinct from p_expected_updated_at then raise exception 'Proposta alterada em outro acesso. Reabra.' using errcode='40001'; end if;
  select * into d from public.move_proposals where revision_of=r.id;
  if found then return d; end if;
  v := (r.content - array['number','revisionNo','revisionOf','revisionBaseNo','revisionLabel','commercialStatus','updatedAt','viewingRevision','rootNumber','reviewBaseline'])
    || jsonb_build_object('id',novo,'number',null,'approved',false,'status','Rascunho','date',(clock_timestamp() at time zone 'America/Sao_Paulo')::date::text);
  insert into public.move_proposals(id,client_id,created_by,title,client_snapshot,content,status,revision_of,revision_base_no)
    values (novo,r.client_id,u,r.title,r.client_snapshot,v,case when jsonb_typeof(v->'review')='object' then 'em_revisao' else 'rascunho' end,r.id,r.revision_no) returning * into d;
  return d;
end $$;

/* Troca a proposta pela versão revisada, guarda a anterior no histórico e apaga o rascunho. */
create function public.move_finish_revision(p_id uuid, p_expected_updated_at timestamptz) returns public.move_proposals language plpgsql security definer set search_path='' as $$
declare u uuid := vendas_privado.propostas_exigir(); r public.move_proposals; d public.move_proposals; n integer; v jsonb;
begin
  select * into d from public.move_proposals where id=p_id for update;
  if not found then
    select p.* into r from public.move_revisions x join public.move_proposals p on p.id=x.proposal_id where x.source_draft_id=p_id;
    if found then return r; end if;
    raise exception 'Rascunho de revisão não encontrado';
  end if;
  if d.revision_of is null then raise exception 'Rascunho de revisão inválido'; end if;
  if d.updated_at is distinct from p_expected_updated_at then raise exception 'Rascunho alterado em outro acesso. Reabra.' using errcode='40001'; end if;
  select * into r from public.move_proposals where id=d.revision_of for update;
  if r.number_seq is null or r.revision_no<>d.revision_base_no then raise exception 'Versão original mudou. Reabra antes de aprovar.' using errcode='40001'; end if;
  perform vendas_privado.propostas_conferir(d.content);
  if not exists (select 1 from public.move_revisions where proposal_id=r.id and revision_no=r.revision_no) then raise exception 'Histórico original ausente. Não é seguro revisar.'; end if;
  n := r.revision_no+1;
  v := (d.content - array['revisionOf','revisionBaseNo','revisionLabel','commercialStatus','viewingRevision','rootNumber','updatedAt'])
    || jsonb_build_object('id',r.id,'number','#'||lpad(r.number_seq::text,greatest(3,length(r.number_seq::text)),'0')||'/'||r.number_year,'revisionNo',n,'approved',true,'status','Concluída','date',(clock_timestamp() at time zone 'America/Sao_Paulo')::date::text);
  insert into public.move_revisions(proposal_id,revision_no,snapshot,created_by,source_draft_id) values (r.id,n,v,u,d.id);
  insert into public.move_status_events(proposal_id,revision_no,previous_status,new_status,created_by) values (r.id,n,r.status,'aprovada_internamente',u);
  delete from public.move_proposals where id=d.id;
  update public.move_proposals set client_id=d.client_id,client_snapshot=d.client_snapshot,content=v,title=v->'review'->>'title',status='aprovada_internamente',revision_no=n where id=r.id returning * into r;
  return r;
end $$;

create function public.move_set_commercial_status(p_id uuid, p_expected_updated_at timestamptz, p_status text) returns public.move_proposals language plpgsql security definer set search_path='' as $$
declare u uuid := vendas_privado.propostas_exigir(); r public.move_proposals;
begin
  if p_status is null or p_status not in ('aprovada_internamente','enviada','aceita','recusada','arquivada') then raise exception 'Situação comercial inválida'; end if;
  select * into r from public.move_proposals where id=p_id for update;
  if not found or r.number_seq is null then raise exception 'Somente propostas numeradas'; end if;
  if r.updated_at is distinct from p_expected_updated_at then raise exception 'Proposta alterada em outro acesso. Reabra.' using errcode='40001'; end if;
  if r.status=p_status then return r; end if;
  insert into public.move_status_events(proposal_id,revision_no,previous_status,new_status,created_by) values (r.id,r.revision_no,r.status,p_status,u);
  update public.move_proposals set status=p_status where id=r.id returning * into r;
  return r;
end $$;

/* Apaga vários rascunhos de uma vez, ou nenhum se algum mudou. Vale a permissão de quem chama. */
create function public.move_delete_drafts(p_items jsonb) returns integer language plpgsql set search_path='' as $$
declare n integer; apagados integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 200 then raise exception 'Selecione de 1 a 200 rascunhos'; end if;
  n := jsonb_array_length(p_items);
  delete from public.move_proposals p using jsonb_to_recordset(p_items) as x(id uuid, updated_at timestamptz) where p.id=x.id and p.updated_at=x.updated_at and p.number_seq is null;
  get diagnostics apagados = row_count;
  if apagados<>n then raise exception 'Um ou mais rascunhos mudaram ou não podem ser excluídos. Nada foi excluído. Atualize a lista.' using errcode='40001'; end if;
  return n;
end $$;

-- ---------- Cópias de segurança (as sete mais recentes) ----------
create function vendas_privado.propostas_copiar(p_motivo text) returns uuid language plpgsql security definer set search_path='' as $$
declare t text; linhas jsonb; tabelas jsonb := '{}'; contagem jsonb; v jsonb; novo uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(740023);
  if p_motivo='manual' and exists (select 1 from vendas_privado.propostas_copias where created_at>clock_timestamp()-interval '2 minutes') then raise exception 'Já existe uma cópia recente. Aguarde dois minutos ou baixe a cópia existente.'; end if;
  foreach t in array array['move_clients','move_proposals','move_revisions','move_attachments','move_settings','move_service_catalog','move_norm_catalog','move_status_events'] loop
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
create function public.move_backup_create() returns uuid language plpgsql security definer set search_path='' as $$
begin perform vendas_privado.propostas_exigir(); return vendas_privado.propostas_copiar('manual'); end $$;
create function public.move_backup_list() returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform vendas_privado.propostas_exigir();
  return (select coalesce(jsonb_agg(to_jsonb(c) - 'payload' order by c.created_at desc),'[]') from vendas_privado.propostas_copias c);
end $$;
create function public.move_backup_export(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare c vendas_privado.propostas_copias;
begin
  perform vendas_privado.propostas_exigir();
  select * into c from vendas_privado.propostas_copias where id=p_id;
  if not found then raise exception 'Cópia inexistente'; end if;
  if c.sha256<>encode(sha256(convert_to(c.payload::text,'UTF8')),'hex') then raise exception 'Falha na verificação de integridade'; end if;
  return jsonb_build_object('sha256_postgres_jsonb',c.sha256,'backup',c.payload);
end $$;

-- ---------- Permissões das funções ----------
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='vendas_privado' and p.proname like 'propostas\_%') or (n.nspname='public' and p.proname like 'move\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.move_finalize_proposal(uuid,timestamptz), public.move_start_revision(uuid,timestamptz), public.move_finish_revision(uuid,timestamptz),
  public.move_set_commercial_status(uuid,timestamptz,text), public.move_delete_drafts(jsonb), public.move_backup_create(), public.move_backup_list(), public.move_backup_export(uuid) to authenticated;

select cron.schedule('vendas-propostas-copia','0 6 * * *','select vendas_privado.propostas_copiar(''automatico'')'); -- 3h em Brasília
insert into public.move_settings (id) values (1);
