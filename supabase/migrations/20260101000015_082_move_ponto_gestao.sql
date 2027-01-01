set check_function_bodies=off;
-- Executar depois de 081, em uma transação. O diário e as batidas permanecem imutáveis.
create table ponto_interno.fichas(perfil uuid primary key references public.profiles(id), ficha jsonb not null);
alter table ponto_interno.fichas enable row level security;
revoke all on ponto_interno.fichas from public,anon,authenticated,service_role;

create or replace function public.ponto_interno_dados() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d jsonb:=ponto_interno.dados();
begin
 if d is null then return null; end if;
 if (d->>'gestor')::boolean then
  d:=d||jsonb_build_object('fichas',(select jsonb_object_agg(perfil,ficha) from ponto_interno.fichas));
 end if;
 return d;
end $$;

create function public.ponto_gestao(acao text,payload jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p uuid; i uuid; f jsonb;
begin
 if not coalesce(ponto_interno.ativo(),false) then raise exception 'Acesso negado'; end if;
 perform pg_advisory_xact_lock(hashtextextended('ponto-interno:diario',0));
 if acao='pausa' and jsonb_typeof(payload->'ativo')='boolean' then
  insert into ponto_interno.diario(tipo,autor,perfil,dados) values('pausa',u,u,jsonb_build_object('motivo',case when (payload->>'ativo')::boolean then 'Automático' else 'Manual' end)) returning id into i;
  return i;
 end if;
 if not exists(select from public.profiles where id=u and active and role='admin') then raise exception 'Acesso restrito à gestão'; end if;
 p:=(payload->>'perfil')::uuid;
 if acao='ajustar' and payload->>'acao' in ('incluir','substituir','desconsiderar','intervalo') then
  i:=ponto_interno.salvar('pedido',payload);
  return ponto_interno.salvar('decisao',jsonb_build_object('referencia',i,'status','aprovado','parecer',payload->>'justificativa'));
 elsif acao='ficha' then
  f:=payload->'ficha';
  if jsonb_typeof(f) is distinct from 'object' or length(f::text)>6000 or coalesce(f->>'nome','') !~ '[^ ]+ +[^ ]+' then raise exception 'Informe o nome completo'; end if;
  i:=ponto_interno.salvar('perfil',payload-'ficha');
  insert into ponto_interno.fichas values(p,f) on conflict(perfil) do update set ficha=excluded.ficha;
  return i;
 end if;
 raise exception 'Operação inválida';
end $$;

-- Não aceitar carimbo fornecido pelo cliente, inclusive pela RPC anterior.
create function ponto_interno.carimbar() returns trigger language plpgsql security definer set search_path='' as $$
declare foto text:=new.dados->>'foto'; nome text; cpf text;
begin
 select f.ficha->>'nome',v.cpf into nome,cpf from ponto_interno.vinculos v join ponto_interno.fichas f using(perfil) where v.perfil=new.autor and v.ativo;
 if nome is null or cpf is null then raise exception 'Peça à gestão que complete sua ficha com nome e CPF.'; end if;
 if foto is null or length(foto) not between 500 and 650000 or left(foto,4)<>'/9j/' or right(encode(decode(foto,'base64'),'hex'),4)<>'ffd9' then raise exception 'Envie uma selfie JPEG.'; end if;
 new.dados:=jsonb_build_object('foto',foto,'nome',nome,'cpf',cpf);
 return new;
end $$;
create trigger assinatura before insert on ponto_interno.diario for each row when(new.tipo='ciencia') execute function ponto_interno.carimbar();

create or replace view ponto_interno.fechamentos as
 select f.id,f.perfil,f.criado,f.dados||jsonb_build_object('id',f.id,'perfil',f.perfil,'criado',f.criado,'autor',f.autor,
 'assinado',coalesce(c.dados ? 'foto',false),'ciencia',c.criado,'reaberto',r.criado,'motivo',r.dados->>'motivo') dados,r.criado as reaberto
 from ponto_interno.diario f left join ponto_interno.diario c on c.referencia=f.id and c.tipo='ciencia'
 left join ponto_interno.diario r on r.referencia=f.id and r.tipo='reabrir' where f.tipo='fechar';

create function public.ponto_assinatura(fechamento uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select c.dados||jsonb_build_object('data',c.criado) from ponto_interno.diario c
 where tipo='ciencia' and referencia=fechamento and c.dados ? 'foto' and ponto_interno.ativo()
 and (autor=auth.uid() or exists(select from public.profiles where id=auth.uid() and active and role='admin'))
$$;
revoke all on function public.ponto_gestao(text,jsonb),public.ponto_assinatura(uuid),ponto_interno.carimbar() from public,anon,authenticated;
grant execute on function public.ponto_gestao(text,jsonb),public.ponto_assinatura(uuid) to authenticated;
