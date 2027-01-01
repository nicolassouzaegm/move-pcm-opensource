create or replace function pcm_private.check_visit_times(v uuid,e uuid,s timestamptz,f timestamptz) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); hit record;
begin
if not exists(select 1 from public.profiles where id=a and active) then raise exception 'Acesso restrito'; end if;
if v is null or e is null or s is null or f is null or f<=s or f>now()+interval '5 minutes' then raise exception 'Pendência: confira os horários de início e término; o término não pode estar no futuro.'; end if;
perform 1 from public.equipment where id=e and active for update;
if not found then raise exception 'Pendência: equipamento indisponível.'; end if;
perform pg_advisory_xact_lock(hashtextextended(a::text,91713));
select x.started_at,x.ended_at into hit from public.visits x where x.technician_id=a and x.id<>v and x.status='finalized' and x.started_at<f and x.ended_at>s order by x.started_at limit 1;
if found then raise exception 'Pendência: você já tem atendimento entre % e %. Confira os horários reais.',to_char(hit.started_at at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI'),to_char(hit.ended_at at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI'); end if;
select x.ended_at into hit from public.visits x where x.equipment_id=e and x.id<>v and x.status='finalized' and x.ended_at>f order by x.ended_at desc limit 1;
if found then raise exception 'Pendência: este equipamento possui atendimento posterior, encerrado em %. Confira o horário real de término.',to_char(hit.ended_at at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI'); end if;
end $$;
revoke all on function pcm_private.check_visit_times(uuid,uuid,timestamptz,timestamptz) from public,anon;
grant execute on function pcm_private.check_visit_times(uuid,uuid,timestamptz,timestamptz) to authenticated;
create or replace function public.pcm_check_visit_times(v uuid,e uuid,s timestamptz,f timestamptz) returns void language sql security invoker set search_path='' as $$select pcm_private.check_visit_times(v,e,s,f)$$;
revoke all on function public.pcm_check_visit_times(uuid,uuid,timestamptz,timestamptz) from public,anon;
grant execute on function public.pcm_check_visit_times(uuid,uuid,timestamptz,timestamptz) to authenticated;
create or replace function pcm_private.guard_visit_times() returns trigger language plpgsql security definer set search_path='' as $$
begin if new.status='finalized' then if auth.uid() is distinct from new.technician_id then raise exception 'Responsável pelo atendimento incompatível'; end if; perform pcm_private.check_visit_times(new.id,new.equipment_id,new.started_at,new.ended_at); end if;return new;end $$;
revoke all on function pcm_private.guard_visit_times() from public,anon,authenticated;
drop trigger if exists pcm_guard_visit_times on public.visits;
create trigger pcm_guard_visit_times before insert on public.visits for each row execute function pcm_private.guard_visit_times();