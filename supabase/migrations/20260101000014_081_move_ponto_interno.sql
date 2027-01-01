set check_function_bodies=off;
-- Move Gestão. Registro auxiliar separado do piloto e da futura operação oficial.
-- Baseado na 080 com credenciais de acesso, RPCs, bucket, cadeia e sequência independentes.
-- O identificador interno substitui o CPF ausente apenas no hash auxiliar, sem emitir AFD.
create schema ponto_rep_interno;
create schema ponto_interno;
revoke all on schema ponto_rep_interno,ponto_interno from public,anon,authenticated,service_role;
-- OFICIAL permanece vazio e sem privilégios. A API não aceita um parâmetro de ambiente.
create table ponto_rep_interno.arp (
 estabelecimento text not null default 'move', nsr bigint not null check(nsr between 1 and 999999998),
 tipo smallint not null check(tipo in (2,4,5,6,7)), instante timestamptz not null, autor uuid not null,
 autor_cpf text not null, perfil uuid, chave uuid not null, dados jsonb not null,
 primary key(estabelecimento,nsr),unique(autor,chave)
);
create index ponto_arp_perfil on ponto_rep_interno.arp(perfil,instante) where tipo=7;
create index ponto_arp_hash on ponto_rep_interno.arp(estabelecimento,nsr desc) where tipo=7;
create table ponto_interno.vinculos(
 perfil uuid primary key references public.profiles(id), ativo boolean not null, cpf text unique check(cpf ~ '^[0-9]{11}$'),
 admissao date, matricula text not null, inicio_controle date not null default ((now() at time zone 'America/Sao_Paulo')::date), pre boolean, custo integer check(custo>=0)
);
-- O cadastro e o acesso original permanecem inalterados. Sem CPF ou admissão presumidos.
insert into ponto_interno.vinculos(perfil,ativo,matricula)
 select id,true,'' from public.profiles where active and role='technician';
-- Permissão de saúde concedida fora do aplicativo a gestor autorizado. Não propagada pelo papel admin.
create table ponto_interno.saude(perfil uuid primary key references public.profiles(id));
create table ponto_interno.diario(
 id uuid primary key default gen_random_uuid(), tipo text not null, perfil uuid, autor uuid not null, criado timestamptz not null default clock_timestamp(),
 dados jsonb not null, referencia uuid references ponto_interno.diario(id), medico boolean not null default false
);
create index ponto_diario_perfil on ponto_interno.diario(perfil,tipo,criado);
create unique index ponto_unica_decisao on ponto_interno.diario(referencia,tipo) where tipo in ('decisao','ciencia','reabrir','cancelar');
create function ponto_interno.imutavel() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Registro protegido. Faça um novo tratamento com justificativa.'; end $$;
create trigger arp_protegida before update or delete or truncate on ponto_rep_interno.arp for each statement execute function ponto_interno.imutavel();
create trigger diario_protegido before update or delete or truncate on ponto_interno.diario for each statement execute function ponto_interno.imutavel();
alter table ponto_interno.diario enable row level security;
alter table ponto_interno.vinculos enable row level security;
alter table ponto_interno.saude enable row level security;
alter table ponto_rep_interno.arp enable row level security;
revoke all on all tables in schema ponto_interno,ponto_rep_interno from public,anon,authenticated,service_role;

create function ponto_interno.ativo() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p where p.id=auth.uid() and p.active and not p.must_change_password
   and (p.role='admin' or (p.role='technician' and coalesce((select v.ativo from ponto_interno.vinculos v where v.perfil=p.id),true)))) $$;
create function ponto_interno.medico() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from ponto_interno.saude s join public.profiles p on p.id=s.perfil where p.id=auth.uid() and p.active and p.role='admin' and not p.must_change_password) $$;
create function ponto_interno.config() returns jsonb language sql stable set search_path='' as $$
 select coalesce((select dados from ponto_rep_interno.arp where tipo=2 order by nsr desc limit 1),
 '{"empresa":"Acme Elevadores","cnpj":"","endereco":"","desenvolvedor":"","documento":"","inpi":"","registro":""}'::jsonb) $$;
