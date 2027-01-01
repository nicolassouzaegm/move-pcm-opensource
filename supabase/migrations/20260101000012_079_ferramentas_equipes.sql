set check_function_bodies=off;
-- 079: ferramenta para pessoa ou equipe, "recebi" de cada um e aviso de perda ou troca. Precisa da 042 e da 049.
-- APLICADA NA PRODUÇÃO em 31/12/2026, com as equipes 1, 2 e 3 cadastradas.
-- Só acrescenta tabelas e colunas. As funções mantêm o nome e os argumentos antigos, para a tela anterior seguir valendo.
create table public.tool_teams (
 id bigint generated always as identity primary key,
 name text not null unique check(name=trim(name) and length(name) between 1 and 60),
 active boolean not null default true
);
create table public.tool_team_members (
 team_id bigint not null references public.tool_teams(id),
 profile_id uuid not null references public.profiles(id),
 primary key(team_id,profile_id)
);
alter table public.tools add column manufacturer text not null default '' check(length(manufacturer)<=80),
 add column model text not null default '' check(length(model)<=80),
 add column team_id bigint references public.tool_teams(id),
 add constraint tools_one_holder check(holder_id is null or team_id is null);
alter table public.tool_movements add column from_team bigint references public.tool_teams(id), add column to_team bigint references public.tool_teams(id);
create table public.tool_receipts (
 movement_id bigint not null references public.tool_movements(id),
 profile_id uuid not null references public.profiles(id),
 received_at timestamptz not null default now(),
 primary key(movement_id,profile_id)
);
create table public.tool_reports (
 id bigint generated always as identity primary key,
 tool_id uuid not null references public.tools(id),
 profile_id uuid not null references public.profiles(id),
 kind text not null check(kind in ('perda','troca')),
 note text not null default '' check(length(note)<=500),
 created_at timestamptz not null default now(),
 resolved_at timestamptz,
 resolved_by uuid references public.profiles(id)
);
create unique index tool_reports_open on public.tool_reports(tool_id,kind) where resolved_at is null;

create function pcm_private.my_tool_team(p_team bigint) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.tool_team_members m join public.profiles p on p.id=m.profile_id where m.team_id=p_team and m.profile_id=(select auth.uid()) and p.active)$$;

alter table public.tool_teams enable row level security;
alter table public.tool_team_members enable row level security;
alter table public.tool_receipts enable row level security;
alter table public.tool_reports enable row level security;
revoke all on public.tool_teams,public.tool_team_members,public.tool_receipts,public.tool_reports from public,anon,authenticated;
grant select on public.tool_teams,public.tool_team_members,public.tool_receipts,public.tool_reports to authenticated;
grant select,insert,update,delete on public.tool_teams,public.tool_team_members,public.tool_receipts,public.tool_reports to service_role;
create policy tool_teams_read on public.tool_teams for select to authenticated using ((select pcm_private.is_admin()) or pcm_private.my_tool_team(id));
create policy tool_team_members_read on public.tool_team_members for select to authenticated using ((select pcm_private.is_admin()) or pcm_private.my_tool_team(team_id));
create policy tool_receipts_read on public.tool_receipts for select to authenticated using ((select pcm_private.is_admin()) or profile_id=(select auth.uid()));
create policy tool_reports_read on public.tool_reports for select to authenticated using ((select pcm_private.is_admin()) or profile_id=(select auth.uid()));
drop policy tools_read on public.tools;
create policy tools_read on public.tools for select to authenticated using (
 (select pcm_private.is_admin())
 or (holder_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active))
 or pcm_private.my_tool_team(team_id));
drop policy tool_movements_read on public.tool_movements;
create policy tool_movements_read on public.tool_movements for select to authenticated using (
 (select pcm_private.is_admin())
 or ((to_id=(select auth.uid()) or from_id=(select auth.uid())) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active))
 or pcm_private.my_tool_team(to_team));
drop policy pcm_tool_photo_read on storage.objects;
create policy pcm_tool_photo_read on storage.objects for select to authenticated using (
 bucket_id='pcm-tools' and ((select pcm_private.is_admin()) or exists(select 1 from public.tools t where t.photo_path=objects.name
  and (pcm_private.my_tool_team(t.team_id) or (t.holder_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active))))));

