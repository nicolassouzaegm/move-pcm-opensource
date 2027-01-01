begin;
alter table public.plan_items add column subsystem text, add column acceptance_criteria text;
alter table public.plan_versions add column source_reference text;
grant insert(subsystem,acceptance_criteria),update(subsystem,acceptance_criteria) on public.plan_items to authenticated;
grant insert(source_reference),update(source_reference) on public.plan_versions to authenticated;
commit;