-- Um estabelecimento da Move no ambiente interno. O mutex por estabelecimento serializa NSR e hash até o commit.
create function ponto_rep_interno.gravar(t integer, pessoa uuid, k uuid, conteudo jsonb)
returns jsonb language plpgsql set search_path='' set timezone='America/Sao_Paulo' as $$
declare
 est constant text:='move'; u uuid:=auth.uid(); n bigint; a timestamptz; g timestamptz;
 cpfautor text; anterior text; bytes text; r jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended('ponto-rep-interno:'||est,0));
 select dados into r from ponto_rep_interno.arp where autor=u and chave=k and tipo=t;
 if found then return r; end if;
 select coalesce(max(nsr),0)+1 into n from ponto_rep_interno.arp where estabelecimento=est;
 select cpf into cpfautor from ponto_interno.vinculos where perfil=u;
 a:=clock_timestamp();
 if t=7 then
  select dados->>'hash' into anterior from ponto_rep_interno.arp where estabelecimento=est and tipo=7 order by nsr desc limit 1;
  g:=clock_timestamp();
  bytes:=lpad(n::text,9,'0')||'7'||to_char(a,'YYYY-MM-DD"T"HH24:MI:00TZHTZM')||
   (case when coalesce(conteudo->>'cpf','')='' then pessoa::text else '0'||(conteudo->>'cpf') end)||to_char(g,'YYYY-MM-DD"T"HH24:MI:00TZHTZM')||'020'||coalesce(anterior,'');
  conteudo:=conteudo||jsonb_build_object('nsr',n,'perfil',pessoa,'instante',a,'gravado',g,'empresa',ponto_interno.config()-'certificado',
    'hash',encode(extensions.digest(convert_to(bytes,'UTF8'),'sha256'),'hex'),'coletor','02','online',true,'fuso','America/Sao_Paulo');
 end if;
 insert into ponto_rep_interno.arp(estabelecimento,nsr,tipo,instante,autor,autor_cpf,perfil,chave,dados) values(est,n,t,a,u,coalesce(cpfautor,''),pessoa,k,conteudo);
 return conteudo;
end $$;
create function ponto_interno.registrar(chave uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); dados jsonb;
begin
 -- Novos técnicos podem registrar na primeira visita. Nunca reativa um vínculo suspenso.
 insert into ponto_interno.vinculos(perfil,ativo,matricula)
 select id,true,'' from public.profiles where id=u and active and not must_change_password and role='technician'
 on conflict(perfil) do nothing;
 select jsonb_build_object('cpf',coalesce(v.cpf,''),'nome',p.name) into dados from ponto_interno.vinculos v join public.profiles p on p.id=v.perfil
 where p.id=u and p.active and not p.must_change_password and v.ativo for share of v;
 if dados is null or chave is null then raise exception 'Habilite seu vínculo no Gestor de ponto.' using errcode='42501'; end if;
 return ponto_rep_interno.gravar(7,u,chave,dados);
end $$;

create view ponto_interno.pedidos as
 select p.id,p.perfil,p.medico,p.criado,p.dados||jsonb_build_object('id',p.id,'perfil',p.perfil,'criado',p.criado,
 'status',coalesce(d.dados->>'status','pendente'),'responsavel',d.autor,'parecer',d.dados->>'parecer','decidido',d.criado) as dados
 from ponto_interno.diario p left join ponto_interno.diario d on d.referencia=p.id and d.tipo='decisao' where p.tipo='pedido';
create view ponto_interno.fechamentos as
 select f.id,f.perfil,f.criado,f.dados||jsonb_build_object('id',f.id,'perfil',f.perfil,'criado',f.criado,'autor',f.autor,
 'ciencia',c.criado,'reaberto',r.criado,'motivo',r.dados->>'motivo') dados,r.criado as reaberto
 from ponto_interno.diario f left join ponto_interno.diario c on c.referencia=f.id and c.tipo='ciencia'
 left join ponto_interno.diario r on r.referencia=f.id and r.tipo='reabrir' where f.tipo='fechar';
