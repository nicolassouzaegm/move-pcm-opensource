set check_function_bodies=off;
-- Corrige a classificação de equipamentos reais sem auvo_id.
-- Somente o prefixo PCM-TEST- identifica equipamentos fictícios.
-- Preserva funções, assinaturas, privilégios e demais verificações existentes.
CREATE OR REPLACE FUNCTION pcm_private.check_visit_times(v uuid, e uuid, s timestamp with time zone, f timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid(); hit record;
begin
if not exists(select 1 from public.profiles where id=a and active) then raise exception 'Acesso restrito'; end if;
if v is null or e is null or s is null or f is null or f<=s or f>now()+interval '5 minutes' then raise exception 'Pendência: confira os horários de início e término; o término não pode estar no futuro.'; end if;
perform 1 from public.equipment where id=e and active for update;
if not found then raise exception 'Pendência: equipamento indisponível.'; end if;
if not exists(select 1 from public.visits where id=v and technician_id=a and equipment_id=e and status='finalized') and (select coalesce(auvo_id like 'PCM-TEST-%',false) from public.equipment where id=e) is distinct from (a in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002')) then raise exception 'Pendência: conta de homologação deve usar equipamento fictício; conta real deve usar equipamento real.';end if;
perform pg_advisory_xact_lock(hashtextextended(a::text,91713));
select x.started_at,x.ended_at into hit from public.visits x where x.technician_id=a and x.id<>v and x.status='finalized' and x.started_at<f and x.ended_at>s order by x.started_at limit 1;
if found then raise exception 'Pendência: você já tem atendimento entre % e %. Confira os horários reais.',to_char(hit.started_at at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI'),to_char(hit.ended_at at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI'); end if;
select x.ended_at into hit from public.visits x where x.equipment_id=e and x.id<>v and x.status='finalized' and x.ended_at>f order by x.ended_at desc limit 1;
if found then raise exception 'Pendência: este equipamento possui atendimento posterior, encerrado em %. Confira o horário real de término.',to_char(hit.ended_at at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI'); end if;
end $function$;

CREATE OR REPLACE FUNCTION pcm_private.guard_simulation_visit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare test_equipment boolean;test_actor boolean;
begin
 if new.status<>'finalized' then return new;end if;
 select coalesce(auvo_id like 'PCM-TEST-%',false) into test_equipment from public.equipment where id=new.equipment_id;
 test_actor:=new.technician_id in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002');
 if test_equipment is distinct from test_actor then raise exception 'Pendência: conta de homologação deve usar equipamento fictício; conta real deve usar equipamento real.';end if;
 return new;
end $function$;
