alter table public.profiles add column must_change_password boolean not null default false;
update public.profiles set must_change_password=true where role='technician';