create function ponto_interno.revisao() returns text language sql stable set search_path='' as $$
 select (select count(*) from ponto_interno.diario where tipo<>'leitura')::text||'/'||
        (select coalesce(max(nsr),0) from ponto_rep_interno.arp where estabelecimento='move')::text $$;
create function ponto_interno.dados() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); gestor boolean; saude boolean:=ponto_interno.medico(); fin boolean;
begin
 if not ponto_interno.ativo() then return null; end if;
 select role='admin' into gestor from public.profiles where id=u;
 fin:=gestor and coalesce(public.fin_tenho_acesso(),false);
 return jsonb_build_object('eu',u,'gestor',gestor,'revisao',case when gestor then ponto_interno.revisao() end,'medico',saude,'agora',clock_timestamp(),'config',ponto_interno.config()-'certificado',
 'certificado',case when gestor then ponto_interno.config()->>'certificado' end,
 'pessoas',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'nome',p.name,'cargo',coalesce(p.job_title,''),'ativo',p.active and coalesce(v.ativo,p.role='technician'),'inicioControle',coalesce(v.inicio_controle,(now() at time zone 'America/Sao_Paulo')::date),
 'cpf',coalesce(v.cpf,''),'admissao',coalesce(v.admissao::text,''),'matricula',coalesce(v.matricula,''),'pre',v.pre,
 'custo',case when fin then v.custo end) order by p.name) from public.profiles p left join ponto_interno.vinculos v on v.perfil=p.id where (gestor or p.id=u) and (p.active or v.perfil is not null)),'[]'),
 'marcas',coalesce((select jsonb_agg(a.dados order by a.nsr) from ponto_rep_interno.arp a where a.tipo=7 and (gestor or a.perfil=u)),'[]'),
 'eventos',coalesce((select jsonb_agg(jsonb_build_object('nsr',nsr,'tipo',tipo,'autor',autor,'autorCpf',autor_cpf,'instante',instante,'dados',dados) order by nsr)
 from ponto_rep_interno.arp where gestor),'[]'),
 'jornadas',coalesce((select jsonb_agg(d.dados||jsonb_build_object('id',id,'criado',criado) order by criado) from ponto_interno.diario d where tipo='jornada' and (perfil is null or gestor or perfil=u)),'[]'),
 'ausencias',coalesce((select jsonb_agg((case when d.medico and not (saude or d.perfil=u) then d.dados-'obs'-'arquivo'||'{"tipo":"Afastamento","motivo":"Restrito"}'::jsonb else d.dados end)
 ||jsonb_build_object('id',d.id,'perfil',d.perfil,'criado',d.criado) order by d.criado desc) from ponto_interno.diario d where d.tipo='ausencia' and (gestor or d.perfil=u)
 and not exists(select 1 from ponto_interno.diario c where c.referencia=d.id and c.tipo='cancelar')),'[]'),
 'pedidos',coalesce((select jsonb_agg(case when medico and not (saude or perfil=u) then dados-'arquivo'-'justificativa'-'motivo'-'parecer'||'{"motivo":"Restrito","justificativa":""}'::jsonb else dados end order by criado desc) from ponto_interno.pedidos where gestor or perfil=u),'[]'),
 'feriados',coalesce((select jsonb_agg(dados) from (select distinct on (dados->>'data') dados from ponto_interno.diario where tipo='feriado' order by dados->>'data',criado desc) h where dados->>'nome'<>'') ,'[]'),
 'fechamentos',coalesce((select jsonb_agg(dados order by criado desc) from ponto_interno.fechamentos where gestor or perfil=u),'[]'),
 'trechos',coalesce((select jsonb_agg(dados) from ponto_interno.diario where tipo='trecho' and (gestor or perfil=u)),'[]'),
 'historico',coalesce((select jsonb_agg(jsonb_build_object('tipo',tipo,'autor',autor,'criado',criado,'perfil',perfil,'id',id,'referencia',referencia,
 'motivo',case when not medico or saude or perfil=u then coalesce(dados->>'motivo',dados->>'parecer') end) order by criado desc)
 from ponto_interno.diario where gestor or perfil=u),'[]'));
