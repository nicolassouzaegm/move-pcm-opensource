set check_function_bodies=off;
-- 076: gestão de EPI (entrega direta, catálogo, devolução, estoque e unidades).
-- Aplicada na produção em 30/12/2026 (cópia prévia em backup_20261230b). Precisa da 043 e da 064. Retorno: 076-epi-gestao-retorno.sql.
-- Só acrescenta: nenhuma linha é apagada e nenhuma assinatura, data ou movimentação é inventada para o passado.
-- Ensaiada em tests/epi-banco.test.mjs sobre pedidos no formato antigo.

-- ── Catálogo ──────────────────────────────────────────────────────────────
create table public.pcm_epi_catalog (
 id bigint generated always as identity primary key,
 name text not null check(name=trim(name) and length(name) between 1 and 100),
 category text not null check(length(trim(category)) between 1 and 40),
 disposable boolean not null default false,
 returnable boolean not null default true,
 individual_control boolean not null default false,
 inspection_required boolean not null default false,
 ca_required boolean not null default true,
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 updated_by uuid references public.profiles(id),
 check(not (disposable and returnable)),
 check(not individual_control or returnable)
);
create unique index pcm_epi_catalog_name on public.pcm_epi_catalog(lower(name));
-- Os seis primeiros são a lista fixa anterior, com o mesmo nome. O enquadramento (CA, inspeção) é editável na tela.
insert into public.pcm_epi_catalog(name,category,disposable,returnable,individual_control,inspection_required,ca_required) values
 ('Óculos','Olhos e face',false,true,false,false,true),
 ('Capacete','Cabeça',false,true,false,false,true),
 ('Luva','Membros superiores',false,true,false,false,true),
 ('Protetor auricular','Auditiva',false,true,false,false,true),
 ('Bota','Membros inferiores',false,true,false,false,true),
 ('Cinto paraquedista','Proteção contra quedas',false,true,true,true,true),
 ('Capacete de segurança','Cabeça',false,true,false,false,true),
 ('Balaclava','Cabeça',false,true,false,false,false),
 ('Óculos de proteção','Olhos e face',false,true,false,false,true),
 ('Óculos ampla visão','Olhos e face',false,true,false,false,true),
 ('Protetor facial','Olhos e face',false,true,false,false,true),
 ('Máscara de solda','Olhos e face',false,true,false,false,true),
 ('Protetor auricular tipo plug','Auditiva',false,false,false,false,true),
 ('Protetor auricular tipo concha','Auditiva',false,true,false,false,true),
 ('Respirador PFF1','Respiratória',true,false,false,false,true),
 ('Respirador PFF2','Respiratória',true,false,false,false,true),
 ('Respirador PFF3','Respiratória',true,false,false,false,true),
 ('Respirador semifacial','Respiratória',false,true,false,true,true),
 ('Respirador facial inteiro','Respiratória',false,true,false,true,true),
 ('Luva de proteção','Membros superiores',false,true,false,false,true),
 ('Luva de vaqueta','Membros superiores',false,true,false,false,true),
 ('Luva de raspa','Membros superiores',false,true,false,false,true),
 ('Luva nitrílica','Membros superiores',true,false,false,false,true),
 ('Luva anticorte','Membros superiores',false,true,false,false,true),
 ('Luva isolante elétrica','Membros superiores',false,true,true,true,true),
 ('Luva de cobertura','Membros superiores',false,true,false,false,false),
 ('Manguito','Membros superiores',false,true,false,false,true),
 ('Mangote de raspa','Membros superiores',false,true,false,false,true),
 ('Bota de segurança','Membros inferiores',false,true,false,false,true),
 ('Botina de segurança','Membros inferiores',false,true,false,false,true),
 ('Bota de PVC','Membros inferiores',false,true,false,false,true),
 ('Perneira','Membros inferiores',false,true,false,false,true),
 ('Avental de raspa','Tronco e corpo',false,true,false,false,true),
 ('Vestimenta contra arco elétrico','Tronco e corpo',false,true,false,true,true),
 ('Vestimenta contra chuva','Tronco e corpo',false,true,false,false,false),
 ('Macacão de proteção','Tronco e corpo',false,true,false,false,false),
 ('Talabarte duplo','Proteção contra quedas',false,true,true,true,true),
 ('Talabarte de posicionamento','Proteção contra quedas',false,true,true,true,true),
 ('Trava-quedas retrátil','Proteção contra quedas',false,true,true,true,true),
 ('Trava-quedas deslizante','Proteção contra quedas',false,true,true,true,true)
on conflict do nothing;

-- ── Unidades individuais e saldos ─────────────────────────────────────────
create table public.pcm_epi_units (
 id bigint generated always as identity primary key,
 catalog_id bigint not null references public.pcm_epi_catalog(id),
 code text not null check(code=upper(trim(code)) and length(code) between 1 and 40),
 manufacturer text not null default '',
 model text not null default '',
 size text not null default '',
 ca text not null default '',
 state text not null default 'available' check(state in ('available','reserved','with_employee','return_pending','cleaning','inspection','maintenance','segregated','discarded')),
 holder_id uuid references public.profiles(id),
 request_id bigint references public.epi_requests(id),
 created_at timestamptz not null default now(),
 created_by uuid not null references public.profiles(id),
 check((state in ('reserved','with_employee','return_pending'))=(holder_id is not null))
);
create unique index pcm_epi_units_code on public.pcm_epi_units(code);
-- Só o que está na empresa. Reservado, com colaborador e devolução pendente saem das próprias entregas (nada é contado duas vezes).
create table public.pcm_epi_balances (
 catalog_id bigint not null references public.pcm_epi_catalog(id),
 state text not null check(state in ('available','cleaning','inspection','maintenance','segregated','discarded')),
 quantity integer not null check(quantity>=0),
 primary key(catalog_id,state)
);

-- ── Entregas: a mesma tabela dos pedidos, uma linha por pendência assinável ─
alter table public.epi_requests drop constraint epi_requests_item_check;
alter table public.epi_requests drop constraint epi_requests_status_check;
alter table public.epi_requests drop constraint epi_state_valid;
alter table public.epi_requests
 add column origin text not null default 'request' check(origin in ('request','direct')),
 add column catalog_id bigint references public.pcm_epi_catalog(id),
 add column quantity integer not null default 1 check(quantity between 1 and 1000),
 add column returned_qty integer not null default 0,
 add column returnable boolean not null default true,
 add column description text,
 add column manufacturer text,
 add column model text,
 add column size text,
 add column unit_id bigint references public.pcm_epi_units(id),
 add column unit_code text,
 add column reason text check(reason in ('Admissão','Primeira entrega','Substituição por desgaste','Substituição por dano','Perda','Vencimento','Necessidade operacional','Uso temporário','Outros')),
 add column note text,
 add column delivery_date date,
 add column stock_tracked boolean not null default false,
 add column batch_key uuid,
 add column dispute_reason text,
 add column disputed_at timestamptz,
 add column cancel_reason text,
 add column cancelled_at timestamptz,
 add column cancelled_by uuid references public.profiles(id),
 add column received_by uuid references public.profiles(id),
 add column receipt_hash text,
 add constraint epi_item_text check(length(trim(item)) between 1 and 120),
 add constraint epi_requests_status_check check(status in ('requested','waiting_stock','delivered','disputed','received','cancelled')),
 add constraint epi_returned_valid check(returned_qty between 0 and quantity and (returned_qty=0 or status='received')),
 add constraint epi_state_valid check (
  (status in ('requested','waiting_stock') and ca is null and delivered_at is null and delivered_by is null and received_at is null and signature_png is null and safety_record_id is null)
  or (status in ('delivered','disputed') and delivered_at is not null and delivered_by is not null and received_at is null and signature_png is null and safety_record_id is null and (status='delivered' or dispute_reason is not null))
  or (status='received' and delivered_at is not null and delivered_by is not null and received_at is not null and received_at>=delivered_at and signature_png is not null and safety_record_id is not null)
  or (status='cancelled' and cancel_reason is not null and cancelled_at is not null and cancelled_by is not null and received_at is null and signature_png is null and safety_record_id is null)
 );
