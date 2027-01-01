set check_function_bodies=off;
create table public.pcm_charges(
 visit_id uuid primary key references public.visits,
 day date not null,
 client_id uuid not null references public.clients,
 description text not null check(length(trim(description)) between 1 and 200),
 cents bigint not null check(cents between 1 and 99999999999),
 sent_by uuid not null references public.profiles,
 sent_at timestamptz not null default now(),
 batch uuid, due date, document_type text check(document_type in ('Boleto','NF','Boleto + NF')),
 invoice text, title_id bigint references public.fin_titulos
);
create index pcm_charge_day on public.pcm_charges(day);
create index pcm_charge_batch on public.pcm_charges(batch);
alter table public.pcm_charges enable row level security;
revoke all on public.pcm_charges from public,anon,authenticated;
grant select on public.pcm_charges to authenticated;
create policy pcm_charge_read on public.pcm_charges for select to authenticated using ((select public.fin_tenho_acesso()));

create function public.pcm_price(v uuid, amount bigint, detail text, editing boolean default false)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform fin_privado.exigir();
 if editing then
  update public.pcm_charges set cents=amount,description=trim(detail) where visit_id=v and batch is null;
 else
  insert into public.pcm_charges(visit_id,day,client_id,description,cents,sent_by)
  select id,(started_at at time zone 'America/Sao_Paulo')::date,client_id,trim(detail),amount,auth.uid()
  from public.visits where id=v and status='finalized' and service_status='completed'
   and technician_id not in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002')
  on conflict do nothing;
 end if;
 if not found then raise exception 'Serviço indisponível, já enviado ou agrupado';end if;
end $$;

create function public.pcm_group_charges(items jsonb, deadline date, docs text)
returns uuid language plpgsql security definer set search_path='' as $$
declare k uuid:=gen_random_uuid(); customers int; n int; total bigint;
begin
 perform fin_privado.exigir();
 if deadline is null or docs is null or jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)=0 then raise exception 'Confira seleção e vencimento';end if;
 -- A reserva só vale se todos os preços e as descrições ainda forem os conferidos.
 with reserved as (
  update public.pcm_charges c set batch=k,due=deadline,document_type=docs
  from jsonb_to_recordset(items) i(visit_id uuid,cents bigint,description text),public.visits v
  where c.visit_id=i.visit_id and c.batch is null and c.cents=i.cents and c.description=i.description
   and v.id=c.visit_id and v.client_id=c.client_id and v.status='finalized' and v.service_status='completed'
  returning c.client_id,c.cents
 ) select count(*),count(distinct client_id),sum(cents) into n,customers,total from reserved;
 if n<>jsonb_array_length(items) or customers<>1 or total>99999999999 then raise exception 'Selecione serviços atuais de um único cliente e confira o total';end if;
 return k;
end $$;

create function public.pcm_complete_charge(k uuid, nf text)
returns bigint language plpgsql security definer set search_path='' as $$
declare c public.pcm_charges; total bigint; title bigint; ref text:='';
begin
 perform fin_privado.exigir();
 select * into c from public.pcm_charges where batch=k order by visit_id limit 1 for update;
 if not found or c.title_id is not null then raise exception 'Medição indisponível ou já cobrada';end if;
 select sum(cents) into total from public.pcm_charges where batch=k;
 if c.document_type like '%Boleto%' then
  select numero into ref from public.fin_boletos where id=k and valor_centavos=total and vencimento=c.due and estado='emitido' and coalesce(situacao,'') not in ('CANCELADO','EXPIRADO');
  if not found then raise exception 'Confira a emissão, valor e vencimento do boleto';end if;
  ref:='Boleto '||ref;
 end if;
 if c.document_type like '%NF%' then
  if nullif(trim(nf),'') is null then raise exception 'Informe o número da NF emitida';end if;
  ref:=concat_ws(' · ',nullif(ref,''),'NF '||trim(nf));
 end if;
 title:=public.fin_titulo_guardar(null,null,jsonb_build_object('tipo','receber','cliente_id',c.client_id,
  'descricao','Medição '||left(k::text,8)||' · '||ref,'valor_centavos',total,'vencimento',c.due,
  'forma',case when c.document_type like '%Boleto%' then 'boleto' else 'outra' end));
 update public.pcm_charges set title_id=title,invoice=nf where batch=k;
 return title;
end $$;
revoke execute on function public.pcm_price,public.pcm_group_charges,public.pcm_complete_charge from public,anon;
grant execute on function public.pcm_price,public.pcm_group_charges,public.pcm_complete_charge to authenticated;