end $$;

create function ponto_interno.validar_jornada(j jsonb) returns void language plpgsql set search_path='' as $$
declare t jsonb; pausa jsonb; inicio int; fim int; ultimo int; a int; b int; soma int:=0; vig date:=(j->>'inicio')::date; venc date:=nullif(j->>'vencimento','')::date;
begin
 if exists(select from jsonb_each(j) f where f.key in ('horas','extra','noturno','extraFeriado','limite','tolerancia') and jsonb_typeof(f.value)<>'number') then raise exception 'Valor não numérico.'; end if;
 if not coalesce(vig is not null and isfinite(vig) and coalesce(nullif(j->>'fim','')::date,vig)>=vig and length(trim(j->>'nome'))>0
   and jsonb_array_length(j->'semana')=7 and (j->>'tolerancia')::numeric between 0 and 5 and (j->>'limite')::numeric between (j->>'tolerancia')::numeric and 10
   and (j->>'extra')::numeric>=50 and (j->>'extraFeriado')::numeric>=100 and (j->>'noturno')::numeric>=20
   and (j->>'horas')::numeric between 0.01 and 44 and jsonb_typeof(j->'pre')='boolean' and jsonb_typeof(j->'banco')='boolean',false)
   then raise exception 'Confira vigência, limites e adicionais da jornada.'; end if;
 if (j->>'banco')::boolean and not coalesce(length(trim(j->>'acordo'))>0 and j->>'modalidade' in ('individual','coletivo')
  and venc between vig and (vig+case when j->>'modalidade'='individual' then interval '6 months' else interval '1 year' end)::date,false)
  then raise exception 'Informe o acordo e um vencimento compatível.'; end if;
 for t in select value from jsonb_array_elements(j->'semana') loop
  continue when t='null';
  if not coalesce((t->>'entrada')~'^([01][0-9]|2[0-3]):[0-5][0-9]$' and (t->>'saida')~'^([01][0-9]|2[0-3]):[0-5][0-9]$' and jsonb_typeof(t->'intervalos')='array',false)
   then raise exception 'Turno inválido.'; end if;
  inicio:=extract(epoch from (t->>'entrada')::time); fim:=extract(epoch from (t->>'saida')::time);
  if fim<inicio then fim:=fim+86400; end if; ultimo:=inicio;
  for pausa in select value from jsonb_array_elements(t->'intervalos') loop
   if not coalesce(jsonb_typeof(pausa)='array' and jsonb_array_length(pausa)=2 and (pausa->>0)~'^([01][0-9]|2[0-3]):[0-5][0-9]$' and (pausa->>1)~'^([01][0-9]|2[0-3]):[0-5][0-9]$',false) then raise exception 'Pausa inválida.'; end if;
   a:=extract(epoch from (pausa->>0)::time); b:=extract(epoch from (pausa->>1)::time);
   if a<inicio then a:=a+86400; end if; if b<inicio then b:=b+86400; end if;
   if a<=ultimo or b<=a or b>=fim then raise exception 'Intervalos fora do turno ou sobrepostos.'; end if;
   soma:=soma+a-ultimo; ultimo:=b;
  end loop;
  if fim<=ultimo then raise exception 'Turno vazio.'; end if;
  soma:=soma+fim-ultimo;
 end loop;
 if soma<>(j->>'horas')::numeric*3600 then raise exception 'A escala não fecha com a carga semanal.'; end if;
end $$;