create function public.pcm_tool_register(p_id uuid,p_manufacturer text,p_model text,p_serial text,p_active boolean default true)
returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid; f text:=trim(coalesce(p_manufacturer,'')); m text:=trim(coalesce(p_model,'')); s text:=trim(coalesce(p_serial,'')); c text; n integer;
begin
 if not coalesce(pcm_private.is_admin(),false) then raise exception 'Acesso restrito à gestão' using errcode='42501'; end if;
 if f='' or m='' then raise exception 'Informe o fabricante e o modelo'; end if;
 if p_id is null then
  lock table public.tools in share row exclusive mode;
  select count(*) into n from public.tools;
  loop n:=n+1; c:='FER-'||lpad(n::text,3,'0'); exit when not exists(select 1 from public.tools where code=c); end loop;
  insert into public.tools(code,name,manufacturer,model,serial_number,active) values(c,left(f||' '||m,120),f,m,s,p_active) returning id into v;
 else
  if not p_active and exists(select 1 from public.tools where id=p_id and (holder_id is not null or team_id is not null)) then raise exception 'Registre a devolução antes de desativar'; end if;
  update public.tools set name=left(f||' '||m,120),manufacturer=f,model=m,serial_number=s,active=p_active where id=p_id returning id into v;
  if v is null then raise exception 'Ferramenta não encontrada'; end if;
 end if;
 return v;
end $$;

drop function public.pcm_move_tool(uuid,text,uuid,uuid,text,text);
create function public.pcm_move_tool(p_tool uuid,p_kind text,p_expected_holder uuid,p_to uuid,p_condition text,p_note text default '',p_to_team bigint default null,p_expected_team bigint default null)
returns bigint language plpgsql security definer set search_path='' as $$
declare t public.tools; v bigint; com boolean; destino boolean:=p_to is not null or p_to_team is not null;
begin
 if not coalesce(pcm_private.is_admin(),false) then raise exception 'Acesso restrito à gestão' using errcode='42501'; end if;
 select * into t from public.tools where id=p_tool and active for update;
 if t.id is null then raise exception 'Ferramenta indisponível'; end if;
 if t.holder_id is distinct from p_expected_holder or t.team_id is distinct from p_expected_team then raise exception 'O responsável mudou. Atualize e confira de novo'; end if;
 com:=t.holder_id is not null or t.team_id is not null;
 if (p_to is not null and p_to_team is not null)
    or (p_kind='entrega' and (com or not destino or t.lost))
    or (p_kind='transferencia' and (not com or not destino or p_to=t.holder_id or p_to_team=t.team_id or t.lost))
    or (p_kind='devolucao' and (not com or destino or t.lost))
    or (p_kind='perda' and (destino or t.lost or coalesce(trim(p_note),'')=''))
    or (p_kind='recuperacao' and (destino or not t.lost)) then
  raise exception 'Movimentação incompatível com a situação da ferramenta';
 end if;
 if p_to is not null and not exists(select 1 from public.profiles where id=p_to and active) then raise exception 'Pessoa indisponível'; end if;
 if p_to_team is not null and not exists(select 1 from public.tool_teams e join public.tool_team_members m on m.team_id=e.id where e.id=p_to_team and e.active) then raise exception 'Equipe indisponível ou sem integrantes'; end if;
 insert into public.tool_movements(tool_id,kind,from_id,to_id,from_team,to_team,condition,note,created_by)
 values(p_tool,p_kind,t.holder_id,p_to,t.team_id,p_to_team,p_condition,coalesce(trim(p_note),''),(select auth.uid())) returning id into v;
 -- A perda mantém quem estava com ela, para a apuração.
 update public.tools set holder_id=case when p_kind='perda' then t.holder_id else p_to end,team_id=case when p_kind='perda' then t.team_id else p_to_team end,
  condition=p_condition,lost=case p_kind when 'perda' then true when 'recuperacao' then false else t.lost end where id=p_tool;
 -- Quem saiu com a ferramenta já respondeu o que havia pendente sobre ela.
 update public.tool_reports set resolved_at=now(),resolved_by=(select auth.uid()) where tool_id=p_tool and resolved_at is null;
 return v;
end $$;

