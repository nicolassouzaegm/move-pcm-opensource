-- Aplicada em produção em 21/12/2026 (migração historical_attendance_details).
alter table public.historical_attendances
 add column kind text check (kind in ('Ascensão','Corretiva','Preventiva','Instalação','Desmontagem','Engenharia / laudo')),
 add column situation text check (situation in ('Concluído','Em andamento')),
 add column description text, add column fault_description text,
 add column initial_state text check (initial_state in ('running','stopped')),
 add column final_state text check (final_state in ('running','stopped')),
 add column downtime_started_at timestamptz, add column downtime_ended_at timestamptz,
 add column pending_description text, add column parts_used text, add column parts_required text,
 add constraint historical_downtime_interval check (downtime_ended_at > downtime_started_at);
insert into public.service_types(name,kind) select 'Engenharia / laudo','other'
 where not exists (select 1 from public.service_types where name='Engenharia / laudo');

-- Técnicos não leem o histórico.
alter view public.auvo_historical_operator set (security_invoker=true);