create function ponto_interno.salvar(acao text, payload jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); g boolean; saude boolean:=ponto_interno.medico(); sigiloso boolean:=false;
 p uuid:=nullif(payload->>'perfil','')::uuid; r uuid:=nullif(payload->>'referencia','')::uuid;
 d jsonb:=payload-array['id','autor','criado','responsavel','decidido','parecer','status','referencia','ciencia','reaberto'];
 i uuid:=gen_random_uuid(); tipo_pedido text:=d->>'acao'; origem ponto_interno.diario%rowtype; antigo ponto_interno.vinculos%rowtype;
 ini date; fim date; arq text:=coalesce(nullif(d->>'arquivo',''),nullif(d->>'certificado','')); op text; nome text;
begin
 if not ponto_interno.ativo() then raise exception 'Sem acesso ao ponto interno.' using errcode='42501'; end if;
 select role='admin' into g from public.profiles where id=u;
 if not g and acao not in ('pedido','ciencia','leitura') then raise exception 'Acesso restrito à gestão.' using errcode='42501'; end if;
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>2000000 then raise exception 'Dados inválidos.'; end if;
 if exists(select from jsonb_each(payload) f where jsonb_typeof(f.value) in ('object','array') and not (acao='jornada' and f.key='semana')) then raise exception 'Campo com formato inválido.'; end if;
 if acao='pedido' and exists(select from jsonb_each(d) f where f.key in ('motivo','justificativa','hora','data','acao','retorno','arquivo') and jsonb_typeof(f.value) not in ('string','null')) then raise exception 'Texto inválido.'; end if;
 if acao='pedido' and (d->>'data' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (d->>'data')::date not between date '2000-01-01' and date '2199-12-31') then raise exception 'Data inválida.'; end if;
 if acao in ('perfil','pedido','trecho','ausencia') and (p is null or not exists(select from public.profiles where id=p)) then raise exception 'Selecione o funcionário.'; end if;
 if acao not in ('decisao','ciencia','reabrir','cancelar') then r:=null; end if;
 if arq is not null and acao<>'leitura' and (arq !~ ('^'||u::text||'/[0-9a-f-]{36}[.](pdf|jpg|png)$') or not exists(select from storage.objects where bucket_id='ponto-interno' and name=arq)) then raise exception 'Anexo não localizado.'; end if;
 perform pg_advisory_xact_lock(hashtextextended('ponto-interno:diario',0));
 if acao in ('decisao','ciencia','reabrir','cancelar') then
  select * into origem from ponto_interno.diario where id=r;
  if not found then raise exception 'Registro de referência não encontrado.'; end if;
  p:=origem.perfil; sigiloso:=origem.medico;
 end if;
 if acao in ('ausencia','jornada') then
  ini:=(d->>'inicio')::date; fim:=coalesce(nullif(d->>'fim','')::date,case when acao='jornada' then date '9999-12-31' end);
 elsif acao in ('decisao','cancelar') then
  ini:=coalesce(origem.dados->>'data',origem.dados->>'inicio')::date; fim:=coalesce((origem.dados->>'fim')::date,ini);
 elsif acao='feriado' then ini:=(d->>'data')::date; fim:=ini;
 end if;
 if acao in ('ausencia','jornada','feriado','cancelar','decisao') then
  if ini is null or fim is null or fim<ini or not isfinite(ini) or not isfinite(fim) then raise exception 'Período inválido.'; end if;
  if exists(select from ponto_interno.fechamentos f where f.reaberto is null and (p is null or f.perfil=p)
   and (f.dados->>'inicio')::date<=fim and (f.dados->>'fim')::date>=ini) then raise exception 'Período fechado. Reabra com justificativa.'; end if;
 end if;
 case acao
 when 'perfil' then
  select * into antigo from ponto_interno.vinculos where perfil=p;
  if nullif(d->>'admissao','') is not null and (d->>'admissao')::date not between date '1900-01-01' and date '2199-12-31' then raise exception 'Data de admissão inválida.'; end if;
  if jsonb_typeof(d->'ativo') is distinct from 'boolean' or d->>'pre' is not null then raise exception 'Vínculo inválido.'; end if;
  insert into ponto_interno.vinculos(perfil,ativo,cpf,admissao,matricula,pre,custo)
   values(p,(d->>'ativo')::boolean,nullif(d->>'cpf',''),nullif(d->>'admissao','')::date,coalesce(d->>'matricula',''),(d->>'pre')::boolean,
   case when public.fin_tenho_acesso() then (d->>'custo')::integer else antigo.custo end)
  on conflict(perfil) do update set ativo=excluded.ativo,cpf=excluded.cpf,admissao=excluded.admissao,matricula=excluded.matricula,pre=excluded.pre,custo=excluded.custo;
  select name into nome from public.profiles where id=p;
  op:=case when not (d->>'ativo')::boolean then 'E' when antigo.perfil is null or not antigo.ativo then 'I' else 'A' end;
  perform ponto_rep_interno.gravar(5,p,i,(d-'custo')||jsonb_build_object('nome',nome,'id',p,'operacao',op));
 when 'config' then
  if length(coalesce(d->>'empresa',''))<2 or coalesce(d->>'cnpj','')!~'^(|[0-9A-Z]{12}[0-9]{2})$' then raise exception 'Identificação do estabelecimento inválida.'; end if;
  if coalesce(ponto_interno.config()->>'cnpj','')<>'' and ponto_interno.config()->>'cnpj' is distinct from d->>'cnpj' then raise exception 'Outro estabelecimento requer sequência própria.'; end if;
  perform ponto_rep_interno.gravar(2,null,i,d);
 when 'jornada' then perform ponto_interno.validar_jornada(d);
 when 'feriado' then if p is not null or jsonb_typeof(d->'nome') is distinct from 'string' then raise exception 'Feriado inválido.'; end if;
 when 'trecho' then
  if not coalesce((d->>'fim')::timestamptz>(d->>'inicio')::timestamptz,false) then raise exception 'Duração inválida.'; end if;
  if exists(select from ponto_interno.diario t where t.tipo='trecho' and t.perfil=p and (t.dados->>'inicio')::timestamptz<(d->>'fim')::timestamptz and (t.dados->>'fim')::timestamptz>(d->>'inicio')::timestamptz) then raise exception 'Deslocamento sobreposto.'; end if;
 when 'ausencia' then
  sigiloso:=coalesce((d->>'medico')::boolean,false) or coalesce(d->>'tipo','')~*'atestado|m[eé]dic|previdenci|sa[uú]de';
  if sigiloso and not saude then raise exception 'Acesso médico necessário.'; end if;
  if trim(coalesce(d->>'motivo',''))='' or trim(coalesce(d->>'tipo',''))='' or jsonb_typeof(d->'abonar') is distinct from 'boolean' then raise exception 'Preencha tipo, efeito e motivo.'; end if;
 when 'cancelar' then
  if origem.tipo<>'ausencia' or (sigiloso and not saude) or trim(coalesce(d->>'motivo',''))='' then raise exception 'Cancelamento não autorizado ou sem motivo.'; end if;
 when 'pedido' then
  if p<>u and not g then raise exception 'Solicite apenas para seu próprio vínculo.' using errcode='42501'; end if;
  if tipo_pedido is null or tipo_pedido not in ('incluir','desconsiderar','substituir','intervalo','justificar','atestado')
   or (d->>'data')::date is null or trim(coalesce(d->>'motivo',''))='' or length(d->>'motivo')>150 or trim(coalesce(d->>'justificativa',''))='' or length(d->>'justificativa')>1000
   or coalesce(d->>'hora','')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Preencha data, horário, motivo e justificativa.'; end if;
  if tipo_pedido='intervalo' and (coalesce(d->>'retorno','')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or d->>'retorno'=d->>'hora') then raise exception 'Retorno inválido.'; end if;
  if tipo_pedido in ('desconsiderar','substituir') and not exists(select from ponto_rep_interno.arp where tipo=7 and perfil=p and nsr=(d->>'nsr')::bigint and (instante at time zone 'America/Sao_Paulo')::date=(d->>'data')::date)
   then raise exception 'Marcação original inválida.'; end if;
  sigiloso:=tipo_pedido='atestado';
  if sigiloso and p<>u and not saude then raise exception 'Acesso médico necessário.'; end if;
  if sigiloso and arq is null then raise exception 'Anexe o atestado.'; end if;
 when 'decisao' then
  if origem.tipo<>'pedido' or (sigiloso and not saude) or coalesce(payload->>'status','') not in ('aprovado','rejeitado') or trim(coalesce(payload->>'parecer',''))='' then raise exception 'Decisão não autorizada ou sem parecer.'; end if;
  d:=jsonb_build_object('status',payload->>'status','parecer',payload->>'parecer');
  if payload->>'status'='aprovado' and origem.dados->>'acao' in ('atestado','justificar') then
   insert into ponto_interno.diario(tipo,perfil,autor,referencia,medico,dados) values('ausencia',p,u,r,sigiloso,
   jsonb_build_object('perfil',p,'inicio',ini,'fim',fim,'tipo',case when sigiloso then 'Atestado médico' else 'Falta justificada' end,'abonar',true,'motivo',origem.dados->>'motivo','arquivo',origem.dados->>'arquivo'));
  end if;
 when 'evento' then
  if coalesce(d->>'codigo','') not in ('02','07','08') or trim(coalesce(d->>'motivo',''))='' then raise exception 'Evento de serviço inválido.'; end if;
  perform ponto_rep_interno.gravar(6,null,i,d);
 when 'relogio' then
  if (d->>'antes')::timestamptz is null or (d->>'depois')::timestamptz is null or trim(coalesce(d->>'motivo',''))='' then raise exception 'Informe o ajuste e o motivo.'; end if;
  perform ponto_rep_interno.gravar(4,null,i,d);
 when 'reabrir','ciencia' then
  if origem.tipo<>'fechar' or (acao='ciencia' and (p<>u or exists(select from ponto_interno.diario where referencia=r and tipo='reabrir')))
    or (acao='reabrir' and trim(coalesce(d->>'motivo',''))='') then raise exception 'Fechamento inválido ou sem autorização.'; end if;
 when 'leitura' then
  if not exists(select from ponto_interno.diario x where x.tipo in ('pedido','ausencia','config') and (x.dados->>'arquivo'=arq or (x.tipo='config' and x.dados->>'certificado'=arq)) and (x.perfil=u or (g and not x.medico) or saude)) then raise exception 'Anexo restrito.'; end if;
  p:=u; d:=jsonb_build_object('documento',arq);
 else raise exception 'Operação desconhecida.';
 end case;
 insert into ponto_interno.diario(id,tipo,perfil,autor,dados,referencia,medico) values(i,acao,p,u,d,r,sigiloso);
 return i;
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('ponto-interno','ponto-interno',false,5242880,array['application/pdf','image/jpeg','image/png']);
create function ponto_interno.ler_anexo(caminho text) returns boolean language sql stable security definer set search_path='' as $$
 select ponto_interno.ativo() and exists(select from ponto_interno.diario d where d.tipo in ('ausencia','pedido','config')
 and (d.dados->>'arquivo'=caminho or (d.tipo='config' and d.dados->>'certificado'=caminho))
 and (d.perfil=auth.uid() or (pcm_private.is_admin() and (not d.medico or ponto_interno.medico()))))
 and exists(select from ponto_interno.diario l where l.tipo='leitura' and l.autor=auth.uid() and l.dados->>'documento'=caminho and l.criado>now()-interval '1 minute')