-- "Recebi": cada destinatário confirma o seu. A movimentação fecha quando todos confirmaram.
create or replace function public.pcm_accept_tool(p_movement bigint) returns void language plpgsql security definer set search_path='' as $$
declare m public.tool_movements; eu uuid:=(select auth.uid());
begin
 select * into m from public.tool_movements x where x.id=p_movement and x.id=(select max(y.id) from public.tool_movements y where y.tool_id=x.tool_id) for update;
 if m.id is null or not exists(select 1 from public.profiles where id=eu and active) or not coalesce(m.to_id=eu or pcm_private.my_tool_team(m.to_team),false)
    or exists(select 1 from public.tool_receipts where movement_id=m.id and profile_id=eu) then
  raise exception 'Não há recebimento pendente para você nesta ferramenta';
 end if;
 insert into public.tool_receipts(movement_id,profile_id) values(m.id,eu);
 if m.accepted_at is null and (m.to_id is not null or not exists(select 1 from public.tool_team_members e where e.team_id=m.to_team
      and not exists(select 1 from public.tool_receipts r where r.movement_id=m.id and r.profile_id=e.profile_id))) then
  update public.tool_movements set accepted_at=now() where id=m.id;
 end if;
end $$;

create function public.pcm_report_tool(p_tool uuid,p_kind text,p_note text default '') returns void language plpgsql security definer set search_path='' as $$
declare t public.tools; eu uuid:=(select auth.uid());
begin
 select * into t from public.tools where id=p_tool and active and not lost;
 if t.id is null or not exists(select 1 from public.profiles where id=eu and active) or not coalesce(t.holder_id=eu or pcm_private.my_tool_team(t.team_id),false) then
  raise exception 'Esta ferramenta não está com você';
 end if;
 if exists(select 1 from public.tool_reports where tool_id=p_tool and kind=p_kind and resolved_at is null) then raise exception 'A gestão já foi avisada'; end if;
 insert into public.tool_reports(tool_id,profile_id,kind,note) values(p_tool,eu,p_kind,trim(coalesce(p_note,'')));
end $$;

create function public.pcm_resolve_tool_report(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(pcm_private.is_admin(),false) then raise exception 'Acesso restrito à gestão' using errcode='42501'; end if;
 update public.tool_reports set resolved_at=now(),resolved_by=(select auth.uid()) where id=p_id and resolved_at is null;
 if not found then raise exception 'Aviso já resolvido'; end if;
end $$;

create function public.pcm_save_tool_team(p_id bigint,p_name text,p_members uuid[],p_active boolean default true) returns bigint language plpgsql security definer set search_path='' as $$
declare v bigint:=p_id;
begin
 if not coalesce(pcm_private.is_admin(),false) then raise exception 'Acesso restrito à gestão' using errcode='42501'; end if;
 if coalesce(cardinality(p_members),0)=0 then raise exception 'Escolha quem faz parte da equipe'; end if;
 if exists(select 1 from unnest(p_members) x where not exists(select 1 from public.profiles where id=x and active)) then raise exception 'Pessoa indisponível'; end if;
 if exists(select 1 from public.tool_teams where lower(name)=lower(trim(p_name)) and id is distinct from p_id) then raise exception 'Já existe uma equipe com este nome'; end if;
 if not p_active and exists(select 1 from public.tools where team_id=p_id) then raise exception 'Registre a devolução das ferramentas antes de desativar'; end if;
 if v is null then insert into public.tool_teams(name,active) values(trim(p_name),p_active) returning id into v;
 else
  update public.tool_teams set name=trim(p_name),active=p_active where id=v;
  if not found then raise exception 'Equipe não encontrada'; end if;
  delete from public.tool_team_members where team_id=v;
 end if;
 insert into public.tool_team_members(team_id,profile_id) select distinct v,x from unnest(p_members) x;
 return v;
end $$;

revoke all on function pcm_private.my_tool_team(bigint),public.pcm_tool_register(uuid,text,text,text,boolean),public.pcm_move_tool(uuid,text,uuid,uuid,text,text,bigint,bigint),
 public.pcm_report_tool(uuid,text,text),public.pcm_resolve_tool_report(bigint),public.pcm_save_tool_team(bigint,text,uuid[],boolean) from public,anon;
grant execute on function pcm_private.my_tool_team(bigint),public.pcm_tool_register(uuid,text,text,text,boolean),public.pcm_move_tool(uuid,text,uuid,uuid,text,text,bigint,bigint),
 public.pcm_report_tool(uuid,text,text),public.pcm_resolve_tool_report(bigint),public.pcm_save_tool_team(bigint,text,uuid[],boolean) to authenticated;