update public.epi_requests r set catalog_id=c.id from public.pcm_epi_catalog c where lower(c.name)=lower(r.item);
-- "Um pedido aberto por item" vale só para o pedido do colaborador.
drop index public.epi_one_open_per_item;
create unique index epi_one_open_per_item on public.epi_requests(profile_id,item) where origin='request' and status in ('requested','waiting_stock','delivered','disputed');
-- A mesma unidade não fica com duas pessoas.
create unique index epi_unit_single_holder on public.epi_requests(unit_id) where unit_id is not null and (status in ('delivered','disputed') or (status='received' and returned_qty<quantity));
create index epi_requests_profile on public.epi_requests(profile_id,status);

-- ── Devoluções, histórico e idempotência ──────────────────────────────────
create table public.pcm_epi_returns (
 id bigint generated always as identity primary key,
 request_id bigint not null references public.epi_requests(id),
 profile_id uuid not null references public.profiles(id),
 quantity integer not null check(quantity>0),
 condition text not null check(condition in ('bom','desgaste','danificado','higienizacao','inspecao','perda')),
 by_manager boolean not null default false,
 check(condition<>'perda' or by_manager),
 reason text not null check(length(trim(reason)) between 3 and 200),
 note text not null default '',
 photo_path text,
 status text not null default 'pending' check(status in ('pending','confirmed','refused','disputed')),
 requested_at timestamptz not null default now(),
 resolved_at timestamptz,
 resolved_by uuid references public.profiles(id),
 found_condition text check(found_condition in ('bom','desgaste','danificado','higienizacao','inspecao','perda')),
 received_quantity integer check(received_quantity between 1 and quantity),
 destination text check(destination in ('available','cleaning','inspection','maintenance','segregated','discarded')),
 manager_note text not null default '',
 justification text,
 seen_at timestamptz,
 check((status='pending')=(resolved_at is null)),
 check(status<>'confirmed' or (found_condition is not null and received_quantity is not null and destination is not null and resolved_by is not null)),
 check(status not in ('refused','disputed') or (justification is not null and resolved_by is not null))
);
create unique index pcm_epi_one_pending_return on public.pcm_epi_returns(request_id) where status='pending';
create table public.pcm_epi_movements (
 id bigint generated always as identity primary key,
 kind text not null,
 catalog_id bigint references public.pcm_epi_catalog(id),
 unit_id bigint references public.pcm_epi_units(id),
 request_id bigint references public.epi_requests(id),
 return_id bigint references public.pcm_epi_returns(id),
 employee_id uuid references public.profiles(id),
 from_state text,
 to_state text,
 quantity integer not null default 0 check(quantity>=0),
 note text not null default '',
 actor uuid not null references public.profiles(id),
 at timestamptz not null default now()
);
create index pcm_epi_movements_item on public.pcm_epi_movements(catalog_id,kind);
create index pcm_epi_movements_unit on public.pcm_epi_movements(unit_id);
create table public.pcm_epi_operations (
 key uuid primary key,
 actor uuid not null,
 kind text not null,
 result jsonb,
 at timestamptz not null default now()
);

-- ── Proteção dos registros ────────────────────────────────────────────────
create function pcm_private.epi_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'A entrega de EPI não pode ser apagada'; end if;
 if old.status='cancelled' then raise exception 'A entrega cancelada não pode ser alterada'; end if;
 if old.status='received' and ((to_jsonb(new)-'returned_qty')<>(to_jsonb(old)-'returned_qty') or new.returned_qty<old.returned_qty) then
  raise exception 'O recibo assinado não pode ser alterado';
 end if;
 return new;
end $$;
create trigger epi_guard before update or delete on public.epi_requests for each row execute function pcm_private.epi_guard();
create function pcm_private.epi_history_guard() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'O histórico de EPI não pode ser alterado nem apagado'; end $$;
create trigger pcm_epi_movements_guard before update or delete on public.pcm_epi_movements for each row execute function pcm_private.epi_history_guard();

-- ── Leitura por RLS; gravação só pelas funções ────────────────────────────
alter table public.pcm_epi_catalog enable row level security;
alter table public.pcm_epi_units enable row level security;
alter table public.pcm_epi_balances enable row level security;
alter table public.pcm_epi_returns enable row level security;
alter table public.pcm_epi_movements enable row level security;
alter table public.pcm_epi_operations enable row level security;
revoke all on public.pcm_epi_catalog,public.pcm_epi_units,public.pcm_epi_balances,public.pcm_epi_returns,public.pcm_epi_movements,public.pcm_epi_operations from public,anon,authenticated,service_role;
grant select on public.pcm_epi_catalog,public.pcm_epi_units,public.pcm_epi_balances,public.pcm_epi_returns,public.pcm_epi_movements to authenticated,service_role;
create policy pcm_epi_catalog_read on public.pcm_epi_catalog for select to authenticated using (
 exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active));
create policy pcm_epi_units_read on public.pcm_epi_units for select to authenticated using (
 (select pcm_private.is_admin()) or (holder_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active)));
create policy pcm_epi_balances_read on public.pcm_epi_balances for select to authenticated using ((select pcm_private.is_admin()));
create policy pcm_epi_returns_read on public.pcm_epi_returns for select to authenticated using (
 (select pcm_private.is_admin()) or (profile_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active)));
create policy pcm_epi_movements_read on public.pcm_epi_movements for select to authenticated using (
 (select pcm_private.is_admin()) or (employee_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active)));

-- Fotos da devolução: bucket privado, cada pessoa só grava e lê a própria pasta; a gestão lê todas. Sem apagar.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('pcm-epi','pcm-epi',false,5242880,array['image/jpeg']) on conflict (id) do nothing;
create policy pcm_epi_upload on storage.objects for insert to authenticated with check (
 bucket_id='pcm-epi' and name ~ ('^'||(select auth.uid())::text||'/[0-9a-f-]{36}[.]jpg$')
 and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active));
create policy pcm_epi_photo_read on storage.objects for select to authenticated using (
 bucket_id='pcm-epi' and ((select pcm_private.is_admin()) or (storage.foldername(name))[1]=(select auth.uid())::text));

