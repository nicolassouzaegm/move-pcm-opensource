-- Situação do serviço (aplicado em 21/12/2026).
alter table public.visits add column service_status text not null default 'completed' check (service_status in ('completed','paused','in_progress'));
create function pcm_private.set_visit_service_status() returns trigger language plpgsql set search_path='' as $$
begin new.service_status:=coalesce(nullif(current_setting('pcm.service_status',true),''),new.service_status); return new; end $$;
create trigger pcm_set_visit_service_status before insert on public.visits for each row execute function pcm_private.set_visit_service_status();
-- pcm_finish_documented define pcm.service_status e exige motivo quando paralisado;
-- finish_installation_signed só altera equipamento, ciclo e paradas quando o serviço está 'completed'.
