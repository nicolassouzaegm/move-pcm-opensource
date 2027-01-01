-- Avisos de laudos a vencer. Rodar uma vez; só acrescenta colunas e tabelas.
-- Nada aqui envia mensagem: o gestor abre o WhatsApp ou o e-mail pela tela e depois registra o aviso.
alter table public.laudos
  add column report_number integer check (report_number > 0),
  add column estimated boolean not null default false,
  add column review_note text check (length(review_note) <= 1000);
comment on column public.laudos.report_number is 'Número do laudo (ME-nnnn).';
comment on column public.laudos.estimated is 'Vencimento calculado pelo prazo do tipo, não escrito no laudo.';
comment on column public.laudos.review_note is 'Dúvida a resolver. Enquanto preenchida, o laudo não entra em aviso ao cliente.';

create table public.laudo_contatos (
  client_name text primary key check (btrim(client_name) <> '' and length(client_name) <= 120),
  phone text check (length(phone) <= 60),
  email text check (length(email) <= 200),
  notes text check (length(notes) <= 500),
  updated_at timestamptz not null default now()
);

-- Um registro por laudo, vencimento e etapa. Renovou (mudou o vencimento), os avisos recomeçam.
create table public.laudo_avisos (
  id uuid primary key default gen_random_uuid(),
  laudo_id uuid not null references public.laudos(id) on delete cascade,
  due_on date not null,
  stage text not null check (stage in ('60','30','7','late')),
  result text not null check (result in ('sent','skipped')),
  message text check (length(message) <= 20000),
  created_by uuid default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (laudo_id, due_on, stage)
);

alter table public.laudo_contatos enable row level security;
alter table public.laudo_avisos enable row level security;
revoke all on public.laudo_contatos, public.laudo_avisos from anon, authenticated;
grant select, insert, update on public.laudo_contatos to authenticated;
grant select, insert, delete on public.laudo_avisos to authenticated;
create policy pcm_admin_laudo_contatos on public.laudo_contatos for all to authenticated
  using ((select pcm_private.is_admin())) with check ((select pcm_private.is_admin()));
create policy pcm_admin_laudo_avisos on public.laudo_avisos for all to authenticated
  using ((select pcm_private.is_admin())) with check ((select pcm_private.is_admin()));