-- ── Funções internas ──────────────────────────────────────────────────────
create function pcm_private.epi_admin() returns uuid language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(pcm_private.is_admin(),false) then raise exception 'Acesso restrito à gestão' using errcode='42501'; end if;
 return auth.uid();
end $$;
create function pcm_private.epi_member() returns uuid language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and active and role in ('admin','technician')) then raise exception 'Acesso restrito à equipe ativa' using errcode='42501'; end if;
 return auth.uid();
end $$;
-- null: operação nova. Caso contrário, devolve o resultado já gravado e nada é refeito.
create function pcm_private.epi_once(p_key uuid,p_kind text) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.pcm_epi_operations%rowtype;
begin
 if p_key is null then raise exception 'Operação sem identificação'; end if;
 insert into public.pcm_epi_operations(key,actor,kind) values(p_key,auth.uid(),p_kind) on conflict(key) do nothing;
 if found then return null; end if;
 select * into o from public.pcm_epi_operations where key=p_key;
 if o.actor<>auth.uid() or o.kind<>p_kind then raise exception 'Identificação de operação já usada'; end if;
 return coalesce(o.result,'{}'::jsonb);
end $$;
create function pcm_private.epi_done(p_key uuid,p_result jsonb) returns jsonb language sql security definer set search_path='' as $$
 update public.pcm_epi_operations set result=p_result where key=p_key returning result
$$;
create function pcm_private.epi_balance(p_catalog bigint,p_state text,p_delta integer) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_delta<0 then
  update public.pcm_epi_balances set quantity=quantity+p_delta where catalog_id=p_catalog and state=p_state and quantity>=-p_delta;
  if not found then raise exception 'Saldo insuficiente no estoque'; end if;
 else
  insert into public.pcm_epi_balances(catalog_id,state,quantity) values(p_catalog,p_state,p_delta)
  on conflict(catalog_id,state) do update set quantity=public.pcm_epi_balances.quantity+excluded.quantity;
 end if;
end $$;
create function pcm_private.epi_log(p_kind text,p_catalog bigint,p_unit bigint,p_request bigint,p_return bigint,p_employee uuid,p_from text,p_to text,p_qty integer,p_note text)
returns void language sql security definer set search_path='' as $$
 insert into public.pcm_epi_movements(kind,catalog_id,unit_id,request_id,return_id,employee_id,from_state,to_state,quantity,note,actor)
 values(p_kind,p_catalog,p_unit,p_request,p_return,p_employee,p_from,p_to,coalesce(p_qty,0),coalesce(p_note,''),auth.uid())
$$;
-- Hash dos campos que a pessoa assinou.
create function pcm_private.epi_hash(r public.epi_requests) returns text language sql stable set search_path='' as $$
 select encode(sha256(convert_to(jsonb_build_array(r.id,r.profile_id,r.item,r.catalog_id,r.quantity,r.ca,r.unit_code,r.manufacturer,r.model,r.size,r.description,
  r.delivery_date,r.delivered_at at time zone 'UTC',r.delivered_by,r.received_at at time zone 'UTC',r.received_by,r.signature_png)::text,'UTF8')),'hex')
$$;

-- Uma entrega: baixa do estoque, reserva a unidade e deixa a linha aguardando a assinatura. p_request nulo cria a linha.
create function pcm_private.epi_hand_over(p_request bigint,p_profile uuid,p_date date,p_item jsonb,p_batch uuid) returns bigint language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); c public.pcm_epi_catalog%rowtype; u public.pcm_epi_units%rowtype; v bigint:=p_request;
 q integer; have integer; tracked boolean; cod text:=upper(trim(coalesce(p_item->>'unit_code',''))); nca text:=trim(coalesce(p_item->>'ca',''));
 descr text:=trim(coalesce(p_item->>'description','')); maker text:=trim(coalesce(p_item->>'manufacturer','')); modelo text:=trim(coalesce(p_item->>'model',''));
 tam text:=trim(coalesce(p_item->>'size','')); obs text:=trim(coalesce(p_item->>'note','')); why text:=nullif(trim(coalesce(p_item->>'reason','')),'');
begin
 select * into c from public.pcm_epi_catalog where id=(p_item->>'catalog_id')::bigint for update;
 if not found then raise exception 'EPI não encontrado no catálogo'; end if;
 if not c.active and p_request is null then raise exception '% está inativo no catálogo',c.name; end if;
 q:=coalesce((p_item->>'quantity')::integer,1);
 if q not between 1 and 1000 then raise exception 'Quantidade inválida'; end if;
 if length(descr)>200 or length(maker)>100 or length(modelo)>100 or length(tam)>40 or length(obs)>300 then raise exception 'Texto longo demais'; end if;
 if c.individual_control then
  if q<>1 then raise exception '% tem controle individual: entregue uma unidade por linha',c.name; end if;
  if cod='' then raise exception 'Informe a identificação individual de %',c.name; end if;
  select * into u from public.pcm_epi_units where pcm_epi_units.code=cod for update;
  if found then
   if u.catalog_id<>c.id then raise exception 'A identificação % pertence a outro equipamento',cod; end if;
   if u.state<>'available' then raise exception 'A unidade % não está disponível',cod; end if;
   if nca='' then nca:=u.ca; end if;
   if maker='' then maker:=u.manufacturer; end if;
   if modelo='' then modelo:=u.model; end if;
   if tam='' then tam:=u.size; end if;
  end if;
 else cod:='';
 end if;
 if nca='' and c.ca_required then raise exception 'Informe o número do CA de %',c.name; end if;
 if nca<>'' and (nca !~ '^[0-9]{1,10}$' or nca ~ '^0+$') then raise exception 'Informe o número do CA do EPI'; end if;
 tracked:=exists(select 1 from public.pcm_epi_movements where catalog_id=c.id and kind in ('entrada','ajuste'));
 if c.individual_control and u.id is null then
  if tracked then raise exception 'A unidade % não está cadastrada: registre a entrada no estoque',cod; end if;
  insert into public.pcm_epi_units(catalog_id,code,manufacturer,model,size,ca,created_by) values(c.id,cod,maker,modelo,tam,nca,a) returning * into u;
  perform pcm_private.epi_log('entrada_na_entrega',c.id,u.id,null,null,null,null,'available',1,'');
 elsif not c.individual_control then
  select coalesce(sum(quantity),0) into have from public.pcm_epi_balances where catalog_id=c.id and state='available';
  if have<q then
   -- Item que nunca teve entrada registrada: a própria entrega registra a entrada do que falta.
   if tracked then raise exception 'Sem saldo disponível de % (há %)',c.name,have; end if;
   perform pcm_private.epi_balance(c.id,'available',q-have);
   perform pcm_private.epi_log('entrada_na_entrega',c.id,null,null,null,null,null,'available',q-have,'');
  end if;
  perform pcm_private.epi_balance(c.id,'available',-q);
 end if;
 if v is null then
  insert into public.epi_requests(profile_id,item,origin,status,catalog_id,quantity,returnable,ca,description,manufacturer,model,size,unit_id,unit_code,reason,note,delivery_date,stock_tracked,batch_key,delivered_by,delivered_at)
  values(p_profile,c.name,'direct','delivered',c.id,q,c.returnable,nullif(nca,''),nullif(descr,''),nullif(maker,''),nullif(modelo,''),nullif(tam,''),u.id,nullif(cod,''),why,nullif(obs,''),p_date,true,p_batch,a,now()) returning id into v;
 else
  update public.epi_requests set status='delivered',catalog_id=c.id,quantity=q,returnable=c.returnable,ca=nullif(nca,''),description=nullif(descr,''),manufacturer=nullif(maker,''),model=nullif(modelo,''),size=nullif(tam,''),
   unit_id=u.id,unit_code=nullif(cod,''),reason=why,note=nullif(obs,''),delivery_date=p_date,stock_tracked=true,batch_key=p_batch,delivered_by=a,delivered_at=now() where id=v;
 end if;
 if u.id is not null then update public.pcm_epi_units set state='reserved',holder_id=p_profile,request_id=v where id=u.id; end if;
 perform pcm_private.epi_log('entrega',c.id,u.id,v,null,p_profile,'available','reserved',q,obs);
 return v;