$$;
create policy ponto_interno_envio on storage.objects for insert to authenticated with check (
 bucket_id='ponto-interno' and (select ponto_interno.ativo()) and name ~ ('^'||(select auth.uid())::text||'/[0-9a-f-]{36}[.](pdf|jpg|png)$'));
create policy ponto_interno_leitura on storage.objects for select to authenticated using (
 bucket_id='ponto-interno' and ponto_interno.ler_anexo(name));
create function public.ponto_interno_dados() returns jsonb language sql stable security invoker set search_path='' as $$select ponto_interno.dados()$$;
create function public.ponto_interno_registrar(chave uuid) returns jsonb language sql security invoker set search_path='' as $$select ponto_interno.registrar(chave)$$;
create function public.ponto_interno_salvar(acao text,payload jsonb) returns uuid language sql security invoker set search_path='' as $$select ponto_interno.salvar(acao,payload)$$;
create function public.ponto_interno_hora() returns timestamptz language sql security invoker set search_path='' as $$select clock_timestamp()$$;
revoke all on all tables in schema ponto_interno,ponto_rep_interno from public,anon,authenticated,service_role;
revoke all on all functions in schema ponto_interno,ponto_rep_interno from public,anon,authenticated,service_role;
revoke all on function public.ponto_interno_dados(),public.ponto_interno_registrar(uuid),public.ponto_interno_salvar(text,jsonb),public.ponto_interno_hora() from public,anon,authenticated,service_role;
grant usage on schema ponto_interno to authenticated;
grant execute on function ponto_interno.ativo(),ponto_interno.dados(),ponto_interno.registrar(uuid),ponto_interno.salvar(text,jsonb),ponto_interno.ler_anexo(text) to authenticated;
grant execute on function public.ponto_interno_dados(),public.ponto_interno_registrar(uuid),public.ponto_interno_salvar(text,jsonb),public.ponto_interno_hora() to authenticated;