end $$;

create function pcm_private.epi_deliver_direct(p_key uuid,p_profile uuid,p_date date,p_items jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_admin(); done jsonb; it jsonb; r public.epi_requests%rowtype; c public.pcm_epi_catalog%rowtype; target bigint; ids bigint[]:='{}';
begin
 done:=pcm_private.epi_once(p_key,'entrega'); if done is not null then return done; end if;
 if not exists(select 1 from public.profiles where id=p_profile and active and role in ('admin','technician')) then raise exception 'Colaborador indisponível'; end if;
 if p_date is null or p_date>(now() at time zone 'America/Sao_Paulo')::date or p_date<date '2000-01-01' then raise exception 'Confira a data da entrega'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 30 then raise exception 'Inclua de 1 a 30 EPIs'; end if;
 for it in select value from jsonb_array_elements(p_items) loop
  if nullif(trim(it->>'reason'),'') is null then raise exception 'Informe o motivo da entrega'; end if;
  select * into c from public.pcm_epi_catalog where id=(it->>'catalog_id')::bigint;
  target:=null;
  if it->>'request_id' is not null then
   select * into r from public.epi_requests where id=(it->>'request_id')::bigint for update;
   if not found or r.profile_id<>p_profile or r.status not in ('requested','waiting_stock') or r.catalog_id is distinct from c.id then raise exception 'A solicitação mudou. Atualize a tela'; end if;
   target:=r.id;
  else
   -- Pedido aberto do mesmo item e quantidade é atendido, em vez de criar outra pendência.
   select id into target from public.epi_requests where profile_id=p_profile and catalog_id=c.id and origin='request' and status in ('requested','waiting_stock')
    and coalesce((it->>'quantity')::integer,1)=quantity order by requested_at limit 1 for update;
  end if;
  ids:=ids||pcm_private.epi_hand_over(target,p_profile,p_date,it,p_key);
 end loop;
 return pcm_private.epi_done(p_key,jsonb_build_object('ids',to_jsonb(ids)));
end $$;

-- Mantidas com a mesma assinatura da 064.
create or replace function pcm_private.epi_request(p_items text[]) returns integer language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_member(); n integer;
begin
 if coalesce(cardinality(p_items),0) not between 1 and 30 or exists(select 1 from unnest(p_items) x where x is null or not exists(select 1 from public.pcm_epi_catalog c where c.name=x and c.active)) then raise exception 'Selecione EPIs da lista'; end if;
 insert into public.epi_requests(profile_id,item,catalog_id,returnable) select a,c.name,c.id,c.returnable from public.pcm_epi_catalog c where c.name=any(p_items)
 on conflict(profile_id,item) where origin='request' and status in ('requested','waiting_stock','delivered','disputed') do nothing;
 get diagnostics n=row_count;
 if n=0 then raise exception 'Os EPIs selecionados já têm solicitações em andamento'; end if;
 return n;
end $$;
create or replace function pcm_private.epi_deliver(p_id bigint,p_ca text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_admin(); r public.epi_requests%rowtype;
begin
 select * into r from public.epi_requests where id=p_id and status in ('requested','waiting_stock') for update;
 if not found or not exists(select 1 from public.profiles p where p.id=r.profile_id and p.active) then raise exception 'Solicitação não está disponível para entrega'; end if;
 if exists(select 1 from public.pcm_epi_catalog where id=r.catalog_id and individual_control) then raise exception 'Este EPI tem controle individual: use Nova entrega e informe a identificação'; end if;
 perform pcm_private.epi_hand_over(r.id,r.profile_id,(now() at time zone 'America/Sao_Paulo')::date,jsonb_build_object('catalog_id',r.catalog_id,'quantity',r.quantity,'ca',p_ca),null);
end $$;

-- Só a própria pessoa assina; a gestão não assina por ninguém.
create or replace function pcm_private.epi_receive(p_id bigint,p_signature text) returns bigint language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_member(); r public.epi_requests%rowtype; rec bigint; png bytea; ts timestamptz:=now(); dest text;
begin
 select * into r from public.epi_requests where id=p_id and profile_id=a and status='delivered' for update;
 if not found then raise exception 'Nenhuma entrega aguardando sua assinatura'; end if;
 if p_signature is null or length(p_signature) not between 100 and 500000 or p_signature !~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' then raise exception 'Assinatura PNG obrigatória'; end if;
 begin png:=decode(substring(p_signature from 23),'base64'); exception when others then raise exception 'Assinatura PNG inválida'; end;
 if length(png)<60 or substring(png from 1 for 8)<>decode('89504e470d0a1a0a','hex') then raise exception 'Assinatura PNG inválida'; end if;
 insert into public.safety_records (profile_id,kind,title,issued_on,reference,note,created_by,acknowledged_at)
 values(a,'epi',r.item,coalesce(r.delivery_date,(r.delivered_at at time zone 'America/Sao_Paulo')::date),coalesce(r.ca,''),'Recebimento assinado — entrega EPI #'||r.id,r.delivered_by,ts) returning id into rec;
 r.status:='received';r.received_at:=ts;r.received_by:=a;r.signature_png:=p_signature;r.safety_record_id:=rec;
 update public.epi_requests set status='received',received_at=ts,received_by=a,signature_png=p_signature,safety_record_id=rec,receipt_hash=pcm_private.epi_hash(r) where id=r.id;
 dest:=case when r.returnable then 'with_employee' else 'consumed' end;
 if r.unit_id is not null then update public.pcm_epi_units set state='with_employee' where id=r.unit_id; end if;
 perform pcm_private.epi_log('recebimento',r.catalog_id,r.unit_id,r.id,null,a,'reserved',dest,r.quantity,'');
 return rec;
end $$;
create function pcm_private.epi_verify(p_id bigint) returns boolean language plpgsql stable security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_member(); r public.epi_requests%rowtype;
begin
 select * into r from public.epi_requests where id=p_id and (profile_id=a or coalesce(pcm_private.is_admin(),false));
 if not found then raise exception 'Recibo indisponível'; end if;
 return r.receipt_hash=pcm_private.epi_hash(r);
end $$;

create function pcm_private.epi_dispute(p_id bigint,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_member(); r public.epi_requests%rowtype; t text:=trim(coalesce(p_reason,''));
begin
 select * into r from public.epi_requests where id=p_id and profile_id=a and status='delivered' for update;
 if not found then raise exception 'Nenhuma entrega aguardando sua confirmação'; end if;
 if length(t) not between 3 and 300 then raise exception 'Explique a divergência (de 3 a 300 letras)'; end if;
 update public.epi_requests set status='disputed',dispute_reason=t,disputed_at=now() where id=r.id;
 perform pcm_private.epi_log('divergencia_recebimento',r.catalog_id,r.unit_id,r.id,null,a,null,null,r.quantity,t);
end $$;
create function pcm_private.epi_resend(p_id bigint,p_note text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_admin(); r public.epi_requests%rowtype;
begin
 select * into r from public.epi_requests where id=p_id and status='disputed' for update;
 if not found then raise exception 'Esta entrega não tem divergência em aberto'; end if;
 update public.epi_requests set status='delivered' where id=r.id;
 perform pcm_private.epi_log('reenvio',r.catalog_id,r.unit_id,r.id,null,r.profile_id,null,null,r.quantity,left(trim(coalesce(p_note,'')),300));
end $$;
create function pcm_private.epi_cancel(p_id bigint,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_admin(); r public.epi_requests%rowtype; t text:=trim(coalesce(p_reason,''));
begin
 select * into r from public.epi_requests where id=p_id and status in ('delivered','disputed') for update;
 if not found then raise exception 'Só uma entrega não assinada pode ser cancelada'; end if;
 if length(t) not between 3 and 300 then raise exception 'Informe o motivo do cancelamento'; end if;
 update public.epi_requests set status='cancelled',cancel_reason=t,cancelled_at=now(),cancelled_by=a where id=r.id;
 if r.unit_id is not null then update public.pcm_epi_units set state='available',holder_id=null,request_id=null where id=r.unit_id;
 elsif r.stock_tracked then perform pcm_private.epi_balance(r.catalog_id,'available',r.quantity);
 end if;
 perform pcm_private.epi_log('cancelamento',r.catalog_id,r.unit_id,r.id,null,r.profile_id,'reserved',case when r.stock_tracked then 'available' end,r.quantity,t);
end $$;

-- ── Devolução ─────────────────────────────────────────────────────────────
create function pcm_private.epi_return(p_key uuid,p_request bigint,p_qty integer,p_condition text,p_reason text,p_note text,p_photo text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_member(); done jsonb; r public.epi_requests%rowtype; v bigint;
begin
 done:=pcm_private.epi_once(p_key,'devolucao'); if done is not null then return done; end if;
 select * into r from public.epi_requests where id=p_request and profile_id=a and status='received' for update;
 if not found then raise exception 'Equipamento não encontrado entre os seus EPIs'; end if;
 if not r.returnable then raise exception 'Este item não é retornável'; end if;
 if exists(select 1 from public.pcm_epi_returns where request_id=r.id and status='pending') then raise exception 'Já existe uma devolução aguardando confirmação'; end if;
 if p_qty is null or p_qty<1 or p_qty>r.quantity-r.returned_qty then raise exception 'Quantidade maior do que a que está com você'; end if;
 if p_condition is null or p_condition not in ('bom','desgaste','danificado','higienizacao','inspecao') then raise exception 'Informe a condição do equipamento'; end if;
 if length(trim(coalesce(p_reason,''))) not between 3 and 200 then raise exception 'Informe o motivo da devolução'; end if;
 if length(coalesce(p_note,''))>300 then raise exception 'Observação longa demais'; end if;
 if p_photo is not null and (p_photo not like a::text||'/%' or not exists(select 1 from storage.objects where bucket_id='pcm-epi' and name=p_photo)) then raise exception 'A foto não foi recebida'; end if;
 insert into public.pcm_epi_returns(request_id,profile_id,quantity,condition,reason,note,photo_path) values(r.id,a,p_qty,p_condition,trim(p_reason),trim(coalesce(p_note,'')),p_photo) returning id into v;
 if r.unit_id is not null then update public.pcm_epi_units set state='return_pending' where id=r.unit_id; end if;
 perform pcm_private.epi_log('devolucao_solicitada',r.catalog_id,r.unit_id,r.id,v,a,'with_employee','return_pending',p_qty,trim(p_reason));
 return pcm_private.epi_done(p_key,jsonb_build_object('id',v));
end $$;
-- Regras de destino comuns à confirmação e à devolução registrada pela gestão. Chamar com a entrega travada. Devolve a unidade movimentada.
create function pcm_private.epi_take_back(p_request bigint,p_qty integer,p_condition text,p_destination text,p_unit_code text) returns bigint language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); r public.epi_requests%rowtype; c public.pcm_epi_catalog%rowtype; unit bigint; cod text:=upper(trim(coalesce(p_unit_code,'')));
begin
 select * into r from public.epi_requests where id=p_request for update;
 select * into c from public.pcm_epi_catalog where id=r.catalog_id for update;
 if p_destination is null or p_destination not in ('available','cleaning','inspection','maintenance','segregated','discarded') then raise exception 'Informe o destino'; end if;
 if p_condition='perda' and p_destination<>'discarded' then raise exception 'A perda só pode ser registrada como descarte'; end if;
 if p_destination='available' and (p_condition in ('danificado','higienizacao','inspecao') or coalesce(c.inspection_required,false)) then
  raise exception 'Este equipamento precisa de inspeção, higienização ou reparo antes de ficar disponível';
 end if;
 update public.epi_requests set returned_qty=returned_qty+p_qty where id=r.id;
 unit:=r.unit_id;
 if unit is not null then
  update public.pcm_epi_units set state=p_destination,holder_id=null,request_id=null where id=unit;
 elsif coalesce(c.individual_control,false) then
  -- Recibo anterior ao controle individual: a peça ganha identificação agora e não vira saldo por quantidade.
  if p_qty<>1 or length(cod) not between 1 and 40 then raise exception 'Informe a identificação individual do equipamento devolvido'; end if;
  if exists(select 1 from public.pcm_epi_units where code=cod) then raise exception 'A identificação % já está cadastrada',cod; end if;
  insert into public.pcm_epi_units(catalog_id,code,manufacturer,model,size,ca,state,created_by)
  values(c.id,cod,coalesce(r.manufacturer,''),coalesce(r.model,''),coalesce(r.size,''),coalesce(r.ca,''),p_destination,a) returning id into unit;
 elsif r.catalog_id is not null then
  perform pcm_private.epi_balance(r.catalog_id,p_destination,p_qty);
 end if;
 return unit;
end $$;
create function pcm_private.epi_return_confirm(p_key uuid,p_id bigint,p_qty integer,p_condition text,p_destination text,p_note text,p_unit_code text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_admin(); done jsonb; d public.pcm_epi_returns%rowtype; r public.epi_requests%rowtype; unit bigint;
begin
 done:=pcm_private.epi_once(p_key,'confirmacao'); if done is not null then return done; end if;
 select * into d from public.pcm_epi_returns where id=p_id and status='pending' for update;
 if not found then raise exception 'Esta devolução não está mais pendente'; end if;
 select * into r from public.epi_requests where id=d.request_id for update;
 if p_qty is null or p_qty<1 or p_qty>d.quantity then raise exception 'Quantidade recebida inválida'; end if;
 if p_condition is null or p_condition not in ('bom','desgaste','danificado','higienizacao','inspecao') then raise exception 'Informe a condição constatada'; end if;
 if length(coalesce(p_note,''))>300 then raise exception 'Observação longa demais'; end if;
 unit:=pcm_private.epi_take_back(r.id,p_qty,p_condition,p_destination,p_unit_code);
 update public.pcm_epi_returns set status='confirmed',resolved_at=now(),resolved_by=a,found_condition=p_condition,received_quantity=p_qty,destination=p_destination,manager_note=trim(coalesce(p_note,'')) where id=d.id;
 perform pcm_private.epi_log('devolucao_confirmada',r.catalog_id,unit,r.id,d.id,r.profile_id,'return_pending',p_destination,p_qty,trim(coalesce(p_note,'')));
 return pcm_private.epi_done(p_key,jsonb_build_object('id',d.id));
end $$;
-- Sem pedido do colaborador (desligamento, entrega em mãos ou perda). Fica marcada como feita pela gestão; nada é assinado em nome de ninguém.
create function pcm_private.epi_return_by_manager(p_key uuid,p_request bigint,p_qty integer,p_condition text,p_destination text,p_justification text,p_unit_code text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_admin(); done jsonb; r public.epi_requests%rowtype; unit bigint; v bigint; t text:=trim(coalesce(p_justification,''));
begin
 done:=pcm_private.epi_once(p_key,'devolucao_gestao'); if done is not null then return done; end if;
 select * into r from public.epi_requests where id=p_request and status='received' for update;
 if not found or not r.returnable then raise exception 'Este equipamento não está sob responsabilidade de um colaborador'; end if;
 if exists(select 1 from public.pcm_epi_returns where request_id=r.id and status='pending') then raise exception 'Há uma devolução pendente: confirme ou recuse antes'; end if;
 if p_qty is null or p_qty<1 or p_qty>r.quantity-r.returned_qty then raise exception 'Quantidade maior do que a que está com o colaborador'; end if;
 if p_condition is null or p_condition not in ('bom','desgaste','danificado','higienizacao','inspecao','perda') then raise exception 'Informe a condição constatada'; end if;
 if length(t) not between 3 and 200 then raise exception 'Informe a justificativa (de 3 a 200 letras)'; end if;
 unit:=pcm_private.epi_take_back(r.id,p_qty,p_condition,p_destination,p_unit_code);
 insert into public.pcm_epi_returns(request_id,profile_id,quantity,condition,reason,by_manager,status,resolved_at,resolved_by,found_condition,received_quantity,destination)
 values(r.id,r.profile_id,p_qty,p_condition,t,true,'confirmed',now(),a,p_condition,p_qty,p_destination) returning id into v;
 perform pcm_private.epi_log(case p_condition when 'perda' then 'perda' else 'devolucao_pela_gestao' end,r.catalog_id,unit,r.id,v,r.profile_id,'with_employee',p_destination,p_qty,t);
 return pcm_private.epi_done(p_key,jsonb_build_object('id',v));
end $$;
-- Recusa ou divergência: o equipamento continua sob responsabilidade do colaborador.
create function pcm_private.epi_return_reject(p_id bigint,p_kind text,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_admin(); d public.pcm_epi_returns%rowtype; r public.epi_requests%rowtype; t text:=trim(coalesce(p_reason,''));
begin
 if p_kind is null or p_kind not in ('refused','disputed') then raise exception 'Ação inválida'; end if;
 if length(t) not between 3 and 300 then raise exception 'Informe a justificativa'; end if;
 select * into d from public.pcm_epi_returns where id=p_id and status='pending' for update;
 if not found then raise exception 'Esta devolução não está mais pendente'; end if;
 select * into r from public.epi_requests where id=d.request_id for update;
 update public.pcm_epi_returns set status=p_kind,resolved_at=now(),resolved_by=a,justification=t where id=d.id;
 if r.unit_id is not null then update public.pcm_epi_units set state='with_employee' where id=r.unit_id; end if;
 perform pcm_private.epi_log(case p_kind when 'refused' then 'devolucao_recusada' else 'devolucao_divergente' end,r.catalog_id,r.unit_id,r.id,d.id,r.profile_id,'return_pending','with_employee',d.quantity,t);
end $$;
create function pcm_private.epi_return_ack(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_member();
begin
 update public.pcm_epi_returns set seen_at=now() where id=p_id and profile_id=a and status in ('refused','disputed') and seen_at is null;
end $$;

-- ── Estoque e catálogo ────────────────────────────────────────────────────
create function pcm_private.epi_entry(p_key uuid,p_catalog bigint,p_qty integer,p_codes text[],p_manufacturer text,p_model text,p_size text,p_ca text,p_note text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_admin(); done jsonb; c public.pcm_epi_catalog%rowtype; x text; v bigint; nca text:=trim(coalesce(p_ca,''));
begin
 done:=pcm_private.epi_once(p_key,'entrada'); if done is not null then return done; end if;
 select * into c from public.pcm_epi_catalog where id=p_catalog and active for update;
 if not found then raise exception 'EPI inativo ou inexistente'; end if;
 if nca<>'' and (nca !~ '^[0-9]{1,10}$' or nca ~ '^0+$') then raise exception 'Informe o número do CA do EPI'; end if;
 if length(coalesce(p_note,''))>300 then raise exception 'Observação longa demais'; end if;
 if c.individual_control then
  if coalesce(cardinality(p_codes),0) not between 1 and 100 then raise exception 'Informe as identificações das unidades'; end if;
  foreach x in array p_codes loop
   x:=upper(trim(coalesce(x,'')));
   if length(x) not between 1 and 40 then raise exception 'Identificação inválida'; end if;
   if exists(select 1 from public.pcm_epi_units where code=x) then raise exception 'A identificação % já está cadastrada',x; end if;
   insert into public.pcm_epi_units(catalog_id,code,manufacturer,model,size,ca,created_by) values(c.id,x,left(trim(coalesce(p_manufacturer,'')),100),left(trim(coalesce(p_model,'')),100),left(trim(coalesce(p_size,'')),40),nca,a) returning id into v;
   perform pcm_private.epi_log('entrada',c.id,v,null,null,null,null,'available',1,p_note);
  end loop;
 else
  if p_qty is null or p_qty not between 1 and 10000 then raise exception 'Quantidade inválida'; end if;
  perform pcm_private.epi_balance(c.id,'available',p_qty);
  perform pcm_private.epi_log('entrada',c.id,null,null,null,null,null,'available',p_qty,p_note);
 end if;
 return pcm_private.epi_done(p_key,'{}');
end $$;
create function pcm_private.epi_adjust(p_key uuid,p_catalog bigint,p_delta integer,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_admin(); done jsonb; c public.pcm_epi_catalog%rowtype; t text:=trim(coalesce(p_reason,''));
begin
 done:=pcm_private.epi_once(p_key,'ajuste'); if done is not null then return done; end if;
 select * into c from public.pcm_epi_catalog where id=p_catalog for update;
 if not found or c.individual_control then raise exception 'Ajuste por quantidade não se aplica a este item'; end if;
 if p_delta is null or p_delta=0 or abs(p_delta)>10000 then raise exception 'Quantidade inválida'; end if;
 if length(t) not between 3 and 300 then raise exception 'Justifique o ajuste'; end if;
 perform pcm_private.epi_balance(c.id,'available',p_delta);
 perform pcm_private.epi_log('ajuste',c.id,null,null,null,null,case when p_delta<0 then 'available' end,case when p_delta>0 then 'available' end,abs(p_delta),t);
 return pcm_private.epi_done(p_key,'{}');
end $$;
create function pcm_private.epi_move(p_key uuid,p_catalog bigint,p_unit bigint,p_from text,p_to text,p_qty integer,p_note text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_admin(); done jsonb; c public.pcm_epi_catalog%rowtype; u public.pcm_epi_units%rowtype; t text:=trim(coalesce(p_note,'')); q integer:=p_qty;
begin
 done:=pcm_private.epi_once(p_key,'movimento'); if done is not null then return done; end if;
 select * into c from public.pcm_epi_catalog where id=p_catalog for update;
 if not found then raise exception 'EPI inexistente'; end if;
 if not coalesce(case p_from
   when 'available' then p_to in ('cleaning','inspection','maintenance','segregated','discarded')
   when 'cleaning' then p_to in ('available','inspection','maintenance','segregated','discarded')
   when 'inspection' then p_to in ('available','cleaning','maintenance','segregated','discarded')
   when 'maintenance' then p_to in ('available','cleaning','inspection','segregated','discarded')
   when 'segregated' then p_to in ('cleaning','inspection','maintenance','discarded')
   else false end,false) then raise exception 'Mudança de situação não permitida'; end if;
 if p_to='available' and c.inspection_required and p_from<>'inspection' then raise exception 'Este item exige inspeção antes de ficar disponível'; end if;
 if p_to in ('available','discarded') and length(t)<3 then raise exception 'Registre a justificativa da liberação ou do descarte'; end if;
 if length(t)>300 then raise exception 'Observação longa demais'; end if;
 if p_unit is not null then
  select * into u from public.pcm_epi_units where id=p_unit and catalog_id=c.id for update;
  if not found or u.state<>p_from then raise exception 'A unidade mudou de situação. Atualize a tela'; end if;
  update public.pcm_epi_units set state=p_to where id=u.id; q:=1;
 else
  if q is null or q<1 then raise exception 'Quantidade inválida'; end if;
  perform pcm_private.epi_balance(c.id,p_from,-q);
  perform pcm_private.epi_balance(c.id,p_to,q);
 end if;
 perform pcm_private.epi_log(case p_to when 'available' then 'liberacao' when 'discarded' then 'descarte' when 'cleaning' then 'higienizacao' when 'inspection' then 'inspecao' when 'maintenance' then 'manutencao' else 'segregacao' end,
  c.id,p_unit,null,null,null,p_from,p_to,q,t);
 return pcm_private.epi_done(p_key,'{}');
end $$;
create function pcm_private.epi_catalog_save(p_id bigint,p_name text,p_category text,p_disposable boolean,p_returnable boolean,p_individual boolean,p_inspection boolean,p_ca_required boolean,p_active boolean) returns bigint language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_admin(); v bigint; old public.pcm_epi_catalog%rowtype; n text:=trim(coalesce(p_name,'')); cat text:=trim(coalesce(p_category,''));
begin
 if length(n) not between 1 and 100 then raise exception 'Informe o nome do EPI'; end if;
 if length(cat) not between 1 and 40 then raise exception 'Informe a categoria'; end if;
 if p_disposable and p_returnable then raise exception 'Item descartável não é retornável'; end if;
 if p_individual and not p_returnable then raise exception 'Controle individual exige item retornável'; end if;
 if exists(select 1 from public.pcm_epi_catalog where lower(name)=lower(n) and id is distinct from p_id) then raise exception 'Já existe um EPI com este nome'; end if;
 if p_id is null then
  insert into public.pcm_epi_catalog(name,category,disposable,returnable,individual_control,inspection_required,ca_required,active,updated_by)
  values(n,cat,p_disposable,p_returnable,p_individual,p_inspection,p_ca_required,p_active,a) returning id into v;
 else
  select * into old from public.pcm_epi_catalog where id=p_id for update;
  if not found then raise exception 'EPI inexistente'; end if;
  if old.individual_control<>p_individual and (exists(select 1 from public.pcm_epi_units where catalog_id=p_id)
    or exists(select 1 from public.pcm_epi_balances where catalog_id=p_id and quantity>0)
    or exists(select 1 from public.epi_requests where catalog_id=p_id and stock_tracked and status in ('delivered','disputed','received') and returned_qty<quantity and returnable)) then
   raise exception 'Há estoque ou entregas deste item: o controle individual não pode mudar. Inative e cadastre outro';
  end if;
  update public.pcm_epi_catalog set name=n,category=cat,disposable=p_disposable,returnable=p_returnable,individual_control=p_individual,inspection_required=p_inspection,ca_required=p_ca_required,active=p_active,updated_at=now(),updated_by=a where id=p_id returning id into v;
 end if;
 return v;
end $$;

-- ── Invólucros públicos e permissões ──────────────────────────────────────
create function public.pcm_epi_deliver_direct(p_key uuid,p_profile uuid,p_date date,p_items jsonb) returns jsonb language sql security invoker set search_path='' as $$select pcm_private.epi_deliver_direct(p_key,p_profile,p_date,p_items)$$;
create function public.pcm_epi_verify(p_id bigint) returns boolean language sql security invoker set search_path='' as $$select pcm_private.epi_verify(p_id)$$;
create function public.pcm_epi_dispute(p_id bigint,p_reason text) returns void language sql security invoker set search_path='' as $$select pcm_private.epi_dispute(p_id,p_reason)$$;
create function public.pcm_epi_resend(p_id bigint,p_note text default '') returns void language sql security invoker set search_path='' as $$select pcm_private.epi_resend(p_id,p_note)$$;
create function public.pcm_epi_cancel(p_id bigint,p_reason text) returns void language sql security invoker set search_path='' as $$select pcm_private.epi_cancel(p_id,p_reason)$$;
create function public.pcm_epi_return(p_key uuid,p_request bigint,p_qty integer,p_condition text,p_reason text,p_note text default '',p_photo text default null) returns jsonb language sql security invoker set search_path='' as $$select pcm_private.epi_return(p_key,p_request,p_qty,p_condition,p_reason,p_note,p_photo)$$;
create function public.pcm_epi_return_confirm(p_key uuid,p_id bigint,p_qty integer,p_condition text,p_destination text,p_note text default '',p_unit_code text default '') returns jsonb language sql security invoker set search_path='' as $$select pcm_private.epi_return_confirm(p_key,p_id,p_qty,p_condition,p_destination,p_note,p_unit_code)$$;
create function public.pcm_epi_return_by_manager(p_key uuid,p_request bigint,p_qty integer,p_condition text,p_destination text,p_justification text,p_unit_code text default '') returns jsonb language sql security invoker set search_path='' as $$select pcm_private.epi_return_by_manager(p_key,p_request,p_qty,p_condition,p_destination,p_justification,p_unit_code)$$;
create function public.pcm_epi_return_reject(p_id bigint,p_kind text,p_reason text) returns void language sql security invoker set search_path='' as $$select pcm_private.epi_return_reject(p_id,p_kind,p_reason)$$;
create function public.pcm_epi_return_ack(p_id bigint) returns void language sql security invoker set search_path='' as $$select pcm_private.epi_return_ack(p_id)$$;
create function public.pcm_epi_entry(p_key uuid,p_catalog bigint,p_qty integer,p_codes text[],p_manufacturer text default '',p_model text default '',p_size text default '',p_ca text default '',p_note text default '') returns jsonb language sql security invoker set search_path='' as $$select pcm_private.epi_entry(p_key,p_catalog,p_qty,p_codes,p_manufacturer,p_model,p_size,p_ca,p_note)$$;
create function public.pcm_epi_adjust(p_key uuid,p_catalog bigint,p_delta integer,p_reason text) returns jsonb language sql security invoker set search_path='' as $$select pcm_private.epi_adjust(p_key,p_catalog,p_delta,p_reason)$$;
create function public.pcm_epi_move(p_key uuid,p_catalog bigint,p_unit bigint,p_from text,p_to text,p_qty integer,p_note text default '') returns jsonb language sql security invoker set search_path='' as $$select pcm_private.epi_move(p_key,p_catalog,p_unit,p_from,p_to,p_qty,p_note)$$;
create function public.pcm_epi_catalog_save(p_id bigint,p_name text,p_category text,p_disposable boolean,p_returnable boolean,p_individual boolean,p_inspection boolean,p_ca_required boolean,p_active boolean) returns bigint language sql security invoker set search_path='' as $$select pcm_private.epi_catalog_save(p_id,p_name,p_category,p_disposable,p_returnable,p_individual,p_inspection,p_ca_required,p_active)$$;

revoke all on function
 pcm_private.epi_guard(),pcm_private.epi_history_guard(),pcm_private.epi_admin(),pcm_private.epi_member(),pcm_private.epi_once(uuid,text),pcm_private.epi_done(uuid,jsonb),
 pcm_private.epi_balance(bigint,text,integer),pcm_private.epi_log(text,bigint,bigint,bigint,bigint,uuid,text,text,integer,text),pcm_private.epi_hash(public.epi_requests),
 pcm_private.epi_hand_over(bigint,uuid,date,jsonb,uuid),pcm_private.epi_take_back(bigint,integer,text,text,text)
 from public,anon,authenticated;
revoke all on function
 pcm_private.epi_deliver_direct(uuid,uuid,date,jsonb),pcm_private.epi_verify(bigint),pcm_private.epi_dispute(bigint,text),pcm_private.epi_resend(bigint,text),pcm_private.epi_cancel(bigint,text),
 pcm_private.epi_return(uuid,bigint,integer,text,text,text,text),pcm_private.epi_return_confirm(uuid,bigint,integer,text,text,text,text),pcm_private.epi_return_by_manager(uuid,bigint,integer,text,text,text,text),pcm_private.epi_return_reject(bigint,text,text),pcm_private.epi_return_ack(bigint),
 pcm_private.epi_entry(uuid,bigint,integer,text[],text,text,text,text,text),pcm_private.epi_adjust(uuid,bigint,integer,text),pcm_private.epi_move(uuid,bigint,bigint,text,text,integer,text),
 pcm_private.epi_catalog_save(bigint,text,text,boolean,boolean,boolean,boolean,boolean,boolean),
 public.pcm_epi_deliver_direct(uuid,uuid,date,jsonb),public.pcm_epi_verify(bigint),public.pcm_epi_dispute(bigint,text),public.pcm_epi_resend(bigint,text),public.pcm_epi_cancel(bigint,text),
 public.pcm_epi_return(uuid,bigint,integer,text,text,text,text),public.pcm_epi_return_confirm(uuid,bigint,integer,text,text,text,text),public.pcm_epi_return_by_manager(uuid,bigint,integer,text,text,text,text),public.pcm_epi_return_reject(bigint,text,text),public.pcm_epi_return_ack(bigint),
 public.pcm_epi_entry(uuid,bigint,integer,text[],text,text,text,text,text),public.pcm_epi_adjust(uuid,bigint,integer,text),public.pcm_epi_move(uuid,bigint,bigint,text,text,integer,text),
 public.pcm_epi_catalog_save(bigint,text,text,boolean,boolean,boolean,boolean,boolean,boolean)
 from public,anon;
grant execute on function
 pcm_private.epi_deliver_direct(uuid,uuid,date,jsonb),pcm_private.epi_verify(bigint),pcm_private.epi_dispute(bigint,text),pcm_private.epi_resend(bigint,text),pcm_private.epi_cancel(bigint,text),
 pcm_private.epi_return(uuid,bigint,integer,text,text,text,text),pcm_private.epi_return_confirm(uuid,bigint,integer,text,text,text,text),pcm_private.epi_return_by_manager(uuid,bigint,integer,text,text,text,text),pcm_private.epi_return_reject(bigint,text,text),pcm_private.epi_return_ack(bigint),
 pcm_private.epi_entry(uuid,bigint,integer,text[],text,text,text,text,text),pcm_private.epi_adjust(uuid,bigint,integer,text),pcm_private.epi_move(uuid,bigint,bigint,text,text,integer,text),
 pcm_private.epi_catalog_save(bigint,text,text,boolean,boolean,boolean,boolean,boolean,boolean),
 public.pcm_epi_deliver_direct(uuid,uuid,date,jsonb),public.pcm_epi_verify(bigint),public.pcm_epi_dispute(bigint,text),public.pcm_epi_resend(bigint,text),public.pcm_epi_cancel(bigint,text),
 public.pcm_epi_return(uuid,bigint,integer,text,text,text,text),public.pcm_epi_return_confirm(uuid,bigint,integer,text,text,text,text),public.pcm_epi_return_by_manager(uuid,bigint,integer,text,text,text,text),public.pcm_epi_return_reject(bigint,text,text),public.pcm_epi_return_ack(bigint),
 public.pcm_epi_entry(uuid,bigint,integer,text[],text,text,text,text,text),public.pcm_epi_adjust(uuid,bigint,integer,text),public.pcm_epi_move(uuid,bigint,bigint,text,text,integer,text),
 public.pcm_epi_catalog_save(bigint,text,text,boolean,boolean,boolean,boolean,boolean,boolean)
 to authenticated;