-- Só o backend de fechamento pode publicar. Uma mudança na ARP ou no diário
-- desde a leitura do motor invalida o lote inteiro, sem publicação parcial.
create function public.ponto_interno_publicar(operador uuid, revisao text, lotes jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare f jsonb; p uuid; ini date; fim date; n integer:=0;
begin
 if not exists(select from public.profiles where id=operador and active and role='admin' and not must_change_password) then raise exception 'Gestor inválido.'; end if;
 perform pg_advisory_xact_lock(hashtextextended('ponto-interno:diario',0));
 perform pg_advisory_xact_lock(hashtextextended('ponto-rep-interno:move',0));
 if revisao is distinct from ponto_interno.revisao() then raise exception 'Dados alterados durante o cálculo. Atualize a tela.'; end if;
 if not coalesce(jsonb_array_length(lotes) between 1 and 100,false) then raise exception 'Lote inválido.'; end if;
 for f in select value from jsonb_array_elements(lotes) loop
  p:=(f->>'perfil')::uuid; ini:=(f->>'inicio')::date; fim:=(f->>'fim')::date;
  insert into ponto_interno.vinculos(perfil,ativo,matricula)
   select id,true,'' from public.profiles where id=p and active and role='technician' on conflict(perfil) do nothing;
  if not exists(select from ponto_interno.vinculos where perfil=p) or ini is null or fim is null or fim<ini or fim-ini>365
   or jsonb_array_length(f->'dias') is distinct from fim-ini+1 or exists(select from jsonb_array_elements(f->'dias') with ordinality z(dia,i) where dia->>'data' is distinct from (ini+(i-1)::int)::text)
   or exists(select from ponto_interno.pedidos q where q.perfil=p and (q.dados->>'data')::date between ini and fim and q.dados->>'status'='pendente')
   then raise exception 'Período incompleto ou com pedidos pendentes.'; end if;
  if exists(select from ponto_interno.fechamentos z where z.perfil=p and z.reaberto is null and (z.dados->>'inicio')::date<=fim and (z.dados->>'fim')::date>=ini) then raise exception 'Período já fechado.'; end if;
  insert into ponto_interno.diario(tipo,perfil,autor,dados) values('fechar',p,operador,f);
  n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function public.ponto_interno_publicar(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.ponto_interno_publicar(uuid,text,jsonb) to service_role;
