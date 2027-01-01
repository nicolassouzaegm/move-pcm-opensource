create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
set check_function_bodies=off;
-- Estrutura, funções, gatilhos, regras de acesso e permissões do banco (public e esquemas internos), lidas do catálogo da produção em 26/12/2026.
-- Sem dados e sem chaves. Só para Postgres isolado (tests/banco.mjs). Nunca aplicar na produção.
--@ 10
create schema if not exists fin_privado;
create schema if not exists pcm_private;
create schema if not exists vendas_privado;
--@ 17
create sequence fin_boletos_numero;
--@ 20
create table attachments (id uuid default gen_random_uuid() not null, visit_id uuid not null, kind text not null, storage_path text not null, mime_type text not null, created_at timestamp with time zone default now() not null);
create table audit_events (id uuid default gen_random_uuid() not null, actor_id uuid, entity_type text not null, entity_id uuid not null, action text not null, old_values jsonb, new_values jsonb, reason text, created_at timestamp with time zone default now() not null);
create table auvo_delivery_settings (singleton boolean default true not null, enabled boolean default false not null, creator_auvo_id text, changed_at timestamp with time zone default now() not null);
create table auvo_historical_tasks (auvo_task_id text not null, payload jsonb not null, fetched_at timestamp with time zone default now() not null, review_status text default 'pending'::text not null, visit_id uuid, review_note text, author_id uuid, assignee_id uuid, client_id uuid);
create table auvo_removals (id uuid default gen_random_uuid() not null, visit_id uuid not null, external_id text not null, task_id text, task_day date not null, done_at timestamp with time zone, attempts integer default 0 not null, last_error text, created_at timestamp with time zone default now() not null);
create table auvo_sync_history (id uuid default gen_random_uuid() not null, actor_id uuid not null, resource text not null, started_at timestamp with time zone default now() not null, finished_at timestamp with time zone, status text default 'running'::text not null, records integer default 0 not null, error text);
create table auvo_technicians (auvo_id text not null, name text not null, active boolean, synced_at timestamp with time zone default now() not null);
create table clients (id uuid default gen_random_uuid() not null, auvo_id text, name text not null, active boolean default true not null, synced_at timestamp with time zone, created_at timestamp with time zone default now() not null, tax_document text, address text, postal_code text, city text, state text, phone text, email text, auvo_dirty boolean default false not null, auvo_error text);
create table company_vehicles (id uuid default gen_random_uuid() not null, name text not null, plate text default ''::text not null, driver text default ''::text not null, tracker text default ''::text not null, last_address text default ''::text not null, seen_at timestamp with time zone, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null);
create table contracts (id uuid default gen_random_uuid() not null, equipment_id uuid not null, client_id uuid not null, starts_on date not null, ends_on date, active boolean default true not null);
create table downtime_events (id uuid default gen_random_uuid() not null, equipment_id uuid not null, opening_visit_id uuid not null, closing_visit_id uuid, started_at timestamp with time zone not null, ended_at timestamp with time zone);
create table equipment (id uuid default gen_random_uuid() not null, auvo_id text, client_id uuid, type_id uuid not null, name text not null, asset_code text, active boolean default true not null, installation_status text default 'unknown'::text not null, operational_status text default 'unknown'::text not null, synced_at timestamp with time zone, created_at timestamp with time zone default now() not null, manufacturer_model text, internal_code text, technical_notes text, registry_reviewed_at timestamp with time zone, auvo_dirty boolean default false not null, auvo_error text);
create table equipment_client_history (id uuid default gen_random_uuid() not null, equipment_id uuid not null, client_id uuid not null, valid_from timestamp with time zone not null, valid_until timestamp with time zone);
create table equipment_types (id uuid default gen_random_uuid() not null, auvo_id text, name text not null, mobile boolean default false not null);
create table failure_classifications (visit_id uuid not null, original_subsystem text not null, original_component text not null, subsystem text not null, component text not null, recorded_at timestamp with time zone default now() not null, reviewed_at timestamp with time zone, reviewed_by uuid, review_reason text);
create table fin_ajustes (unico boolean default true not null, envio_liberado boolean default false not null, fornecedor_auvo_id uuid, conta_auvo_id uuid);
create table fin_boletos (id uuid not null, numero text default ('MOVE-'::text || lpad((nextval('fin_boletos_numero'::regclass))::text, 6, '0'::text)) not null, pagador jsonb not null, valor_centavos bigint not null, vencimento date not null, dias_apos_vencimento integer default 30 not null, multa_percentual numeric(5,2) default 0 not null, juros_mensal numeric(5,2) default 0 not null, mensagem text default ''::text not null, estado text default 'preparado'::text not null, codigo_inter text, situacao text, situacao_em date, recebido_centavos bigint, linha_digitavel text, pix_copia_cola text, cancelar_motivo text, erro text, criado_por uuid not null, criado_em timestamp with time zone default clock_timestamp() not null, iniciado_em timestamp with time zone, consultado_em timestamp with time zone);
create table fin_categorias (id uuid default gen_random_uuid() not null, nome text not null, orientacao text default ''::text not null, auvo_id uuid, lancavel boolean default true not null, ativa boolean default true not null);
create table fin_contas_auvo (codigo bigint not null, descricao text default ''::text not null, pago_centavos bigint not null, data_pagamento date not null, categoria_auvo uuid, primeira_vez_em timestamp with time zone default clock_timestamp() not null, visto_em timestamp with time zone default clock_timestamp() not null);
create table fin_envios (id uuid default gen_random_uuid() not null, lote uuid not null, movimentacao_id uuid not null, estado text default 'na_fila'::text not null, auvo_codigo bigint, erro text, criado_por uuid not null, criado_em timestamp with time zone default clock_timestamp() not null, iniciado_em timestamp with time zone, terminado_em timestamp with time zone);
create table fin_eventos (id bigint generated always as identity not null, quando timestamp with time zone default clock_timestamp() not null, quem uuid, acao text not null, detalhe jsonb default '{}'::jsonb not null);
create table fin_historico (id bigint generated always as identity not null, data date not null, descricao text not null, valor_centavos bigint not null);
create table fin_movimentacoes (id uuid default gen_random_uuid() not null, id_inter text, data date not null, descricao text not null, valor_centavos bigint not null, categoria_id uuid, origem_categoria text, observacao text default ''::text not null, auvo_codigo bigint, importado_em timestamp with time zone default now() not null);
create table fin_painel (unico boolean default true not null, saldo_centavos bigint, saldo_em timestamp with time zone, historico_inicio date, erro text);
create table fin_painel_nomes (lado text not null, chave text not null, categoria_id uuid, cliente boolean, justificativa text);
create table fin_regras (id uuid default gen_random_uuid() not null, modo text not null, padrao text not null, valor_centavos bigint, categoria_id uuid not null);
create table fin_sincronizacoes (fonte text not null, ultimo_ok timestamp with time zone, ultima_tentativa timestamp with time zone, inicio date, fim date, quantidade integer default 0 not null, erro text);
create table historical_attendance_activities (attendance_id uuid not null, service_type_id uuid not null);
create table historical_attendance_equipment (attendance_id uuid not null, equipment_id uuid not null);
create table historical_attendance_executors (attendance_id uuid not null, profile_id uuid not null);
create table historical_attendances (id uuid default gen_random_uuid() not null, auvo_task_id text not null, client_id uuid not null, attendance_date date not null, started_at timestamp with time zone, ended_at timestamp with time zone, no_equipment_reason text, review_payload jsonb not null, created_at timestamp with time zone default now() not null, kind text, situation text, description text, fault_description text, initial_state text, final_state text, downtime_started_at timestamp with time zone, downtime_ended_at timestamp with time zone, pending_description text, parts_used text, parts_required text);
create table integration_outbox (id uuid default gen_random_uuid() not null, visit_id uuid not null, external_id text not null, auvo_task_id text, status text default 'pending'::text not null, desired_revision integer default 1 not null, sent_revision integer default 0 not null, attempts integer default 0 not null, next_attempt_at timestamp with time zone default now() not null, last_error text, created_at timestamp with time zone default now() not null, phase text default 'queued'::text not null, claimed_at timestamp with time zone, claim_token uuid);
create table laudo_avisos (id uuid default gen_random_uuid() not null, laudo_id uuid not null, due_on date not null, stage text not null, result text not null, message text, created_by uuid default auth.uid(), created_at timestamp with time zone default now() not null);
create table laudo_contatos (client_name text not null, phone text, email text, notes text, updated_at timestamp with time zone default now() not null);
create table laudos (id uuid default gen_random_uuid() not null, client_name text not null, service text not null, executed_on date, due_on date, has_contract boolean default true not null, notes text, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, report_number integer, estimated boolean default false not null, review_note text, hotel boolean default true not null);
create table launch_requests (id uuid default gen_random_uuid() not null, technician_id uuid not null, client_id uuid not null, client_name text not null, service_date date not null, message text not null, created_by uuid not null, created_at timestamp with time zone default now() not null, status text default 'pending'::text not null, visit_id uuid, completed_at timestamp with time zone, cancelled_at timestamp with time zone, cancellation_reason text);
create table maintenance_case_visits (case_id uuid not null, visit_id uuid not null);
create table maintenance_cases (id uuid default gen_random_uuid() not null, equipment_id uuid not null, reference text not null, received_at timestamp with time zone not null, subsystem text not null, failure_code text not null, response_target_minutes integer, resolution_target_minutes integer, resolved_visit_id uuid, created_by uuid not null, updated_at timestamp with time zone default now() not null);
create table maintenance_cycles (id uuid default gen_random_uuid() not null, equipment_id uuid not null, type_id uuid not null, contract_id uuid not null, plan_version_id uuid not null, first_competence date not null, trigger_kind text not null, trigger_date date not null, ended_at timestamp with time zone, end_reason text, created_at timestamp with time zone default now() not null);
create table move_attachments (id uuid default gen_random_uuid() not null, proposal_id uuid not null, file_name text not null, storage_path text not null, content_type text, size_bytes bigint, created_at timestamp with time zone default now() not null);
create table move_clients (id uuid default gen_random_uuid() not null, cnpj text, legal_name text not null, trade_name text default ''::text not null, email text default ''::text not null, phone text default ''::text not null, address jsonb default '{}'::jsonb not null, contacts jsonb default '[]'::jsonb not null, locations jsonb default '[]'::jsonb not null, source text default 'manual'::text not null, external_id text, extra jsonb default '{}'::jsonb not null, active boolean default true not null, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null);
create table move_equipment_models (id uuid default gen_random_uuid() not null, name text not null, description text default ''::text not null, specs jsonb default '{}'::jsonb not null, extras jsonb default '[]'::jsonb not null, unit_price numeric(14,2), active boolean default true not null, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null);
create table move_norm_catalog (id uuid default gen_random_uuid() not null, reference text not null, title text default ''::text not null, source_url text default ''::text not null, applicability text default ''::text not null, verified boolean default false not null, verified_by uuid, verified_at timestamp with time zone, active boolean default true not null, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null);
create table move_proposals (id uuid default gen_random_uuid() not null, client_id uuid, created_by uuid default auth.uid(), title text default ''::text not null, client_snapshot jsonb default '{}'::jsonb not null, content jsonb default '{}'::jsonb not null, status text default 'rascunho'::text not null, number_seq integer, number_year integer, issued_at timestamp with time zone, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, revision_no integer default 0 not null, revision_of uuid, revision_base_no integer);
create table move_revisions (id uuid default gen_random_uuid() not null, proposal_id uuid not null, revision_no integer not null, snapshot jsonb not null, pdf_path text, created_by uuid, created_at timestamp with time zone default now() not null, source_draft_id uuid);
create table move_service_catalog (id uuid default gen_random_uuid() not null, name text not null, description text default ''::text not null, unit_price numeric(14,2), billing_type text default 'avulso'::text not null, active boolean default true not null, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null);
create table move_settings (id integer not null, company_name text default 'Acme Elevadores'::text not null, next_number integer default 80 not null, validity_days integer default 30 not null, timezone text default 'America/Sao_Paulo'::text not null, extra jsonb default '{}'::jsonb not null);
create table move_status_events (id uuid default gen_random_uuid() not null, proposal_id uuid not null, revision_no integer not null, previous_status text not null, new_status text not null, created_by uuid, created_at timestamp with time zone default now() not null);
create table plan_items (id uuid default gen_random_uuid() not null, plan_version_id uuid not null, code text not null, description text not null, interval_months integer not null, sort_order integer default 0 not null, subsystem text, acceptance_criteria text);
create table plan_versions (id uuid default gen_random_uuid() not null, type_id uuid not null, version integer not null, title text not null, status text default 'draft'::text not null, created_at timestamp with time zone default now() not null, source_reference text);
create table profiles (id uuid not null, name text not null, role text not null, active boolean default true not null, auvo_id text, created_at timestamp with time zone default now() not null, job_title text, must_change_password boolean default false not null);
create table scheduled_occurrences (id uuid default gen_random_uuid() not null, cycle_id uuid not null, plan_version_id uuid not null, item_id uuid not null, competence date not null, due_on date generated always as ((((competence + '1 mon'::interval))::date - 1)) stored, status text default 'open'::text not null, completed_at timestamp with time zone, completed_visit_id uuid, completed_historical_id uuid);
create table service_types (id uuid default gen_random_uuid() not null, auvo_id text, name text not null, kind text not null, active boolean default true not null);
create table signature_requests (id uuid default gen_random_uuid() not null, visit_id uuid not null, token_hash text not null, created_by uuid not null, created_at timestamp with time zone default now() not null, expires_at timestamp with time zone not null, signed_at timestamp with time zone);
create table technical_pending (id uuid default gen_random_uuid() not null, equipment_id uuid not null, origin_visit_id uuid not null, resolved_visit_id uuid, description text not null, parts_required text, safety_blocking boolean, status text default 'open'::text not null, opened_at timestamp with time zone default now() not null, resolved_at timestamp with time zone, resolution_description text);
create table vendas_ajustes (unico boolean default true not null, raio_km integer, servicos_ocultos text[] default '{}'::text[] not null);
create table vendas_buscas (id bigint generated always as identity not null, iniciada_em timestamp with time zone default now() not null, concluida_em timestamp with time zone, lidas integer default 0 not null, novas integer default 0 not null, falhas integer default 0 not null);
create table vendas_licitacoes (id text not null, objeto text not null, orgao text not null, municipio text default ''::text not null, km integer, modalidade text default ''::text not null, valor numeric(16,2), encerra timestamp with time zone, link text not null, servicos text[] not null, aberta boolean default true not null, situacao text default 'nova'::text not null, encontrada_em timestamp with time zone default now() not null, vista_em timestamp with time zone default now() not null);
create table vendas_negocios (id uuid default gen_random_uuid() not null, cliente text not null, servico text not null, contato text default ''::text not null, telefone text default ''::text not null, email text default ''::text not null, origem text default 'Indicação'::text not null, valor numeric(14,2), etapa text default 'novo'::text not null, proximo_contato date, observacoes text default ''::text not null, licitacao_id text, criado_em timestamp with time zone default now() not null, atualizado_em timestamp with time zone default now() not null, fechado_em timestamp with time zone);
create table vendas_paginas (modalidade integer not null, pagina integer not null, busca_id bigint not null, estado text default 'pendente'::text not null, tentativas integer default 0 not null, reservada_em timestamp with time zone, uf text not null);
create table vendas_privado.laudos_removidos_20261225 (id uuid, client_name text, service text, executed_on date, due_on date, has_contract boolean, notes text, created_at timestamp with time zone, updated_at timestamp with time zone, report_number integer, estimated boolean, review_note text, hotel boolean);
create table vendas_privado.municipios (ibge text not null, uf text not null, km integer not null);
create table vendas_privado.propostas_copias (id uuid default gen_random_uuid() not null, created_at timestamp with time zone default clock_timestamp() not null, reason text not null, payload jsonb not null, counts jsonb not null, bytes bigint not null, sha256 text not null);
create table visit_amendments (id uuid default gen_random_uuid() not null, visit_id uuid not null, created_by uuid not null, created_at timestamp with time zone default now() not null, reason text not null, correction text not null, visit_revision integer not null);
create table visit_book_records (visit_id uuid not null, signed boolean not null, recorded_at timestamp with time zone default now() not null, resolved_at timestamp with time zone, resolved_by uuid, resolution text);
create table visit_item_results (id uuid default gen_random_uuid() not null, visit_id uuid not null, occurrence_id uuid not null, cycle_id uuid not null, result text not null, reason text, recorded_at timestamp with time zone default now() not null);
create table visit_os_reviews (id uuid default gen_random_uuid() not null, visit_id uuid not null, review_no integer not null, visit_revision integer not null, reviewed_by uuid not null, reviewed_at timestamp with time zone default now() not null, data jsonb not null);
create table visits (id uuid default gen_random_uuid() not null, equipment_id uuid not null, client_id uuid not null, technician_id uuid not null, service_type_id uuid not null, cycle_id uuid, competence date, status text default 'draft'::text not null, started_at timestamp with time zone, ended_at timestamp with time zone, initial_state text, final_state text, description text, fault_description text, pending_description text, parts_used text, parts_required text, signature_path text, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, revision integer default 1 not null, service_status text default 'completed'::text not null);
--@ 30
alter table attachments add constraint attachments_kind_check CHECK ((kind = ANY (ARRAY['photo'::text, 'signature'::text])));
alter table attachments add constraint attachments_pkey PRIMARY KEY (id);
alter table attachments add constraint attachments_storage_path_key UNIQUE (storage_path);
alter table audit_events add constraint audit_events_pkey PRIMARY KEY (id);
alter table auvo_delivery_settings add constraint auvo_delivery_settings_pkey PRIMARY KEY (singleton);
alter table auvo_delivery_settings add constraint auvo_delivery_settings_singleton_check CHECK (singleton);
alter table auvo_historical_tasks add constraint auvo_historical_tasks_pkey PRIMARY KEY (auvo_task_id);
alter table auvo_historical_tasks add constraint auvo_historical_tasks_review_status_check CHECK ((review_status = ANY (ARRAY['pending'::text, 'linked'::text, 'excluded'::text])));
alter table auvo_historical_tasks add constraint auvo_historical_tasks_visit_id_key UNIQUE (visit_id);
alter table auvo_removals add constraint auvo_removals_pkey PRIMARY KEY (id);
alter table auvo_sync_history add constraint auvo_sync_history_pkey PRIMARY KEY (id);
alter table auvo_sync_history add constraint auvo_sync_history_status_check CHECK ((status = ANY (ARRAY['running'::text, 'success'::text, 'failed'::text])));
alter table auvo_technicians add constraint auvo_technicians_pkey PRIMARY KEY (auvo_id);
alter table clients add constraint clients_auvo_id_key UNIQUE (auvo_id);
alter table clients add constraint clients_pkey PRIMARY KEY (id);
alter table company_vehicles add constraint company_vehicles_driver_check CHECK ((length(driver) <= 80));
alter table company_vehicles add constraint company_vehicles_last_address_check CHECK ((length(last_address) <= 200));
alter table company_vehicles add constraint company_vehicles_name_check CHECK (((btrim(name) <> ''::text) AND (length(name) <= 80)));
alter table company_vehicles add constraint company_vehicles_pkey PRIMARY KEY (id);
alter table company_vehicles add constraint company_vehicles_plate_check CHECK ((length(plate) <= 10));
alter table company_vehicles add constraint company_vehicles_tracker_check CHECK ((length(tracker) <= 80));
alter table contracts add constraint contracts_check CHECK (((ends_on IS NULL) OR (ends_on >= starts_on)));
alter table contracts add constraint contracts_id_equipment_id_key UNIQUE (id, equipment_id);
alter table contracts add constraint contracts_pkey PRIMARY KEY (id);
alter table downtime_events add constraint downtime_events_check CHECK (((ended_at IS NULL) = (closing_visit_id IS NULL)));
alter table downtime_events add constraint downtime_events_check1 CHECK (((ended_at IS NULL) OR (ended_at >= started_at)));
alter table downtime_events add constraint downtime_events_pkey PRIMARY KEY (id);
alter table equipment_client_history add constraint equipment_client_history_check CHECK (((valid_until IS NULL) OR (valid_until > valid_from)));
alter table equipment_client_history add constraint equipment_client_history_pkey PRIMARY KEY (id);
alter table equipment_types add constraint equipment_types_auvo_id_key UNIQUE (auvo_id);
alter table equipment_types add constraint equipment_types_name_key UNIQUE (name);
alter table equipment_types add constraint equipment_types_pkey PRIMARY KEY (id);
alter table equipment add constraint equipment_auvo_id_key UNIQUE (auvo_id);
alter table equipment add constraint equipment_id_type_id_key UNIQUE (id, type_id);
alter table equipment add constraint equipment_installation_status_check CHECK ((installation_status = ANY (ARRAY['unknown'::text, 'installed'::text, 'dismantled'::text, 'inactive'::text])));
alter table equipment add constraint equipment_operational_status_check CHECK ((operational_status = ANY (ARRAY['unknown'::text, 'running'::text, 'running_pending'::text, 'stopped'::text, 'planned_outage'::text])));
alter table equipment add constraint equipment_pkey PRIMARY KEY (id);
alter table failure_classifications add constraint failure_classifications_component_check CHECK (((length(btrim(component)) >= 1) AND (length(btrim(component)) <= 120)));
alter table failure_classifications add constraint failure_classifications_original_component_check CHECK (((length(btrim(original_component)) >= 1) AND (length(btrim(original_component)) <= 120)));
alter table failure_classifications add constraint failure_classifications_original_subsystem_check CHECK ((original_subsystem = ANY (ARRAY['Elétrico'::text, 'Mecânico'::text, 'Estrutural'::text, 'Operação'::text, 'Segurança'::text, 'Outros'::text, 'Não identificado'::text])));
alter table failure_classifications add constraint failure_classifications_pkey PRIMARY KEY (visit_id);
alter table failure_classifications add constraint failure_classifications_subsystem_check CHECK ((subsystem = ANY (ARRAY['Elétrico'::text, 'Mecânico'::text, 'Estrutural'::text, 'Operação'::text, 'Segurança'::text, 'Outros'::text, 'Não identificado'::text])));
alter table fin_ajustes add constraint fin_ajustes_pkey PRIMARY KEY (unico);
alter table fin_ajustes add constraint fin_ajustes_unico_check CHECK (unico);
alter table fin_boletos add constraint fin_boletos_cancelar_motivo_check CHECK (((length(TRIM(BOTH FROM cancelar_motivo)) >= 3) AND (length(TRIM(BOTH FROM cancelar_motivo)) <= 50)));
alter table fin_boletos add constraint fin_boletos_check CHECK (((estado = 'emitido'::text) = (codigo_inter IS NOT NULL)));
alter table fin_boletos add constraint fin_boletos_codigo_inter_key UNIQUE (codigo_inter);
alter table fin_boletos add constraint fin_boletos_dias_apos_vencimento_check CHECK (((dias_apos_vencimento >= 0) AND (dias_apos_vencimento <= 60)));
alter table fin_boletos add constraint fin_boletos_estado_check CHECK ((estado = ANY (ARRAY['preparado'::text, 'emitindo'::text, 'emitido'::text, 'incerto'::text, 'recusado'::text])));
alter table fin_boletos add constraint fin_boletos_juros_mensal_check CHECK (((juros_mensal >= (0)::numeric) AND (juros_mensal <= (10)::numeric)));
alter table fin_boletos add constraint fin_boletos_mensagem_check CHECK ((length(mensagem) <= 390));
alter table fin_boletos add constraint fin_boletos_multa_percentual_check CHECK (((multa_percentual >= (0)::numeric) AND (multa_percentual <= (10)::numeric)));
alter table fin_boletos add constraint fin_boletos_numero_key UNIQUE (numero);
alter table fin_boletos add constraint fin_boletos_pagador_check CHECK (((jsonb_typeof(pagador) = 'object'::text) AND ((length(TRIM(BOTH FROM (pagador ->> 'nome'::text))) >= 1) AND (length(TRIM(BOTH FROM (pagador ->> 'nome'::text))) <= 100)) AND (length((pagador ->> 'documento'::text)) = ANY (ARRAY[11, 14]))));
alter table fin_boletos add constraint fin_boletos_pkey PRIMARY KEY (id);
alter table fin_boletos add constraint fin_boletos_valor_centavos_check CHECK (((valor_centavos >= 250) AND (valor_centavos <= '9999999999'::bigint)));
alter table fin_categorias add constraint fin_categorias_nome_check CHECK (((length(TRIM(BOTH FROM nome)) >= 1) AND (length(TRIM(BOTH FROM nome)) <= 80)));
alter table fin_categorias add constraint fin_categorias_orientacao_check CHECK ((length(orientacao) <= 1200));
alter table fin_categorias add constraint fin_categorias_pkey PRIMARY KEY (id);
alter table fin_contas_auvo add constraint fin_contas_auvo_pago_centavos_check CHECK ((pago_centavos > 0));
alter table fin_contas_auvo add constraint fin_contas_auvo_pkey PRIMARY KEY (codigo);
alter table fin_envios add constraint fin_envios_estado_check CHECK ((estado = ANY (ARRAY['na_fila'::text, 'enviando'::text, 'confirmado'::text, 'incerto'::text, 'recusado'::text, 'cancelado'::text])));
alter table fin_envios add constraint fin_envios_pkey PRIMARY KEY (id);
alter table fin_eventos add constraint fin_eventos_pkey PRIMARY KEY (id);
alter table fin_historico add constraint fin_historico_pkey PRIMARY KEY (id);
alter table fin_historico add constraint fin_historico_valor_centavos_check CHECK ((valor_centavos <> 0));
alter table fin_movimentacoes add constraint fin_movimentacoes_auvo_codigo_key UNIQUE (auvo_codigo);
alter table fin_movimentacoes add constraint fin_movimentacoes_descricao_check CHECK ((length(TRIM(BOTH FROM descricao)) > 0));
alter table fin_movimentacoes add constraint fin_movimentacoes_observacao_check CHECK ((length(observacao) <= 900));
alter table fin_movimentacoes add constraint fin_movimentacoes_origem_categoria_check CHECK ((origem_categoria = ANY (ARRAY['manual'::text, 'regra'::text, 'historico'::text])));
alter table fin_movimentacoes add constraint fin_movimentacoes_pkey PRIMARY KEY (id);
alter table fin_movimentacoes add constraint fin_movimentacoes_valor_centavos_check CHECK ((valor_centavos <> 0));
alter table fin_painel_nomes add constraint fin_painel_nomes_chave_check CHECK (((length(chave) >= 1) AND (length(chave) <= 200)));
alter table fin_painel_nomes add constraint fin_painel_nomes_check CHECK (
CASE lado
    WHEN 'entrada'::text THEN ((cliente IS NOT NULL) AND (categoria_id IS NULL))
    ELSE ((categoria_id IS NOT NULL) AND (cliente IS NULL))
END);
alter table fin_painel_nomes add constraint fin_painel_nomes_justificada CHECK (((justificativa IS NULL) OR (cliente IS FALSE)));
alter table fin_painel_nomes add constraint fin_painel_nomes_justificativa_check CHECK (((length(justificativa) >= 1) AND (length(justificativa) <= 300)));
alter table fin_painel_nomes add constraint fin_painel_nomes_lado_check CHECK ((lado = ANY (ARRAY['entrada'::text, 'saida'::text])));
alter table fin_painel_nomes add constraint fin_painel_nomes_pkey PRIMARY KEY (lado, chave);
alter table fin_painel add constraint fin_painel_pkey PRIMARY KEY (unico);
alter table fin_painel add constraint fin_painel_unico_check CHECK (unico);
alter table fin_regras add constraint fin_regras_check CHECK ((length(padrao) >=
CASE
    WHEN (modo = 'contem'::text) THEN 5
    ELSE 3
END));
alter table fin_regras add constraint fin_regras_modo_check CHECK ((modo = ANY (ARRAY['exata'::text, 'contem'::text])));
alter table fin_regras add constraint fin_regras_modo_padrao_valor_centavos_key UNIQUE NULLS NOT DISTINCT (modo, padrao, valor_centavos);
alter table fin_regras add constraint fin_regras_pkey PRIMARY KEY (id);
alter table fin_regras add constraint fin_regras_valor_centavos_check CHECK ((valor_centavos > 0));
alter table fin_sincronizacoes add constraint fin_sincronizacoes_fonte_check CHECK ((fonte = ANY (ARRAY['inter'::text, 'auvo'::text])));
alter table fin_sincronizacoes add constraint fin_sincronizacoes_pkey PRIMARY KEY (fonte);
alter table historical_attendance_activities add constraint historical_attendance_activities_pkey PRIMARY KEY (attendance_id, service_type_id);
alter table historical_attendance_equipment add constraint historical_attendance_equipment_pkey PRIMARY KEY (attendance_id, equipment_id);
alter table historical_attendance_executors add constraint historical_attendance_executors_pkey PRIMARY KEY (attendance_id, profile_id);
alter table historical_attendances add constraint historical_attendances_auvo_task_id_key UNIQUE (auvo_task_id);
alter table historical_attendances add constraint historical_attendances_check CHECK (((ended_at IS NULL) OR ((started_at IS NOT NULL) AND (ended_at >= started_at))));
alter table historical_attendances add constraint historical_attendances_final_state_check CHECK ((final_state = ANY (ARRAY['running'::text, 'stopped'::text])));
alter table historical_attendances add constraint historical_attendances_initial_state_check CHECK ((initial_state = ANY (ARRAY['running'::text, 'stopped'::text])));
alter table historical_attendances add constraint historical_attendances_kind_check CHECK ((kind = ANY (ARRAY['Ascensão'::text, 'Corretiva'::text, 'Preventiva'::text, 'Instalação'::text, 'Desmontagem'::text, 'Engenharia / laudo'::text])));
alter table historical_attendances add constraint historical_attendances_pkey PRIMARY KEY (id);
alter table historical_attendances add constraint historical_attendances_review_payload_check CHECK ((jsonb_typeof(review_payload) = 'object'::text));
alter table historical_attendances add constraint historical_attendances_situation_check CHECK ((situation = ANY (ARRAY['Concluído'::text, 'Em andamento'::text])));
alter table historical_attendances add constraint historical_downtime_interval CHECK (((downtime_ended_at IS NULL) OR ((downtime_started_at IS NOT NULL) AND (downtime_ended_at > downtime_started_at))));
alter table integration_outbox add constraint integration_outbox_attempts_check CHECK ((attempts >= 0));
alter table integration_outbox add constraint integration_outbox_auvo_task_id_key UNIQUE (auvo_task_id);
alter table integration_outbox add constraint integration_outbox_check CHECK (((sent_revision >= 0) AND (sent_revision <= desired_revision)));
alter table integration_outbox add constraint integration_outbox_desired_revision_check CHECK ((desired_revision > 0));
alter table integration_outbox add constraint integration_outbox_external_id_key UNIQUE (external_id);
alter table integration_outbox add constraint integration_outbox_pkey PRIMARY KEY (id);
alter table integration_outbox add constraint integration_outbox_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'sent'::text, 'failed'::text])));
alter table integration_outbox add constraint integration_outbox_visit_id_key UNIQUE (visit_id);
alter table laudo_avisos add constraint laudo_avisos_laudo_id_due_on_stage_key UNIQUE (laudo_id, due_on, stage);
alter table laudo_avisos add constraint laudo_avisos_message_check CHECK ((length(message) <= 20000));
alter table laudo_avisos add constraint laudo_avisos_pkey PRIMARY KEY (id);
alter table laudo_avisos add constraint laudo_avisos_result_check CHECK ((result = ANY (ARRAY['sent'::text, 'skipped'::text])));
alter table laudo_avisos add constraint laudo_avisos_stage_check CHECK ((stage = ANY (ARRAY['60'::text, '30'::text, '7'::text, 'late'::text])));
alter table laudo_contatos add constraint laudo_contatos_client_name_check CHECK (((btrim(client_name) <> ''::text) AND (length(client_name) <= 120)));
alter table laudo_contatos add constraint laudo_contatos_email_check CHECK ((length(email) <= 200));
alter table laudo_contatos add constraint laudo_contatos_notes_check CHECK ((length(notes) <= 500));
alter table laudo_contatos add constraint laudo_contatos_phone_check CHECK ((length(phone) <= 60));
alter table laudo_contatos add constraint laudo_contatos_pkey PRIMARY KEY (client_name);
alter table laudos add constraint laudos_check CHECK (((due_on IS NULL) OR (executed_on IS NULL) OR (due_on >= executed_on)));
alter table laudos add constraint laudos_client_name_check CHECK (((btrim(client_name) <> ''::text) AND (length(client_name) <= 120)));
alter table laudos add constraint laudos_notes_check CHECK ((length(notes) <= 1000));
alter table laudos add constraint laudos_pkey PRIMARY KEY (id);
alter table laudos add constraint laudos_report_number_check CHECK ((report_number > 0));
alter table laudos add constraint laudos_review_note_check CHECK ((length(review_note) <= 1000));
alter table laudos add constraint laudos_service_check CHECK (((btrim(service) <> ''::text) AND (length(service) <= 120)));
alter table launch_requests add constraint launch_requests_check CHECK ((((status = 'pending'::text) AND (visit_id IS NULL) AND (completed_at IS NULL) AND (cancelled_at IS NULL)) OR ((status = 'completed'::text) AND (visit_id IS NOT NULL) AND (completed_at IS NOT NULL) AND (cancelled_at IS NULL)) OR ((status = 'cancelled'::text) AND (visit_id IS NULL) AND (completed_at IS NULL) AND (cancelled_at IS NOT NULL) AND (cancellation_reason IS NOT NULL))));
alter table launch_requests add constraint launch_requests_message_check CHECK (((length(btrim(message)) >= 1) AND (length(btrim(message)) <= 2000)));
alter table launch_requests add constraint launch_requests_pkey PRIMARY KEY (id);
alter table launch_requests add constraint launch_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'cancelled'::text])));
alter table launch_requests add constraint launch_requests_visit_id_key UNIQUE (visit_id);
alter table maintenance_case_visits add constraint maintenance_case_visits_pkey PRIMARY KEY (visit_id);
alter table maintenance_cases add constraint maintenance_cases_equipment_id_reference_key UNIQUE (equipment_id, reference);
alter table maintenance_cases add constraint maintenance_cases_failure_code_check CHECK (((length(btrim(failure_code)) >= 1) AND (length(btrim(failure_code)) <= 120)));
alter table maintenance_cases add constraint maintenance_cases_pkey PRIMARY KEY (id);
alter table maintenance_cases add constraint maintenance_cases_reference_check CHECK (((length(btrim(reference)) >= 1) AND (length(btrim(reference)) <= 120)));
alter table maintenance_cases add constraint maintenance_cases_resolution_target_minutes_check CHECK ((resolution_target_minutes > 0));
alter table maintenance_cases add constraint maintenance_cases_response_target_minutes_check CHECK ((response_target_minutes > 0));
alter table maintenance_cases add constraint maintenance_cases_subsystem_check CHECK ((subsystem = ANY (ARRAY['Elétrico'::text, 'Mecânico'::text, 'Estrutural'::text, 'Operação'::text, 'Segurança'::text, 'Outros'::text])));
alter table maintenance_cycles add constraint maintenance_cycles_check CHECK (((trigger_kind <> 'installation'::text) OR (first_competence = ((date_trunc('month'::text, (trigger_date)::timestamp without time zone) + '1 mon'::interval))::date)));
alter table maintenance_cycles add constraint maintenance_cycles_check1 CHECK (((ended_at IS NULL) OR (NULLIF(btrim(end_reason), ''::text) IS NOT NULL)));
alter table maintenance_cycles add constraint maintenance_cycles_first_competence_check CHECK ((EXTRACT(day FROM first_competence) = (1)::numeric));
alter table maintenance_cycles add constraint maintenance_cycles_id_equipment_id_key UNIQUE (id, equipment_id);
alter table maintenance_cycles add constraint maintenance_cycles_id_plan_version_id_key UNIQUE (id, plan_version_id);
alter table maintenance_cycles add constraint maintenance_cycles_pkey PRIMARY KEY (id);
alter table maintenance_cycles add constraint maintenance_cycles_trigger_kind_check CHECK ((trigger_kind = ANY (ARRAY['new_contract'::text, 'installation'::text])));
alter table move_attachments add constraint move_attachments_pkey PRIMARY KEY (id);
alter table move_attachments add constraint move_attachments_size_bytes_check CHECK ((size_bytes >= 0));
alter table move_attachments add constraint move_attachments_storage_path_key UNIQUE (storage_path);
alter table move_clients add constraint move_clients_address_check CHECK ((jsonb_typeof(address) = 'object'::text));
alter table move_clients add constraint move_clients_cnpj_check CHECK (((cnpj IS NULL) OR (cnpj ~ '^([A-Z0-9]{12}[0-9]{2}|[0-9]{11})$'::text)));
alter table move_clients add constraint move_clients_cnpj_key UNIQUE (cnpj);
alter table move_clients add constraint move_clients_contacts_check CHECK ((jsonb_typeof(contacts) = 'array'::text));
alter table move_clients add constraint move_clients_extra_check CHECK ((jsonb_typeof(extra) = 'object'::text));
alter table move_clients add constraint move_clients_legal_name_check CHECK ((length(TRIM(BOTH FROM legal_name)) > 0));
alter table move_clients add constraint move_clients_locations_check CHECK ((jsonb_typeof(locations) = 'array'::text));
alter table move_clients add constraint move_clients_pkey PRIMARY KEY (id);
alter table move_clients add constraint move_clients_source_external_id_key UNIQUE (source, external_id);
alter table move_equipment_models add constraint move_equipment_models_description_check CHECK ((length(description) <= 4000));
alter table move_equipment_models add constraint move_equipment_models_extras_check CHECK (((jsonb_typeof(extras) = 'array'::text) AND (length((extras)::text) <= 20000)));
alter table move_equipment_models add constraint move_equipment_models_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 120)));
alter table move_equipment_models add constraint move_equipment_models_pkey PRIMARY KEY (id);
alter table move_equipment_models add constraint move_equipment_models_specs_check CHECK (((jsonb_typeof(specs) = 'object'::text) AND (length((specs)::text) <= 20000)));
alter table move_equipment_models add constraint move_equipment_models_unit_price_check CHECK (((unit_price >= (0)::numeric) AND (unit_price <= (1000000000)::numeric)));
alter table move_norm_catalog add constraint move_norm_catalog_applicability_check CHECK ((length(applicability) <= 3000));
alter table move_norm_catalog add constraint move_norm_catalog_check CHECK (((NOT verified) OR ((source_url <> ''::text) AND (verified_at IS NOT NULL))));
alter table move_norm_catalog add constraint move_norm_catalog_pkey PRIMARY KEY (id);
alter table move_norm_catalog add constraint move_norm_catalog_reference_check CHECK (((length(btrim(reference)) >= 1) AND (length(btrim(reference)) <= 180)));
alter table move_norm_catalog add constraint move_norm_catalog_source_url_check CHECK (((length(source_url) <= 1500) AND ((source_url = ''::text) OR (source_url ~ '^https://[^[:space:]]+$'::text))));
alter table move_norm_catalog add constraint move_norm_catalog_title_check CHECK ((length(title) <= 500));
alter table move_proposals add constraint move_proposals_check CHECK ((((number_seq IS NULL) AND (number_year IS NULL) AND (issued_at IS NULL)) OR ((number_seq IS NOT NULL) AND (number_year IS NOT NULL) AND (issued_at IS NOT NULL))));
alter table move_proposals add constraint move_proposals_client_snapshot_check CHECK ((jsonb_typeof(client_snapshot) = 'object'::text));
alter table move_proposals add constraint move_proposals_content_check CHECK ((jsonb_typeof(content) = 'object'::text));
alter table move_proposals add constraint move_proposals_number_seq_check CHECK ((number_seq > 0));
alter table move_proposals add constraint move_proposals_number_seq_number_year_key UNIQUE (number_seq, number_year);
alter table move_proposals add constraint move_proposals_number_year_check CHECK (((number_year >= 2000) AND (number_year <= 9999)));
alter table move_proposals add constraint move_proposals_pkey PRIMARY KEY (id);
alter table move_proposals add constraint move_proposals_revision_no_check CHECK ((revision_no >= 0));
alter table move_proposals add constraint move_proposals_status_check CHECK ((status = ANY (ARRAY['rascunho'::text, 'aguardando_orcamento'::text, 'em_revisao'::text, 'aprovada_internamente'::text, 'emitida'::text, 'enviada'::text, 'aceita'::text, 'recusada'::text, 'arquivada'::text])));
alter table move_proposals add constraint move_revision_draft_shape CHECK ((((revision_of IS NULL) AND (revision_base_no IS NULL)) OR ((revision_of IS NOT NULL) AND (revision_base_no >= 0) AND (revision_no = 0) AND (number_seq IS NULL) AND (number_year IS NULL) AND (issued_at IS NULL) AND (status = ANY (ARRAY['rascunho'::text, 'aguardando_orcamento'::text, 'em_revisao'::text])) AND (revision_of <> id))));
alter table move_revisions add constraint move_revisions_pkey PRIMARY KEY (id);
alter table move_revisions add constraint move_revisions_proposal_id_revision_no_key UNIQUE (proposal_id, revision_no);
alter table move_revisions add constraint move_revisions_revision_no_check CHECK ((revision_no >= 0));
alter table move_revisions add constraint move_revisions_snapshot_check CHECK ((jsonb_typeof(snapshot) = 'object'::text));
alter table move_service_catalog add constraint move_catalog_courtesy_zero CHECK (((billing_type <> 'cortesia'::text) OR (unit_price IS NULL) OR (unit_price = (0)::numeric)));
alter table move_service_catalog add constraint move_service_catalog_billing_type_check CHECK ((billing_type = ANY (ARRAY['avulso'::text, 'mensal'::text, 'hora'::text, 'eventual'::text, 'incluso'::text, 'cortesia'::text])));
alter table move_service_catalog add constraint move_service_catalog_description_check CHECK ((length(description) <= 4000));
alter table move_service_catalog add constraint move_service_catalog_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 300)));
alter table move_service_catalog add constraint move_service_catalog_pkey PRIMARY KEY (id);
alter table move_service_catalog add constraint move_service_catalog_unit_price_check CHECK (((unit_price >= (0)::numeric) AND (unit_price <= (1000000000)::numeric)));
alter table move_settings add constraint move_settings_extra_check CHECK ((jsonb_typeof(extra) = 'object'::text));
alter table move_settings add constraint move_settings_id_check CHECK ((id = 1));
alter table move_settings add constraint move_settings_next_number_check CHECK ((next_number > 0));
alter table move_settings add constraint move_settings_pkey PRIMARY KEY (id);
alter table move_settings add constraint move_settings_validity_days_check CHECK ((validity_days > 0));
alter table move_status_events add constraint move_status_events_pkey PRIMARY KEY (id);
alter table move_status_events add constraint move_status_events_revision_no_check CHECK ((revision_no >= 0));
alter table plan_items add constraint plan_items_description_check CHECK ((btrim(description) <> ''::text));
alter table plan_items add constraint plan_items_id_plan_version_id_key UNIQUE (id, plan_version_id);
alter table plan_items add constraint plan_items_interval_months_check CHECK ((interval_months > 0));
alter table plan_items add constraint plan_items_pkey PRIMARY KEY (id);
alter table plan_items add constraint plan_items_plan_version_id_code_key UNIQUE (plan_version_id, code);
alter table plan_versions add constraint plan_versions_id_type_id_key UNIQUE (id, type_id);
alter table plan_versions add constraint plan_versions_pkey PRIMARY KEY (id);
alter table plan_versions add constraint plan_versions_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text, 'retired'::text])));
alter table plan_versions add constraint plan_versions_type_id_version_key UNIQUE (type_id, version);
alter table plan_versions add constraint plan_versions_version_check CHECK ((version > 0));
alter table profiles add constraint profiles_auvo_id_key UNIQUE (auvo_id);
alter table profiles add constraint profiles_job_title_check CHECK ((job_title = ANY (ARRAY['Gestor'::text, 'Técnico'::text, 'Auxiliar'::text])));
alter table profiles add constraint profiles_name_check CHECK ((btrim(name) <> ''::text));
alter table profiles add constraint profiles_pkey PRIMARY KEY (id);
alter table profiles add constraint profiles_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'technician'::text])));
alter table scheduled_occurrences add constraint scheduled_occurrences_check CHECK (((status <> 'completed'::text) OR ((completed_at IS NOT NULL) AND ((completed_visit_id IS NOT NULL) OR (completed_historical_id IS NOT NULL)))));
alter table scheduled_occurrences add constraint scheduled_occurrences_competence_check CHECK ((EXTRACT(day FROM competence) = (1)::numeric));
alter table scheduled_occurrences add constraint scheduled_occurrences_cycle_id_item_id_competence_key UNIQUE (cycle_id, item_id, competence);
alter table scheduled_occurrences add constraint scheduled_occurrences_id_cycle_id_key UNIQUE (id, cycle_id);
alter table scheduled_occurrences add constraint scheduled_occurrences_pkey PRIMARY KEY (id);
alter table scheduled_occurrences add constraint scheduled_occurrences_status_check CHECK ((status = ANY (ARRAY['open'::text, 'completed'::text, 'cycle_closed'::text])));
alter table service_types add constraint service_types_auvo_id_key UNIQUE (auvo_id);
alter table service_types add constraint service_types_kind_check CHECK ((kind = ANY (ARRAY['preventive'::text, 'corrective'::text, 'installation'::text, 'dismantling'::text, 'other'::text])));
alter table service_types add constraint service_types_name_key UNIQUE (name);
alter table service_types add constraint service_types_pkey PRIMARY KEY (id);
alter table signature_requests add constraint signature_requests_pkey PRIMARY KEY (id);
alter table signature_requests add constraint signature_requests_token_hash_key UNIQUE (token_hash);
alter table technical_pending add constraint technical_pending_check CHECK (((status <> 'resolved'::text) OR (resolved_at IS NOT NULL)));
alter table technical_pending add constraint technical_pending_check1 CHECK (((resolved_at IS NULL) OR (resolved_at >= opened_at)));
alter table technical_pending add constraint technical_pending_description_check CHECK ((btrim(description) <> ''::text));
alter table technical_pending add constraint technical_pending_pkey PRIMARY KEY (id);
alter table technical_pending add constraint technical_pending_status_check CHECK ((status = ANY (ARRAY['open'::text, 'in_progress'::text, 'resolved'::text])));
alter table vendas_ajustes add constraint vendas_ajustes_pkey PRIMARY KEY (unico);
alter table vendas_ajustes add constraint vendas_ajustes_raio_km_check CHECK (((raio_km >= 1) AND (raio_km <= 2000)));
alter table vendas_ajustes add constraint vendas_ajustes_unico_check CHECK (unico);
alter table vendas_buscas add constraint vendas_buscas_pkey PRIMARY KEY (id);
alter table vendas_licitacoes add constraint vendas_licitacoes_link_check CHECK (((link ~~ 'https://pncp.gov.br/%'::text) OR (link ~~ 'https://compras.fiemg.com.br/%'::text)));
alter table vendas_licitacoes add constraint vendas_licitacoes_pkey PRIMARY KEY (id);
alter table vendas_licitacoes add constraint vendas_licitacoes_situacao_check CHECK ((situacao = ANY (ARRAY['nova'::text, 'interesse'::text, 'descartada'::text])));
alter table vendas_negocios add constraint vendas_negocios_cliente_check CHECK (((length(TRIM(BOTH FROM cliente)) >= 1) AND (length(TRIM(BOTH FROM cliente)) <= 200)));
alter table vendas_negocios add constraint vendas_negocios_contato_check CHECK ((length(contato) <= 120));
alter table vendas_negocios add constraint vendas_negocios_email_check CHECK ((length(email) <= 160));
alter table vendas_negocios add constraint vendas_negocios_etapa_check CHECK ((etapa = ANY (ARRAY['novo'::text, 'proposta'::text, 'negociando'::text, 'ganho'::text, 'perdido'::text])));
alter table vendas_negocios add constraint vendas_negocios_licitacao_id_key UNIQUE (licitacao_id);
alter table vendas_negocios add constraint vendas_negocios_observacoes_check CHECK ((length(observacoes) <= 4000));
alter table vendas_negocios add constraint vendas_negocios_origem_check CHECK ((origem = ANY (ARRAY['Indicação'::text, 'Licitação'::text, 'Site ou Google'::text, 'Cliente antigo'::text, 'Outro'::text])));
alter table vendas_negocios add constraint vendas_negocios_pkey PRIMARY KEY (id);
alter table vendas_negocios add constraint vendas_negocios_servico_check CHECK (((length(TRIM(BOTH FROM servico)) >= 1) AND (length(TRIM(BOTH FROM servico)) <= 200)));
alter table vendas_negocios add constraint vendas_negocios_telefone_check CHECK ((length(telefone) <= 40));
alter table vendas_negocios add constraint vendas_negocios_valor_check CHECK ((valor >= (0)::numeric));
alter table vendas_paginas add constraint vendas_paginas_estado_check CHECK ((estado = ANY (ARRAY['pendente'::text, 'lendo'::text, 'lida'::text, 'falhou'::text])));
alter table vendas_paginas add constraint vendas_paginas_pkey PRIMARY KEY (uf, modalidade, pagina);
alter table vendas_privado.municipios add constraint municipios_pkey PRIMARY KEY (ibge);
alter table vendas_privado.propostas_copias add constraint propostas_copias_pkey PRIMARY KEY (id);
alter table vendas_privado.propostas_copias add constraint propostas_copias_reason_check CHECK ((reason = ANY (ARRAY['automatico'::text, 'manual'::text, 'inicial'::text])));
alter table visit_amendments add constraint visit_amendments_correction_check CHECK ((length(btrim(correction)) > 0));
alter table visit_amendments add constraint visit_amendments_pkey PRIMARY KEY (id);
alter table visit_amendments add constraint visit_amendments_reason_check CHECK ((length(btrim(reason)) > 0));
alter table visit_book_records add constraint visit_book_records_check CHECK (((resolved_at IS NULL) OR ((NOT signed) AND (resolved_by IS NOT NULL) AND (resolution IS NOT NULL) AND (length(btrim(resolution)) > 0))));
alter table visit_book_records add constraint visit_book_records_pkey PRIMARY KEY (visit_id);
alter table visit_item_results add constraint visit_item_results_check CHECK (((result <> 'not_done'::text) OR (NULLIF(btrim(reason), ''::text) IS NOT NULL)));
alter table visit_item_results add constraint visit_item_results_pkey PRIMARY KEY (id);
alter table visit_item_results add constraint visit_item_results_result_check CHECK ((result = ANY (ARRAY['done'::text, 'not_done'::text])));
alter table visit_item_results add constraint visit_item_results_visit_id_occurrence_id_key UNIQUE (visit_id, occurrence_id);
alter table visit_os_reviews add constraint visit_os_reviews_pkey PRIMARY KEY (id);
alter table visit_os_reviews add constraint visit_os_reviews_review_no_check CHECK ((review_no > 0));
alter table visit_os_reviews add constraint visit_os_reviews_visit_id_review_no_key UNIQUE (visit_id, review_no);
alter table visits add constraint visits_check CHECK (((cycle_id IS NULL) = (competence IS NULL)));
alter table visits add constraint visits_check1 CHECK (((ended_at IS NULL) OR ((started_at IS NOT NULL) AND (ended_at >= started_at))));
alter table visits add constraint visits_check2 CHECK (((status <> 'finalized'::text) OR ((started_at IS NOT NULL) AND (ended_at IS NOT NULL) AND (final_state IS NOT NULL))));
alter table visits add constraint visits_check3 CHECK (((status <> 'finalized'::text) OR (final_state <> ALL (ARRAY['running_pending'::text, 'stopped'::text])) OR (NULLIF(btrim(pending_description), ''::text) IS NOT NULL)));
alter table visits add constraint visits_competence_check CHECK (((competence IS NULL) OR (EXTRACT(day FROM competence) = (1)::numeric)));
alter table visits add constraint visits_final_state_check CHECK ((final_state = ANY (ARRAY['running'::text, 'running_pending'::text, 'stopped'::text, 'planned_outage'::text, 'unknown'::text])));
alter table visits add constraint visits_id_cycle_id_key UNIQUE (id, cycle_id);
alter table visits add constraint visits_id_equipment_id_key UNIQUE (id, equipment_id);
alter table visits add constraint visits_initial_state_check CHECK ((initial_state = ANY (ARRAY['running'::text, 'running_pending'::text, 'stopped'::text, 'planned_outage'::text, 'unknown'::text])));
alter table visits add constraint visits_pkey PRIMARY KEY (id);
alter table visits add constraint visits_revision_check CHECK ((revision > 0));
alter table visits add constraint visits_service_status_check CHECK ((service_status = ANY (ARRAY['completed'::text, 'paused'::text, 'in_progress'::text])));
alter table visits add constraint visits_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'finalized'::text, 'void'::text])));
--@ 31
CREATE UNIQUE INDEX equipment_internal_code_unique ON public.equipment USING btree (internal_code) WHERE (internal_code IS NOT NULL);
CREATE UNIQUE INDEX equipment_one_active_contract ON public.contracts USING btree (equipment_id) WHERE active;
CREATE UNIQUE INDEX equipment_one_current_client ON public.equipment_client_history USING btree (equipment_id) WHERE (valid_until IS NULL);
CREATE UNIQUE INDEX equipment_one_open_cycle ON public.maintenance_cycles USING btree (equipment_id) WHERE (ended_at IS NULL);
CREATE UNIQUE INDEX equipment_one_open_downtime ON public.downtime_events USING btree (equipment_id) WHERE (ended_at IS NULL);
CREATE UNIQUE INDEX fin_categorias_nome ON public.fin_categorias USING btree (lower(nome));
CREATE UNIQUE INDEX fin_envios_codigo ON public.fin_envios USING btree (auvo_codigo) WHERE (auvo_codigo IS NOT NULL);
CREATE UNIQUE INDEX fin_envios_sem_duplicidade ON public.fin_envios USING btree (movimentacao_id) WHERE (estado <> ALL (ARRAY['recusado'::text, 'cancelado'::text]));
CREATE UNIQUE INDEX fin_movimentacoes_id_inter ON public.fin_movimentacoes USING btree (id_inter, data, valor_centavos) WHERE (id_inter IS NOT NULL);
CREATE UNIQUE INDEX move_catalog_active_name_idx ON public.move_service_catalog USING btree (lower(btrim(name))) WHERE active;
CREATE UNIQUE INDEX move_models_active_name_idx ON public.move_equipment_models USING btree (lower(btrim(name))) WHERE active;
CREATE UNIQUE INDEX move_norm_reference_idx ON public.move_norm_catalog USING btree (lower(btrim(reference))) WHERE active;
CREATE UNIQUE INDEX move_one_revision_draft_idx ON public.move_proposals USING btree (revision_of) WHERE (revision_of IS NOT NULL);
CREATE UNIQUE INDEX move_revision_source_unique ON public.move_revisions USING btree (source_draft_id) WHERE (source_draft_id IS NOT NULL);
CREATE UNIQUE INDEX signature_requests_one_signed ON public.signature_requests USING btree (visit_id) WHERE (signed_at IS NOT NULL);
--@ 32
alter table attachments add constraint attachments_visit_id_fkey FOREIGN KEY (visit_id) REFERENCES visits(id);
alter table audit_events add constraint audit_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES profiles(id);
alter table auvo_delivery_settings add constraint auvo_delivery_settings_creator_auvo_id_fkey FOREIGN KEY (creator_auvo_id) REFERENCES auvo_technicians(auvo_id);
alter table auvo_historical_tasks add constraint auvo_historical_tasks_assignee_id_fkey FOREIGN KEY (assignee_id) REFERENCES profiles(id);
alter table auvo_historical_tasks add constraint auvo_historical_tasks_author_id_fkey FOREIGN KEY (author_id) REFERENCES profiles(id);
alter table auvo_historical_tasks add constraint auvo_historical_tasks_client_id_fkey FOREIGN KEY (client_id) REFERENCES clients(id);
alter table auvo_historical_tasks add constraint auvo_historical_tasks_visit_id_fkey FOREIGN KEY (visit_id) REFERENCES visits(id);
alter table auvo_removals add constraint auvo_removals_visit_id_fkey FOREIGN KEY (visit_id) REFERENCES visits(id);
alter table auvo_sync_history add constraint auvo_sync_history_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES profiles(id);
alter table contracts add constraint contracts_client_id_fkey FOREIGN KEY (client_id) REFERENCES clients(id);
alter table contracts add constraint contracts_equipment_id_fkey FOREIGN KEY (equipment_id) REFERENCES equipment(id);
alter table downtime_events add constraint downtime_events_closing_visit_id_equipment_id_fkey FOREIGN KEY (closing_visit_id, equipment_id) REFERENCES visits(id, equipment_id);
alter table downtime_events add constraint downtime_events_equipment_id_fkey FOREIGN KEY (equipment_id) REFERENCES equipment(id);
alter table downtime_events add constraint downtime_events_opening_visit_id_equipment_id_fkey FOREIGN KEY (opening_visit_id, equipment_id) REFERENCES visits(id, equipment_id);
alter table equipment_client_history add constraint equipment_client_history_client_id_fkey FOREIGN KEY (client_id) REFERENCES clients(id);
alter table equipment_client_history add constraint equipment_client_history_equipment_id_fkey FOREIGN KEY (equipment_id) REFERENCES equipment(id);
alter table equipment add constraint equipment_client_id_fkey FOREIGN KEY (client_id) REFERENCES clients(id);
alter table equipment add constraint equipment_type_id_fkey FOREIGN KEY (type_id) REFERENCES equipment_types(id);
alter table failure_classifications add constraint failure_classifications_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES profiles(id);
alter table failure_classifications add constraint failure_classifications_visit_id_fkey FOREIGN KEY (visit_id) REFERENCES visits(id);
alter table fin_boletos add constraint fin_boletos_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES auth.users(id);
alter table fin_envios add constraint fin_envios_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES auth.users(id);
alter table fin_envios add constraint fin_envios_movimentacao_id_fkey FOREIGN KEY (movimentacao_id) REFERENCES fin_movimentacoes(id);
alter table fin_movimentacoes add constraint fin_movimentacoes_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES fin_categorias(id);
alter table fin_painel_nomes add constraint fin_painel_nomes_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES fin_categorias(id);
alter table fin_regras add constraint fin_regras_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES fin_categorias(id);
alter table historical_attendance_activities add constraint historical_attendance_activities_service_type_id_fkey FOREIGN KEY (service_type_id) REFERENCES service_types(id);
alter table historical_attendance_activities add constraint historical_attendance_activities_attendance_id_fkey FOREIGN KEY (attendance_id) REFERENCES historical_attendances(id) ON DELETE CASCADE;
alter table historical_attendance_equipment add constraint historical_attendance_equipment_equipment_id_fkey FOREIGN KEY (equipment_id) REFERENCES equipment(id);
alter table historical_attendance_equipment add constraint historical_attendance_equipment_attendance_id_fkey FOREIGN KEY (attendance_id) REFERENCES historical_attendances(id) ON DELETE CASCADE;
alter table historical_attendance_executors add constraint historical_attendance_executors_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id);
alter table historical_attendance_executors add constraint historical_attendance_executors_attendance_id_fkey FOREIGN KEY (attendance_id) REFERENCES historical_attendances(id) ON DELETE CASCADE;
alter table historical_attendances add constraint historical_attendances_auvo_task_id_fkey FOREIGN KEY (auvo_task_id) REFERENCES auvo_historical_tasks(auvo_task_id);
alter table historical_attendances add constraint historical_attendances_client_id_fkey FOREIGN KEY (client_id) REFERENCES clients(id);
alter table integration_outbox add constraint integration_outbox_visit_id_fkey FOREIGN KEY (visit_id) REFERENCES visits(id);
alter table laudo_avisos add constraint laudo_avisos_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table laudo_avisos add constraint laudo_avisos_laudo_id_fkey FOREIGN KEY (laudo_id) REFERENCES laudos(id) ON DELETE CASCADE;
alter table launch_requests add constraint launch_requests_client_id_fkey FOREIGN KEY (client_id) REFERENCES clients(id);
alter table launch_requests add constraint launch_requests_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table launch_requests add constraint launch_requests_technician_id_fkey FOREIGN KEY (technician_id) REFERENCES profiles(id);
alter table launch_requests add constraint launch_requests_visit_id_fkey FOREIGN KEY (visit_id) REFERENCES visits(id);
alter table maintenance_case_visits add constraint maintenance_case_visits_case_id_fkey FOREIGN KEY (case_id) REFERENCES maintenance_cases(id);
alter table maintenance_case_visits add constraint maintenance_case_visits_visit_id_fkey FOREIGN KEY (visit_id) REFERENCES visits(id);
alter table maintenance_cases add constraint maintenance_cases_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table maintenance_cases add constraint maintenance_cases_equipment_id_fkey FOREIGN KEY (equipment_id) REFERENCES equipment(id);
alter table maintenance_cases add constraint maintenance_cases_resolved_visit_id_fkey FOREIGN KEY (resolved_visit_id) REFERENCES visits(id);
alter table maintenance_cycles add constraint maintenance_cycles_contract_id_equipment_id_fkey FOREIGN KEY (contract_id, equipment_id) REFERENCES contracts(id, equipment_id);
alter table maintenance_cycles add constraint maintenance_cycles_equipment_id_type_id_fkey FOREIGN KEY (equipment_id, type_id) REFERENCES equipment(id, type_id);
alter table maintenance_cycles add constraint maintenance_cycles_plan_version_id_type_id_fkey FOREIGN KEY (plan_version_id, type_id) REFERENCES plan_versions(id, type_id);
alter table move_attachments add constraint move_attachments_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES move_proposals(id) ON DELETE RESTRICT;
alter table move_norm_catalog add constraint move_norm_catalog_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table move_proposals add constraint move_proposals_client_id_fkey FOREIGN KEY (client_id) REFERENCES move_clients(id) ON DELETE SET NULL;
alter table move_proposals add constraint move_proposals_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table move_proposals add constraint move_proposals_revision_of_fkey FOREIGN KEY (revision_of) REFERENCES move_proposals(id) ON DELETE RESTRICT;
alter table move_revisions add constraint move_revisions_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table move_revisions add constraint move_revisions_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES move_proposals(id) ON DELETE RESTRICT;
alter table move_status_events add constraint move_status_events_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table move_status_events add constraint move_status_events_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES move_proposals(id) ON DELETE RESTRICT;
alter table plan_items add constraint plan_items_plan_version_id_fkey FOREIGN KEY (plan_version_id) REFERENCES plan_versions(id);
alter table plan_versions add constraint plan_versions_type_id_fkey FOREIGN KEY (type_id) REFERENCES equipment_types(id);
alter table profiles add constraint profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE RESTRICT;
alter table scheduled_occurrences add constraint scheduled_occurrences_completed_historical_id_fkey FOREIGN KEY (completed_historical_id) REFERENCES historical_attendances(id);
alter table scheduled_occurrences add constraint scheduled_occurrences_completed_visit_id_cycle_id_fkey FOREIGN KEY (completed_visit_id, cycle_id) REFERENCES visits(id, cycle_id);
alter table scheduled_occurrences add constraint scheduled_occurrences_cycle_id_plan_version_id_fkey FOREIGN KEY (cycle_id, plan_version_id) REFERENCES maintenance_cycles(id, plan_version_id);
alter table scheduled_occurrences add constraint scheduled_occurrences_item_id_plan_version_id_fkey FOREIGN KEY (item_id, plan_version_id) REFERENCES plan_items(id, plan_version_id);
alter table signature_requests add constraint signature_requests_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table signature_requests add constraint signature_requests_visit_id_fkey FOREIGN KEY (visit_id) REFERENCES visits(id) ON DELETE CASCADE;
alter table technical_pending add constraint technical_pending_equipment_id_fkey FOREIGN KEY (equipment_id) REFERENCES equipment(id);
alter table technical_pending add constraint technical_pending_origin_visit_id_equipment_id_fkey FOREIGN KEY (origin_visit_id, equipment_id) REFERENCES visits(id, equipment_id);
alter table technical_pending add constraint technical_pending_resolved_visit_id_equipment_id_fkey FOREIGN KEY (resolved_visit_id, equipment_id) REFERENCES visits(id, equipment_id);
alter table vendas_negocios add constraint vendas_negocios_licitacao_id_fkey FOREIGN KEY (licitacao_id) REFERENCES vendas_licitacoes(id);
alter table vendas_paginas add constraint vendas_paginas_busca_id_fkey FOREIGN KEY (busca_id) REFERENCES vendas_buscas(id);
alter table visit_amendments add constraint visit_amendments_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table visit_amendments add constraint visit_amendments_visit_id_fkey FOREIGN KEY (visit_id) REFERENCES visits(id);
alter table visit_book_records add constraint visit_book_records_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES profiles(id);
alter table visit_book_records add constraint visit_book_records_visit_id_fkey FOREIGN KEY (visit_id) REFERENCES visits(id);
alter table visit_item_results add constraint visit_item_results_occurrence_id_cycle_id_fkey FOREIGN KEY (occurrence_id, cycle_id) REFERENCES scheduled_occurrences(id, cycle_id);
alter table visit_item_results add constraint visit_item_results_visit_id_cycle_id_fkey FOREIGN KEY (visit_id, cycle_id) REFERENCES visits(id, cycle_id);
alter table visit_os_reviews add constraint visit_os_reviews_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES profiles(id);
alter table visit_os_reviews add constraint visit_os_reviews_visit_id_fkey FOREIGN KEY (visit_id) REFERENCES visits(id);
alter table visits add constraint visits_client_id_fkey FOREIGN KEY (client_id) REFERENCES clients(id);
alter table visits add constraint visits_cycle_id_equipment_id_fkey FOREIGN KEY (cycle_id, equipment_id) REFERENCES maintenance_cycles(id, equipment_id);
alter table visits add constraint visits_equipment_id_fkey FOREIGN KEY (equipment_id) REFERENCES equipment(id);
alter table visits add constraint visits_service_type_id_fkey FOREIGN KEY (service_type_id) REFERENCES service_types(id);
alter table visits add constraint visits_technician_id_fkey FOREIGN KEY (technician_id) REFERENCES profiles(id);
--@ 40
CREATE OR REPLACE FUNCTION public.fin_cancelar_fila()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n integer;
begin
  perform fin_privado.exigir();
  update public.fin_envios set estado='cancelado', terminado_em=now() where estado='na_fila';
  get diagnostics n = row_count;
  perform fin_privado.anotar('cancelar_fila', jsonb_build_object('quantidade',n));
  return n;
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_classificar(p_ids uuid[], p_categoria uuid, p_observacao text DEFAULT NULL::text, p_origem text DEFAULT 'manual'::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n integer;
begin
  perform fin_privado.exigir();
  if p_categoria is not null and not exists (select 1 from public.fin_categorias where id=p_categoria and ativa) then
    raise exception 'Categoria indisponível';
  end if;
  -- Depois de entrar na fila, a despesa não muda mais: o que foi conferido é o que vai.
  if exists (select 1 from public.fin_envios where movimentacao_id=any(p_ids) and estado not in ('recusado','cancelado')) then
    raise exception 'Há despesa já enviada ou na fila de envio';
  end if;
  update public.fin_movimentacoes set categoria_id=p_categoria,
    origem_categoria=case when p_categoria is not distinct from categoria_id then origem_categoria else p_origem end,
    observacao=coalesce(p_observacao, observacao)
  -- O automático só preenche o que está vazio: nunca passa por cima da escolha de uma pessoa.
  where id=any(p_ids) and valor_centavos<0 and (p_origem='manual' or (categoria_id is null and origem_categoria is null));
  get diagnostics n = row_count;
  perform fin_privado.anotar('classificar', jsonb_build_object('ids',p_ids,'categoria',p_categoria,'origem',p_origem));
  return n;
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_criar_boleto(p_id uuid, p_dados jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform fin_privado.exigir();
  if (p_dados->>'vencimento')::date < (now() at time zone 'America/Sao_Paulo')::date then raise exception 'O vencimento já passou'; end if;
  insert into public.fin_boletos (id,pagador,valor_centavos,vencimento,dias_apos_vencimento,multa_percentual,juros_mensal,mensagem,criado_por)
  values (p_id, p_dados->'pagador', (p_dados->>'valor_centavos')::bigint, (p_dados->>'vencimento')::date, (p_dados->>'dias_apos_vencimento')::integer,
    (p_dados->>'multa_percentual')::numeric, (p_dados->>'juros_mensal')::numeric, coalesce(p_dados->>'mensagem',''), auth.uid())
  on conflict (id) do nothing;
  if found then perform fin_privado.anotar('criar_boleto', jsonb_build_object('boleto',p_id,'valor_centavos',p_dados->'valor_centavos','vencimento',p_dados->'vencimento')); end if;
  return p_id;
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_criar_envios(p_ids uuid[], p_total bigint)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_lote uuid := gen_random_uuid(); v_total bigint; v_n integer; v_problema text;
begin
  perform fin_privado.exigir();
  perform pg_catalog.pg_advisory_xact_lock(740011);
  if not (select a.envio_liberado and a.fornecedor_auvo_id is not null and a.conta_auvo_id is not null from public.fin_ajustes a) then
    raise exception 'O lançamento no Auvo ainda não foi liberado';
  end if;
  if not exists (select 1 from public.fin_sincronizacoes where fonte='auvo' and erro is null and ultimo_ok > now()-interval '90 minutes') then
    raise exception 'Atualize o Auvo antes de lançar: a última consulta é antiga ou falhou';
  end if;
  perform 1 from public.fin_movimentacoes where id=any(p_ids) for update;
  if exists (select 1 from public.fin_movimentacoes m, public.fin_sincronizacoes s where s.fonte='auvo' and m.id=any(p_ids)
      and (m.data between s.inicio and s.fim) is not true) then
    raise exception 'Atualize o Auvo antes de lançar: a última consulta não incluiu a data de todas as despesas';
  end if;
  select count(*), -coalesce(sum(valor_centavos),0) into v_n, v_total from public.fin_movimentacoes where id=any(p_ids);
  if v_n=0 or v_n<>(select count(distinct x) from unnest(p_ids) x) or v_total<>p_total then
    raise exception 'A seleção mudou. Confira de novo antes de lançar';
  end if;
  select format('%s de %s: %s', m.descricao, to_char(m.data,'DD/MM'), case
      when m.valor_centavos>=0 then 'é um crédito'
      when m.auvo_codigo is not null then 'já está no Auvo'
      when c.id is null or not c.lancavel or not c.ativa then 'categoria não pode ser lançada'
      when c.auvo_id is null then 'categoria sem correspondente no Auvo'
      when exists (select 1 from public.fin_envios e where e.movimentacao_id=m.id and e.estado not in ('recusado','cancelado')) then 'já foi enviada'
      else 'há conta com a mesma data e valor no Auvo' end)
    into v_problema
  from public.fin_movimentacoes m left join public.fin_categorias c on c.id=m.categoria_id
  where m.id=any(p_ids) and (m.valor_centavos>=0 or m.auvo_codigo is not null or c.id is null or not c.lancavel or not c.ativa or c.auvo_id is null
    or exists (select 1 from public.fin_envios e where e.movimentacao_id=m.id and e.estado not in ('recusado','cancelado'))
    or exists (select 1 from public.fin_contas_auvo a where a.data_pagamento=m.data and a.pago_centavos=-m.valor_centavos
         and not exists (select 1 from public.fin_movimentacoes o where o.auvo_codigo=a.codigo)))
  limit 1;
  if v_problema is not null then raise exception '%', v_problema; end if;
  insert into public.fin_envios (lote,movimentacao_id,criado_por) select v_lote, m.id, auth.uid() from public.fin_movimentacoes m where m.id=any(p_ids);
  perform fin_privado.anotar('criar_envios', jsonb_build_object('lote',v_lote,'quantidade',v_n,'total_centavos',v_total));
  return v_lote;
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_criar_regra(p_modo text, p_padrao text, p_valor bigint, p_categoria uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid;
begin
  perform fin_privado.exigir();
  insert into public.fin_regras (modo,padrao,valor_centavos,categoria_id) values (p_modo,p_padrao,p_valor,p_categoria) returning id into v;
  perform fin_privado.anotar('criar_regra', jsonb_build_object('id',v,'modo',p_modo,'padrao',p_padrao,'valor',p_valor,'categoria',p_categoria));
  return v;
exception when unique_violation then raise exception 'Já existe uma regra igual. Exclua a antiga antes de trocar a categoria.';
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_descartar_boleto(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform fin_privado.exigir();
  update public.fin_boletos set estado='recusado', erro='Descartado antes de emitir' where id=p_id and estado='preparado';
  if not found then raise exception 'Este boleto já saiu para o Inter'; end if;
  perform fin_privado.anotar('descartar_boleto', jsonb_build_object('boleto',p_id));
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_excluir_regra(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.fin_regras;
begin
  perform fin_privado.exigir();
  delete from public.fin_regras where id=p_id returning * into r;
  if r.id is not null then perform fin_privado.anotar('excluir_regra', to_jsonb(r)); end if;
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_importar_arquivo(p_itens jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin perform fin_privado.exigir(); return fin_privado.importar(p_itens); end $function$
;
CREATE OR REPLACE FUNCTION public.fin_liberar_envio(p_liberado boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform fin_privado.exigir();
  update public.fin_ajustes set envio_liberado=p_liberado where unico;
  perform fin_privado.anotar('liberar_envio', jsonb_build_object('liberado',p_liberado));
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_painel_ensinar(p_lado text, p_chave text, p_categoria uuid, p_cliente boolean, p_justificativa text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_texto text := case when p_cliente is false then nullif(btrim(p_justificativa),'') end;
begin
  perform fin_privado.exigir();
  insert into public.fin_painel_nomes as n (lado,chave,categoria_id,cliente,justificativa) values (p_lado,p_chave,p_categoria,p_cliente,v_texto)
  -- Repetir "não é" sem texto mantém a justificativa. Virar pagamento de cliente apaga.
  on conflict (lado,chave) do update set categoria_id=excluded.categoria_id, cliente=excluded.cliente,
    justificativa=case when excluded.cliente is false then coalesce(excluded.justificativa,n.justificativa) end;
  perform fin_privado.anotar('painel_ensinar', jsonb_build_object('lado',p_lado,'chave',p_chave,'categoria',p_categoria,'cliente',p_cliente,'justificativa',v_texto));
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_pedir_cancelamento_boleto(p_id uuid, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform fin_privado.exigir();
  update public.fin_boletos set cancelar_motivo=trim(p_motivo), erro=null where id=p_id and estado='emitido' and situacao in ('A_RECEBER','ATRASADO');
  if not found then raise exception 'Só dá para cancelar boleto em aberto'; end if;
  perform fin_privado.anotar('cancelar_boleto', jsonb_build_object('boleto',p_id,'motivo',p_motivo));
end $function$
;
CREATE OR REPLACE FUNCTION fin_privado.anotar(p_acao text, p_detalhe jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into public.fin_eventos (quem, acao, detalhe) values ((select auth.uid()), p_acao, p_detalhe)
$function$
;
CREATE OR REPLACE FUNCTION fin_privado.autorizado()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.profiles where id=(select auth.uid()) and active and role='admin')
$function$
;
CREATE OR REPLACE FUNCTION fin_privado.consultar()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin perform pcm_private.auvo_call('financeiro', '{"acao":"rotina"}'::jsonb, ''); end $function$
;
CREATE OR REPLACE FUNCTION fin_privado.exigir()
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin if not fin_privado.autorizado() then raise exception 'Acesso restrito' using errcode='42501'; end if; end $function$
;
CREATE OR REPLACE FUNCTION fin_privado.importar(p_itens jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare i record; v_novas integer := 0; v_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(740012);
  for i in
    select x.*, row_number() over (partition by x.data,x.descricao,x.valor_centavos order by x.id_inter) as vez
    from jsonb_to_recordset(p_itens) x(id_inter text, data date, descricao text, valor_centavos bigint, categoria_id uuid)
  loop
    if i.id_inter is not null then
      if exists (select 1 from public.fin_movimentacoes m where m.id_inter=i.id_inter and m.data=i.data and m.valor_centavos=i.valor_centavos) then continue; end if;
      -- Já veio antes por arquivo, sem ID: completa em vez de duplicar.
      select id into v_id from public.fin_movimentacoes m where m.id_inter is null and m.data=i.data and m.valor_centavos=i.valor_centavos
        and m.descricao=i.descricao order by m.importado_em limit 1;
      if v_id is not null then update public.fin_movimentacoes set id_inter=i.id_inter where id=v_id; continue; end if;
    elsif (select count(*) from public.fin_movimentacoes m where m.data=i.data and m.descricao=i.descricao and m.valor_centavos=i.valor_centavos) >= i.vez then
      continue;
    end if;
    insert into public.fin_movimentacoes (id_inter,data,descricao,valor_centavos,categoria_id,origem_categoria)
    values (i.id_inter,i.data,i.descricao,i.valor_centavos,i.categoria_id,case when i.categoria_id is not null then 'regra' end);
    v_novas := v_novas+1;
  end loop;
  perform fin_privado.anotar('importar', jsonb_build_object('recebidas',jsonb_array_length(p_itens),'novas',v_novas));
  return v_novas;
end $function$
;
CREATE OR REPLACE FUNCTION fin_privado.processar_fila()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if exists (select 1 from public.fin_envios where estado='enviando')
     or ((select envio_liberado from public.fin_ajustes) and exists (select 1 from public.fin_envios where estado='na_fila')) then
    perform pcm_private.auvo_call('financeiro', '{"acao":"processar"}'::jsonb, '');
  end if;
end $function$
;
CREATE OR REPLACE FUNCTION fin_privado.so_acrescenta()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin raise exception 'O histórico não pode ser alterado nem apagado'; end $function$
;
CREATE OR REPLACE FUNCTION public.fin_resolver_incerto(p_envio uuid, p_codigo bigint, p_justificativa text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.fin_envios; m public.fin_movimentacoes;
begin
  perform fin_privado.exigir();
  if length(trim(coalesce(p_justificativa,'')))<5 then raise exception 'Escreva como foi conferido'; end if;
  select * into e from public.fin_envios where id=p_envio and estado='incerto' for update;
  if e.id is null then raise exception 'Este envio não está mais incerto'; end if;
  select * into m from public.fin_movimentacoes where id=e.movimentacao_id for update;
  -- Só vale uma consulta ao Auvo feita depois da tentativa.
  if not exists (select 1 from public.fin_sincronizacoes where fonte='auvo' and erro is null
      and ultimo_ok > greatest(e.terminado_em, now()-interval '90 minutes') and m.data between inicio and fim) then
    raise exception 'Atualize o Auvo antes de resolver este envio';
  end if;
  if p_codigo is not null then
    if not exists (select 1 from public.fin_contas_auvo where codigo=p_codigo and data_pagamento=m.data and pago_centavos=-m.valor_centavos) then
      raise exception 'A conta não tem a mesma data e valor desta despesa';
    end if;
    update public.fin_movimentacoes set auvo_codigo=p_codigo where id=m.id;
    update public.fin_envios set estado='confirmado', auvo_codigo=p_codigo, terminado_em=now() where id=e.id;
  else
    if exists (select 1 from public.fin_contas_auvo a where a.data_pagamento=m.data and a.pago_centavos=-m.valor_centavos
        and not exists (select 1 from public.fin_movimentacoes o where o.auvo_codigo=a.codigo)) then
      raise exception 'Há conta no Auvo com a mesma data e valor. Confira o código dela';
    end if;
    update public.fin_envios set estado='recusado', erro='Conferido: não existe no Auvo', terminado_em=now() where id=e.id;
  end if;
  perform fin_privado.anotar('resolver_incerto', jsonb_build_object('envio',p_envio,'codigo',p_codigo,'justificativa',p_justificativa));
exception when unique_violation then raise exception 'Esta conta do Auvo já está ligada a outra despesa';
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_salvar_categoria(p_id uuid, p_nome text, p_orientacao text, p_lancavel boolean, p_ativa boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid;
begin
  perform fin_privado.exigir();
  if p_id is null then
    insert into public.fin_categorias (nome,orientacao,lancavel,ativa) values (trim(p_nome),trim(p_orientacao),p_lancavel,p_ativa) returning id into v;
  else
    update public.fin_categorias set nome=trim(p_nome), orientacao=trim(p_orientacao), lancavel=p_lancavel, ativa=p_ativa,
      auvo_id=case when lower(nome)=lower(trim(p_nome)) then auvo_id end where id=p_id returning id into v;
    if v is null then raise exception 'Categoria não encontrada'; end if;
    if not p_ativa then delete from public.fin_regras where categoria_id=v; end if;
  end if;
  perform fin_privado.anotar('salvar_categoria', jsonb_build_object('id',v,'nome',p_nome,'ativa',p_ativa));
  return v;
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_srv_boletos_a_consultar(p_limite integer)
 RETURNS SETOF fin_boletos
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Ficou "emitindo" por tempo demais: o servidor caiu no meio, e só o Inter sabe se o boleto existe.
  update public.fin_boletos set estado='incerto', erro='Interrompido durante a emissão' where estado='emitindo' and iniciado_em<now()-interval '3 minutes';
  return query select * from public.fin_boletos b
    where b.estado='incerto' or (b.estado='emitido' and b.situacao not in ('RECEBIDO','MARCADO_RECEBIDO','CANCELADO','EXPIRADO','FALHA_EMISSAO'))
    order by b.consultado_em nulls first, b.criado_em limit p_limite;
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_srv_cadastros_auvo(p_categorias jsonb, p_fornecedor uuid, p_conta uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.fin_categorias c set auvo_id=(
    select x.id from jsonb_to_recordset(p_categorias) x(id uuid, nome text) where lower(trim(x.nome))=lower(c.nome)
    group by lower(trim(x.nome)), x.id having (select count(*) from jsonb_to_recordset(p_categorias) y(id uuid, nome text) where lower(trim(y.nome))=lower(c.nome))=1)
  where c.id is not null; -- o Supabase recusa UPDATE sem WHERE
  update public.fin_ajustes set fornecedor_auvo_id=p_fornecedor, conta_auvo_id=p_conta where unico;
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_srv_cancelamento_recusado(p_id uuid, p_erro text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update public.fin_boletos set cancelar_motivo=null, erro=left(p_erro,300) where id=p_id
$function$
;
CREATE OR REPLACE FUNCTION public.fin_srv_concluir_boleto(p_id uuid, p_estado text, p_codigo text, p_erro text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.fin_boletos;
begin
  if p_estado not in ('emitido','incerto','recusado') then raise exception 'Estado inválido'; end if;
  update public.fin_boletos set estado=p_estado, codigo_inter=p_codigo, situacao=case when p_estado='emitido' then 'EM_PROCESSAMENTO' end, erro=left(p_erro,300)
   where id=p_id and estado in ('emitindo','incerto') returning * into b;
  if b.id is null then raise exception 'Boleto não está em emissão'; end if;
  insert into public.fin_eventos (quem,acao,detalhe) values (b.criado_por,'boleto_'||p_estado,jsonb_build_object('boleto',p_id,'codigo',p_codigo,'erro',p_erro));
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_srv_concluir_envio(p_envio uuid, p_estado text, p_codigo bigint, p_erro text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.fin_envios;
begin
  if p_estado not in ('confirmado','incerto','recusado') or (p_estado='confirmado' and p_codigo is null) then raise exception 'Estado inválido'; end if;
  -- Aceita também "incerto": a resposta pode chegar depois do prazo.
  update public.fin_envios set estado=p_estado, auvo_codigo=case when p_estado='confirmado' then p_codigo end, erro=left(p_erro,300), terminado_em=clock_timestamp()
   where id=p_envio and estado in ('enviando','incerto') returning * into e;
  if e.id is null then raise exception 'Envio não está em andamento'; end if;
  if p_estado='confirmado' then
    update public.fin_movimentacoes set auvo_codigo=p_codigo where id=e.movimentacao_id;
    insert into public.fin_contas_auvo (codigo,descricao,pago_centavos,data_pagamento)
      select p_codigo,m.descricao,-m.valor_centavos,m.data from public.fin_movimentacoes m where m.id=e.movimentacao_id on conflict (codigo) do nothing;
  end if;
  insert into public.fin_eventos (quem,acao,detalhe) values (e.criado_por,'envio_'||p_estado,jsonb_build_object('envio',p_envio,'codigo',p_codigo,'erro',p_erro));
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_srv_contas_auvo(p_inicio date, p_fim date, p_contas jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_agora timestamptz := clock_timestamp(); v_n integer;
begin
  insert into public.fin_contas_auvo (codigo,descricao,pago_centavos,data_pagamento,categoria_auvo,visto_em)
  select codigo,coalesce(descricao,''),pago_centavos,data_pagamento,categoria_auvo,v_agora
  from jsonb_to_recordset(p_contas) x(codigo bigint, descricao text, pago_centavos bigint, data_pagamento date, categoria_auvo uuid)
  on conflict (codigo) do update set descricao=excluded.descricao,pago_centavos=excluded.pago_centavos,data_pagamento=excluded.data_pagamento,categoria_auvo=excluded.categoria_auvo,visto_em=excluded.visto_em;
  delete from public.fin_contas_auvo a where a.data_pagamento between p_inicio and p_fim and a.visto_em<v_agora
    and not exists (select 1 from public.fin_movimentacoes m where m.auvo_codigo=a.codigo);
  -- Envio incerto com uma única conta nova igual, e uma única despesa igual: confirmado sem reenviar.
  with candidatas as (
    select e.id as envio, e.movimentacao_id, a.codigo,
      count(*) over (partition by e.id) as por_envio, count(*) over (partition by a.codigo) as por_conta
    from public.fin_envios e join public.fin_movimentacoes m on m.id=e.movimentacao_id
    join public.fin_contas_auvo a on a.data_pagamento=m.data and a.pago_centavos=-m.valor_centavos and a.primeira_vez_em>e.iniciado_em
    where e.estado='incerto' and e.auvo_codigo is null
      and not exists (select 1 from public.fin_movimentacoes o where o.auvo_codigo=a.codigo)
      and not exists (select 1 from public.fin_movimentacoes o where o.id<>m.id and o.data=m.data and o.valor_centavos=m.valor_centavos and o.auvo_codigo is null)
  ), certas as (select * from candidatas where por_envio=1 and por_conta=1),
  mov as (update public.fin_movimentacoes m set auvo_codigo=c.codigo from certas c where m.id=c.movimentacao_id returning m.id)
  update public.fin_envios e set estado='confirmado', auvo_codigo=c.codigo, erro=null, terminado_em=now() from certas c where e.id=c.envio;
  get diagnostics v_n = row_count;
  if v_n>0 then perform fin_privado.anotar('confirmar_incertos', jsonb_build_object('quantidade',v_n)); end if;
  return v_n;
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_srv_historico(p_inicio date, p_fim date, p_itens jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform pg_catalog.pg_advisory_xact_lock(740013);
  delete from public.fin_historico where data between p_inicio and p_fim;
  insert into public.fin_historico (data,descricao,valor_centavos)
    select data,descricao,valor_centavos from jsonb_to_recordset(p_itens) x(data date, descricao text, valor_centavos bigint)
    where valor_centavos<>0 and data between p_inicio and p_fim;
  update public.fin_painel set historico_inicio=least(historico_inicio,p_inicio) where unico;
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_srv_importar(p_itens jsonb)
 RETURNS integer
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ select fin_privado.importar(p_itens) $function$
;
CREATE OR REPLACE FUNCTION public.fin_srv_painel(p_saldo bigint, p_erro text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update public.fin_painel set saldo_centavos=coalesce(p_saldo,saldo_centavos), saldo_em=case when p_saldo is null then saldo_em else clock_timestamp() end, erro=left(p_erro,300) where unico
$function$
;
CREATE OR REPLACE FUNCTION public.fin_srv_reservar_boleto(p_id uuid)
 RETURNS SETOF fin_boletos
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update public.fin_boletos set estado='emitindo', iniciado_em=clock_timestamp(), erro=null where id=p_id and estado='preparado' returning *
$function$
;
CREATE OR REPLACE FUNCTION public.fin_srv_reservar_envio()
 RETURNS TABLE(envio uuid, descricao text, data date, valor_centavos bigint, observacao text, categoria_auvo uuid, fornecedor_auvo uuid, conta_auvo uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid;
begin
  -- Ficou "enviando" por tempo demais: o servidor caiu no meio. Não dá para saber, então é incerto.
  update public.fin_envios set estado='incerto', erro='Interrompido durante o envio', terminado_em=now() where estado='enviando' and iniciado_em<now()-interval '3 minutes';
  if not (select envio_liberado from public.fin_ajustes) then return; end if;
  update public.fin_envios e set estado='enviando', iniciado_em=clock_timestamp()
   where e.id=(select f.id from public.fin_envios f where f.estado='na_fila' order by f.criado_em, f.id for update skip locked limit 1) returning e.id into v;
  return query select v, m.descricao, m.data, -m.valor_centavos, m.observacao, c.auvo_id, a.fornecedor_auvo_id, a.conta_auvo_id
    from public.fin_envios e join public.fin_movimentacoes m on m.id=e.movimentacao_id join public.fin_categorias c on c.id=m.categoria_id cross join public.fin_ajustes a where e.id=v;
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_srv_sincronizacao(p_fonte text, p_ok boolean, p_quantidade integer, p_erro text, p_inicio date, p_fim date)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update public.fin_sincronizacoes set ultima_tentativa=clock_timestamp(), erro=case when p_ok then null else left(p_erro,300) end,
    ultimo_ok=case when p_ok then clock_timestamp() else ultimo_ok end, quantidade=case when p_ok then p_quantidade else quantidade end,
    inicio=case when p_ok then p_inicio else inicio end, fim=case when p_ok then p_fim else fim end
  where fonte=p_fonte
$function$
;
CREATE OR REPLACE FUNCTION public.fin_srv_situacao_boleto(p_id uuid, p_dados jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_antes text;
begin
  select situacao into v_antes from public.fin_boletos where id=p_id and estado='emitido' for update;
  if not found then raise exception 'Boleto não emitido'; end if;
  update public.fin_boletos set situacao=p_dados->>'situacao', situacao_em=(p_dados->>'situacao_em')::date, recebido_centavos=(p_dados->>'recebido_centavos')::bigint,
    linha_digitavel=coalesce(p_dados->>'linha_digitavel',linha_digitavel), pix_copia_cola=coalesce(p_dados->>'pix_copia_cola',pix_copia_cola), consultado_em=clock_timestamp()
  where id=p_id;
  if v_antes is distinct from p_dados->>'situacao' then
    insert into public.fin_eventos (acao,detalhe) values ('boleto_situacao',jsonb_build_object('boleto',p_id,'de',v_antes,'para',p_dados->>'situacao'));
  end if;
end $function$
;
CREATE OR REPLACE FUNCTION public.fin_tenho_acesso()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select fin_privado.autorizado() $function$
;
CREATE OR REPLACE FUNCTION public.fin_vincular(p_movimentacao uuid, p_codigo bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform fin_privado.exigir();
  if exists (select 1 from public.fin_envios where movimentacao_id=p_movimentacao and estado not in ('recusado','cancelado')) then
    raise exception 'Resolva primeiro o envio desta despesa';
  end if;
  update public.fin_movimentacoes m set auvo_codigo=p_codigo from public.fin_contas_auvo c
   where m.id=p_movimentacao and m.auvo_codigo is null and c.codigo=p_codigo
     and c.data_pagamento=m.data and c.pago_centavos=-m.valor_centavos;
  if not found then raise exception 'A conta não tem a mesma data e valor desta despesa'; end if;
  perform fin_privado.anotar('vincular', jsonb_build_object('movimentacao',p_movimentacao,'codigo',p_codigo));
exception when unique_violation then raise exception 'Esta conta do Auvo já está ligada a outra despesa';
end $function$
;
CREATE OR REPLACE FUNCTION public.move_backup_create()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin perform vendas_privado.propostas_exigir(); return vendas_privado.propostas_copiar('manual'); end $function$
;
CREATE OR REPLACE FUNCTION public.move_backup_export(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c vendas_privado.propostas_copias;
begin
  perform vendas_privado.propostas_exigir();
  select * into c from vendas_privado.propostas_copias where id=p_id;
  if not found then raise exception 'Cópia inexistente'; end if;
  if c.sha256<>encode(sha256(convert_to(c.payload::text,'UTF8')),'hex') then raise exception 'Falha na verificação de integridade'; end if;
  return jsonb_build_object('sha256_postgres_jsonb',c.sha256,'backup',c.payload);
end $function$
;
CREATE OR REPLACE FUNCTION public.move_backup_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform vendas_privado.propostas_exigir();
  return (select coalesce(jsonb_agg(to_jsonb(c) - 'payload' order by c.created_at desc),'[]') from vendas_privado.propostas_copias c);
end $function$
;
CREATE OR REPLACE FUNCTION public.move_delete_drafts(p_items jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare n integer; apagados integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 200 then raise exception 'Selecione de 1 a 200 rascunhos'; end if;
  n := jsonb_array_length(p_items);
  delete from public.move_proposals p using jsonb_to_recordset(p_items) as x(id uuid, updated_at timestamptz) where p.id=x.id and p.updated_at=x.updated_at and p.number_seq is null;
  get diagnostics apagados = row_count;
  if apagados<>n then raise exception 'Um ou mais rascunhos mudaram ou não podem ser excluídos. Nada foi excluído. Atualize a lista.' using errcode='40001'; end if;
  return n;
end $function$
;
CREATE OR REPLACE FUNCTION public.move_finalize_proposal(p_id uuid, p_expected_updated_at timestamp with time zone)
 RETURNS move_proposals
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid := vendas_privado.propostas_exigir(); r public.move_proposals; n integer; dia date; ano integer; v jsonb;
begin
  select * into r from public.move_proposals where id=p_id for update;
  if not found then raise exception 'Proposta não encontrada'; end if;
  if r.number_seq is not null then return r; end if;
  if r.revision_of is not null then raise exception 'Este rascunho é uma revisão: conclua como revisão'; end if;
  if r.updated_at is distinct from p_expected_updated_at then raise exception 'Proposta alterada em outro acesso. Reabra antes de concluir.' using errcode='40001'; end if;
  if r.status not in ('rascunho','aguardando_orcamento','em_revisao','aprovada_internamente') then raise exception 'Situação inválida para concluir'; end if;
  perform vendas_privado.propostas_conferir(r.content);
  select next_number into n from public.move_settings where id=1 for update;
  if not found then raise exception 'Configuração de numeração ausente'; end if;
  select greatest(n,coalesce(max(number_seq),0)+1) into n from public.move_proposals;
  dia := (clock_timestamp() at time zone 'America/Sao_Paulo')::date; ano := extract(year from dia);
  v := r.content || jsonb_build_object('approved',true,'status','Concluída','number','#'||lpad(n::text,greatest(3,length(n::text)),'0')||'/'||ano,'date',dia::text);
  update public.move_settings set next_number=n+1 where id=1;
  update public.move_proposals set status='aprovada_internamente',number_seq=n,number_year=ano,issued_at=clock_timestamp(),title=v->'review'->>'title',content=v where id=p_id returning * into r;
  insert into public.move_revisions(proposal_id,revision_no,snapshot,created_by) values (p_id,0,v,u);
  return r;
end $function$
;
CREATE OR REPLACE FUNCTION public.move_finish_revision(p_id uuid, p_expected_updated_at timestamp with time zone)
 RETURNS move_proposals
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid := vendas_privado.propostas_exigir(); r public.move_proposals; d public.move_proposals; n integer; v jsonb;
begin
  select * into d from public.move_proposals where id=p_id for update;
  if not found then
    select p.* into r from public.move_revisions x join public.move_proposals p on p.id=x.proposal_id where x.source_draft_id=p_id;
    if found then return r; end if;
    raise exception 'Rascunho de revisão não encontrado';
  end if;
  if d.revision_of is null then raise exception 'Rascunho de revisão inválido'; end if;
  if d.updated_at is distinct from p_expected_updated_at then raise exception 'Rascunho alterado em outro acesso. Reabra.' using errcode='40001'; end if;
  select * into r from public.move_proposals where id=d.revision_of for update;
  if r.number_seq is null or r.revision_no<>d.revision_base_no then raise exception 'Versão original mudou. Reabra antes de aprovar.' using errcode='40001'; end if;
  perform vendas_privado.propostas_conferir(d.content);
  if not exists (select 1 from public.move_revisions where proposal_id=r.id and revision_no=r.revision_no) then raise exception 'Histórico original ausente. Não é seguro revisar.'; end if;
  n := r.revision_no+1;
  v := (d.content - array['revisionOf','revisionBaseNo','revisionLabel','commercialStatus','viewingRevision','rootNumber','updatedAt'])
    || jsonb_build_object('id',r.id,'number','#'||lpad(r.number_seq::text,greatest(3,length(r.number_seq::text)),'0')||'/'||r.number_year,'revisionNo',n,'approved',true,'status','Concluída','date',(clock_timestamp() at time zone 'America/Sao_Paulo')::date::text);
  insert into public.move_revisions(proposal_id,revision_no,snapshot,created_by,source_draft_id) values (r.id,n,v,u,d.id);
  insert into public.move_status_events(proposal_id,revision_no,previous_status,new_status,created_by) values (r.id,n,r.status,'aprovada_internamente',u);
  delete from public.move_proposals where id=d.id;
  update public.move_proposals set client_id=d.client_id,client_snapshot=d.client_snapshot,content=v,title=v->'review'->>'title',status='aprovada_internamente',revision_no=n where id=r.id returning * into r;
  return r;
end $function$
;
CREATE OR REPLACE FUNCTION public.move_set_commercial_status(p_id uuid, p_expected_updated_at timestamp with time zone, p_status text)
 RETURNS move_proposals
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid := vendas_privado.propostas_exigir(); r public.move_proposals;
begin
  if p_status is null or p_status not in ('aprovada_internamente','enviada','aceita','recusada','arquivada') then raise exception 'Situação comercial inválida'; end if;
  select * into r from public.move_proposals where id=p_id for update;
  if not found or r.number_seq is null then raise exception 'Somente propostas numeradas'; end if;
  if r.updated_at is distinct from p_expected_updated_at then raise exception 'Proposta alterada em outro acesso. Reabra.' using errcode='40001'; end if;
  if r.status=p_status then return r; end if;
  insert into public.move_status_events(proposal_id,revision_no,previous_status,new_status,created_by) values (r.id,r.revision_no,r.status,p_status,u);
  update public.move_proposals set status=p_status where id=r.id returning * into r;
  return r;
end $function$
;
CREATE OR REPLACE FUNCTION public.move_start_revision(p_id uuid, p_expected_updated_at timestamp with time zone)
 RETURNS move_proposals
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid := vendas_privado.propostas_exigir(); r public.move_proposals; d public.move_proposals; novo uuid := gen_random_uuid(); v jsonb;
begin
  select * into r from public.move_proposals where id=p_id for update;
  if not found or r.number_seq is null or r.revision_of is not null then raise exception 'Conclua e numere a proposta antes de revisar'; end if;
  if r.updated_at is distinct from p_expected_updated_at then raise exception 'Proposta alterada em outro acesso. Reabra.' using errcode='40001'; end if;
  select * into d from public.move_proposals where revision_of=r.id;
  if found then return d; end if;
  v := (r.content - array['number','revisionNo','revisionOf','revisionBaseNo','revisionLabel','commercialStatus','updatedAt','viewingRevision','rootNumber','reviewBaseline'])
    || jsonb_build_object('id',novo,'number',null,'approved',false,'status','Rascunho','date',(clock_timestamp() at time zone 'America/Sao_Paulo')::date::text);
  insert into public.move_proposals(id,client_id,created_by,title,client_snapshot,content,status,revision_of,revision_base_no)
    values (novo,r.client_id,u,r.title,r.client_snapshot,v,case when jsonb_typeof(v->'review')='object' then 'em_revisao' else 'rascunho' end,r.id,r.revision_no) returning * into d;
  return d;
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_add_visit_amendment(p_visit uuid, p_reason text, p_correction text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$select pcm_private.add_visit_amendment(p_visit,p_reason,p_correction)$function$
;
CREATE OR REPLACE FUNCTION public.pcm_auvo_claim(p_id uuid DEFAULT NULL::uuid)
 RETURNS SETOF integration_outbox
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
if current_user<>'service_role' then raise exception 'Acesso restrito';end if;
if not exists(select 1 from public.auvo_delivery_settings where singleton and enabled and creator_auvo_id is not null) then return;end if;
return query with candidate as(
 select o.id from public.integration_outbox o join public.visits v on v.id=o.visit_id join public.equipment e on e.id=v.equipment_id join public.clients c on c.id=v.client_id
 where v.status='finalized' and v.technician_id not in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002') and coalesce(e.auvo_id,'') not like 'PCM-TEST-%' and coalesce(c.auvo_id,'') not like 'PCM-TEST-%'
 and (p_id is null or o.id=p_id) and ((o.status in ('pending','failed') and (o.next_attempt_at<=now() or p_id is not null)) or (o.status='processing' and o.claimed_at<now()-interval '10 minutes'))
 and o.phase in ('queued','creating','created','retryable')
 order by o.created_at for update of o skip locked limit 1
 ) update public.integration_outbox o set status='processing',attempts=o.attempts+1,claimed_at=now(),claim_token=gen_random_uuid(),last_error=null from candidate where o.id=candidate.id returning o.*;
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_auvo_retry()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
 update public.clients set auvo_error=null where auvo_error is not null;
 update public.equipment set auvo_error=null where auvo_error is not null;
 update public.integration_outbox set next_attempt_at=now(),attempts=0 where status='failed';
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_cancel_launch_request(p_id uuid, p_reason text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$select pcm_private.cancel_launch_request(p_id,p_reason)$function$
;
CREATE OR REPLACE FUNCTION public.pcm_case_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
return jsonb_build_object('cases',(select coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('visit_ids',(select coalesce(jsonb_agg(v.visit_id),'[]') from public.maintenance_case_visits v where v.case_id=c.id))),'[]') from public.maintenance_cases c));
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_check_visit_times(v uuid, e uuid, s timestamp with time zone, f timestamp with time zone)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$select pcm_private.check_visit_times(v,e,s,f)$function$
;
CREATE OR REPLACE FUNCTION public.pcm_create_contract(p_client uuid, p_equipment uuid, p_expected_client uuid, p_starts date, p_ends date, p_active boolean, p_transfer_reason text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare e public.equipment%rowtype; c public.clients%rowtype; new_id uuid;
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
if p_starts is null or p_active is null or (p_ends is not null and p_ends<p_starts) then raise exception 'Vigência inválida';end if;
perform pg_advisory_xact_lock(90301);
perform pg_advisory_xact_lock(hashtextextended(p_equipment::text,0));
select * into e from public.equipment where id=p_equipment and active;
if not found or e.client_id is distinct from p_expected_client then raise exception 'Vínculo alterado ou equipamento indisponível. Atualize a consulta.';end if;
select * into c from public.clients where id=p_client and active;
if not found then raise exception 'Cliente indisponível';end if;
if coalesce(e.auvo_id like 'PCM-TEST-%',false) is distinct from coalesce(c.auvo_id like 'PCM-TEST-%',false) then raise exception 'Não é permitido misturar cadastro real e homologação';end if;
if e.client_id is distinct from p_client then
 if not p_active then raise exception 'Para contrato inativo, regularize o vínculo separadamente';end if;
 if coalesce(length(btrim(p_transfer_reason)),0) not between 1 and 2000 then raise exception 'Informe a justificativa da transferência';end if;
 perform pcm_private.regularize_equipment(e.id,e.client_id,p_client,'dismantled',p_transfer_reason);
end if;
insert into public.contracts(equipment_id,client_id,starts_on,ends_on,active) values(p_equipment,p_client,p_starts,p_ends,p_active) returning id into new_id;
return new_id;
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_create_launch_request(p_technician uuid, p_client uuid, p_date date, p_message text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$select pcm_private.create_launch_request(p_technician,p_client,p_date,p_message)$function$
;
CREATE OR REPLACE FUNCTION public.pcm_cron_ok(p_secret text)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ select exists(select 1 from vault.decrypted_secrets where name='pcm_cron' and decrypted_secret=p_secret) $function$
;
CREATE OR REPLACE FUNCTION public.pcm_delete_visit(p_visit uuid)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select pcm_private.delete_visit(p_visit) $function$
;
CREATE OR REPLACE FUNCTION public.pcm_edit_visit(p_visit uuid, p jsonb)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select pcm_private.edit_visit(p_visit,p) $function$
;
CREATE OR REPLACE FUNCTION public.pcm_finish_corrective(v uuid, e uuid, s timestamp with time zone, f timestamp with time zone, st text, fault text, work text, notes text, used text, needed text, files jsonb, resolutions jsonb, expected_client uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin perform pcm_private.check_visit_context(v,e,expected_client);return public.pcm_finish_corrective(v,e,s,f,st,fault,work,notes,used,needed,files,resolutions);end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_finish_corrective(v uuid, e uuid, s timestamp with time zone, f timestamp with time zone, st text, fault text, work text, notes text, used text, needed text, files jsonb, resolutions jsonb)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select pcm_private.finish_corrective(v,e,s,f,st,fault,work,notes,used,needed,files,resolutions) $function$
;
CREATE OR REPLACE FUNCTION public.pcm_finish_documented(p_rpc text, p_args jsonb, p_book_signed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a jsonb:=p_args;v uuid;
begin
if p_book_signed is null then raise exception 'Confirme se assinou o livro físico';end if;
perform set_config('pcm.service_status',coalesce(a->>'service_status',''),true);
if a->>'service_status'='paused' and coalesce(trim(a->>'notes'),'')='' then raise exception 'Informe o motivo da paralisação nas observações';end if;
case p_rpc
when 'pcm_finish_corrective' then v:=public.pcm_finish_corrective((a->>'v')::uuid,(a->>'e')::uuid,(a->>'s')::timestamptz,(a->>'f')::timestamptz,a->>'st',a->>'fault',a->>'work',a->>'notes',a->>'used',a->>'needed',a->'files',a->'resolutions',(a->>'expected_client')::uuid);
when 'pcm_finish_other' then v:=public.pcm_finish_other((a->>'v')::uuid,(a->>'e')::uuid,(a->>'s')::timestamptz,(a->>'f')::timestamptz,a->>'st',a->>'fault',a->>'work',a->>'notes',a->>'used',a->>'needed',a->'files',a->'resolutions',(a->>'expected_client')::uuid,(a->>'service')::uuid);
when 'pcm_finish_installation' then v:=pcm_private.finish_installation_signed((a->>'v')::uuid,(a->>'e')::uuid,(a->>'s')::timestamptz,(a->>'f')::timestamptz,a->>'operation',a->>'work',a->>'st',a->>'notes',(a->>'expected_client')::uuid,a->>'signature');
when 'pcm_finish_signed' then v:=public.pcm_finish_signed((a->>'p_visit')::uuid,(a->>'p_equipment')::uuid,(a->>'p_start')::timestamptz,(a->>'p_end')::timestamptz,a->>'p_state',a->>'p_description',a->'p_answers',a->>'p_parts_used',a->>'p_parts_required',a->'p_resolutions',a->>'p_signature',(a->>'expected_client')::uuid,array(select jsonb_array_elements_text(a->'expected_occurrences')::uuid));
else raise exception 'Serviço inválido';
end case;
perform pcm_private.record_visit_book(v,p_book_signed);
if p_rpc='pcm_finish_corrective' and a ? 'classification' then perform pcm_private.record_failure_classification(v,a->'classification');end if;
return v;
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_finish_installation(v uuid, e uuid, s timestamp with time zone, f timestamp with time zone, operation text, work text, st text, notes text, expected_client uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin perform pg_advisory_xact_lock(90301);if pcm_private.check_visit_context(v,e,expected_client) then perform pcm_private.check_visit_times(v,e,s,f);end if;return public.pcm_finish_installation(v,e,s,f,operation,work,st,notes);end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_finish_installation(v uuid, e uuid, s timestamp with time zone, f timestamp with time zone, operation text, work text, st text, notes text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select pcm_private.finish_installation(v,e,s,f,operation,work,st,notes) $function$
;
CREATE OR REPLACE FUNCTION public.pcm_finish_other(v uuid, e uuid, s timestamp with time zone, f timestamp with time zone, st text, fault text, work text, notes text, used text, needed text, files jsonb, resolutions jsonb, expected_client uuid, service uuid)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select pcm_private.finish_other(v,e,s,f,st,fault,work,notes,used,needed,files,resolutions,expected_client,service) $function$
;
CREATE OR REPLACE FUNCTION public.pcm_finish_preventive(p_visit uuid, p_equipment uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_state text, p_description text, p_answers jsonb, p_parts_used text, p_parts_required text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select pcm_private.pcm_finish_preventive(p_visit,p_equipment,p_start,p_end,p_state,p_description,p_answers,p_parts_used,p_parts_required) $function$
;
CREATE OR REPLACE FUNCTION public.pcm_finish_requested(p_request uuid, p_rpc text, p_args jsonb, p_book_signed boolean)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$select pcm_private.finish_requested(p_request,p_rpc,p_args,p_book_signed)$function$
;
CREATE OR REPLACE FUNCTION public.pcm_finish_signed(p_visit uuid, p_equipment uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_state text, p_description text, p_answers jsonb, p_parts_used text, p_parts_required text, p_resolutions jsonb, p_signature text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select pcm_private.finish_signed(p_visit,p_equipment,p_start,p_end,p_state,p_description,p_answers,p_parts_used,p_parts_required,p_resolutions,p_signature) $function$
;
CREATE OR REPLACE FUNCTION public.pcm_finish_signed(p_visit uuid, p_equipment uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_state text, p_description text, p_answers jsonb, p_parts_used text, p_parts_required text, p_resolutions jsonb, p_signature text, expected_client uuid, expected_occurrences uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare actual uuid[];
begin
 perform pg_advisory_xact_lock(90301);
 if pcm_private.check_visit_context(p_visit,p_equipment,expected_client) then
  select coalesce(array_agg(o.id order by o.id),'{}'::uuid[]) into actual from public.scheduled_occurrences o join public.maintenance_cycles c on c.id=o.cycle_id where c.equipment_id=p_equipment and c.ended_at is null and o.status='open' and o.competence<=date_trunc('month',p_end at time zone 'America/Sao_Paulo')::date;
  if actual is distinct from (select coalesce(array_agg(x order by x),'{}'::uuid[]) from unnest(expected_occurrences) x) then raise exception 'Pendência: as atividades preventivas em aberto mudaram. Reabra e confira o checklist atualizado.';end if;
 end if;
 return public.pcm_finish_signed(p_visit,p_equipment,p_start,p_end,p_state,p_description,p_answers,p_parts_used,p_parts_required,p_resolutions,p_signature);
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_finish_with_resolutions(p_visit uuid, p_equipment uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_state text, p_description text, p_answers jsonb, p_parts_used text, p_parts_required text, p_resolutions jsonb)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select pcm_private.finish_with_resolutions(p_visit,p_equipment,p_start,p_end,p_state,p_description,p_answers,p_parts_used,p_parts_required,p_resolutions) $function$
;
CREATE OR REPLACE FUNCTION public.pcm_generate_schedule()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n integer; m integer;
begin
 if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
 select count(*) into n from public.maintenance_cycles;
 select count(*) into m from public.scheduled_occurrences;
 perform pcm_private.preventive_sync();
 return jsonb_build_object('cycles',(select count(*) from public.maintenance_cycles)-n,'occurrences',(select count(*) from public.scheduled_occurrences)-m);
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_import_plan(p_type uuid, p_title text, p_source text, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v uuid; n integer;
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
if p_title is null or btrim(p_title)='' or jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Plano inválido'; end if;
if jsonb_array_length(p_items) not between 1 and 2000 then raise exception 'Quantidade inválida de atividades'; end if;
if exists(select 1 from jsonb_to_recordset(p_items) as x(code text,description text,interval_months integer,subsystem text,acceptance_criteria text) where coalesce(btrim(code),'')='' or coalesce(btrim(description),'')='' or interval_months is null or interval_months<1 or interval_months>120) then raise exception 'Atividade inválida'; end if;
if (select count(distinct btrim(x.code)) from jsonb_to_recordset(p_items) as x(code text))<>jsonb_array_length(p_items) then raise exception 'Códigos duplicados'; end if;
perform pg_advisory_xact_lock(90302);
select coalesce(max(version),0)+1 into n from public.plan_versions where type_id=p_type;
insert into public.plan_versions(type_id,version,title,source_reference) values(p_type,n,btrim(p_title),p_source) returning id into v;
insert into public.plan_items(plan_version_id,code,description,interval_months,subsystem,acceptance_criteria,sort_order)
select v,btrim(x->>'code'),x->>'description',(x->>'interval_months')::integer,x->>'subsystem',x->>'acceptance_criteria',ord::integer from jsonb_array_elements(p_items) with ordinality as a(x,ord);
return v;
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_integrity_report()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$select pcm_private.integrity_report()$function$
;
CREATE OR REPLACE FUNCTION public.pcm_manage_equipment_link(p_equipment uuid, p_client uuid, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$ declare e public.equipment%rowtype; begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
select * into e from public.equipment where id=p_equipment for update;
if not found then raise exception 'Equipamento não encontrado'; end if;
if p_status not in ('unknown','installed','dismantled','inactive') or (p_status='installed' and p_client is null) then raise exception 'Situação inválida'; end if;
if p_client is not null and not exists(select 1 from public.clients where id=p_client and active) then raise exception 'Cliente inválido'; end if;
if e.client_id is distinct from p_client or e.installation_status is distinct from p_status then
if exists(select 1 from public.downtime_events where equipment_id=e.id and ended_at is null) or exists(select 1 from public.technical_pending where equipment_id=e.id and resolved_at is null) then raise exception 'Regularize indisponibilidades e pendências em aberto antes de alterar o vínculo ou situação'; end if;
end if;
if e.client_id is distinct from p_client then update public.equipment_client_history set valid_until=now() where equipment_id=e.id and valid_until is null; if p_client is not null then insert into public.equipment_client_history(equipment_id,client_id,valid_from) values(e.id,p_client,now()); end if; end if;
update public.equipment set client_id=p_client,installation_status=p_status,active=(p_status<>'inactive'),registry_reviewed_at=now() where id=e.id;
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_management_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito ao administrador';end if;
return jsonb_build_object(
 'as_of',now(),
 'clients',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'active',active,'auvo_id',auvo_id) order by name),'[]') from public.clients),
 'equipment',(select coalesce(jsonb_agg(to_jsonb(q) order by q.name),'[]') from (select e.id,e.name,e.asset_code,e.auvo_id,e.client_id,e.type_id,e.active,e.installation_status,e.operational_status,e.created_at,t.name category from public.equipment e join public.equipment_types t on t.id=e.type_id) q),
 'contracts',(select coalesce(jsonb_agg(to_jsonb(c)),'[]') from public.contracts c),
 'cycles',(select coalesce(jsonb_agg(to_jsonb(c)),'[]') from public.maintenance_cycles c),
 'plan_items',(select coalesce(jsonb_agg(to_jsonb(q)),'[]') from (select id,plan_version_id,code,description,interval_months from public.plan_items) q),
 'occurrences',(select coalesce(jsonb_agg(to_jsonb(o)),'[]') from public.scheduled_occurrences o),
 'visits',(select coalesce(jsonb_agg(to_jsonb(q) order by q.ended_at),'[]') from (select v.id,v.equipment_id,v.client_id,v.technician_id,v.cycle_id,v.service_type_id,v.status,v.started_at,v.ended_at,v.initial_state,v.final_state,s.name service_name from public.visits v join public.service_types s on s.id=v.service_type_id where v.status='finalized') q),
 'pending',(select coalesce(jsonb_agg(to_jsonb(t) order by t.opened_at desc),'[]') from public.technical_pending t),
 'downtime',(select coalesce(jsonb_agg(to_jsonb(d) order by d.started_at desc),'[]') from public.downtime_events d),
 'profiles',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'active',active,'role',role)),'[]') from public.profiles),
 'outbox',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'visit_id',visit_id,'status',status,'attempts',attempts,'last_error',last_error)),'[]') from public.integration_outbox where status in ('failed','pending','processing'))
);
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_os_data(p_visit uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if not pcm_private.is_admin() then raise exception 'Emissão de OS restrita à gestão';end if;
 select jsonb_build_object('visit',to_jsonb(v),'client',jsonb_build_object('name',c.name,'auvo_id',c.auvo_id,'tax_document',c.tax_document,'address',c.address,'postal_code',c.postal_code,'city',c.city,'state',c.state),'equipment',jsonb_build_object('name',e.name,'asset_code',e.asset_code,'manufacturer_model',e.manufacturer_model,'category',t.name,'auvo_id',e.auvo_id),'technician',p.name,'service',s.name,
 'homologation',(v.technician_id in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002') or c.auvo_id like 'PCM-TEST-%' or e.auvo_id like 'PCM-TEST-%'),
 'plan',(select jsonb_build_object('title',pv.title,'version',pv.version,'source_reference',pv.source_reference) from public.maintenance_cycles mc join public.plan_versions pv on pv.id=mc.plan_version_id where mc.id=v.cycle_id),
 'items',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'code',i.code,'description',i.description,'criteria',i.acceptance_criteria,'competence',o.competence,'result',r.result,'reason',r.reason) order by i.sort_order,o.competence),'[]') from public.visit_item_results r join public.scheduled_occurrences o on o.id=r.occurrence_id join public.plan_items i on i.id=o.item_id where r.visit_id=v.id),
 'attachments',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'kind',a.kind,'path',a.storage_path,'mime',a.mime_type) order by a.created_at,a.id),'[]') from public.attachments a where a.visit_id=v.id),
 'pending_opened',(select coalesce(jsonb_agg(jsonb_build_object('description',x.description,'parts',x.parts_required)),'[]') from public.technical_pending x where x.origin_visit_id=v.id),
 'pending_resolved',(select coalesce(jsonb_agg(jsonb_build_object('description',x.description,'solution',x.resolution_description)),'[]') from public.technical_pending x where x.resolved_visit_id=v.id),
 'auvo_task_id',(select o.auvo_task_id from public.integration_outbox o where o.visit_id=v.id),
 'review',(select jsonb_build_object('id',r.id,'review_no',r.review_no,'visit_revision',r.visit_revision,'reviewed_at',r.reviewed_at,'reviewer',rp.name,'data',r.data) from public.visit_os_reviews r join public.profiles rp on rp.id=r.reviewed_by where r.visit_id=v.id order by r.review_no desc limit 1))
 into result from public.visits v join public.clients c on c.id=v.client_id join public.equipment e on e.id=v.equipment_id join public.equipment_types t on t.id=e.type_id join public.profiles p on p.id=v.technician_id join public.service_types s on s.id=v.service_type_id where v.id=p_visit and v.status='finalized';
 if result is null then raise exception 'Atendimento finalizado não localizado';end if;return result;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.add_visit_amendment(p_visit uuid, p_reason text, p_correction text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.visits%rowtype; x uuid;
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
if coalesce(length(btrim(p_reason)),0) not between 1 and 2000 or coalesce(length(btrim(p_correction)),0) not between 1 and 10000 then raise exception 'Informe justificativa e correção documental';end if;
select * into v from public.visits where id=p_visit and status='finalized' for update;
if not found then raise exception 'Atendimento finalizado não localizado';end if;
insert into public.visit_amendments(visit_id,created_by,reason,correction,visit_revision) values(v.id,auth.uid(),btrim(p_reason),btrim(p_correction),v.revision) returning id into x;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values,reason) values(auth.uid(),'visit_amendments',x,'insert',jsonb_build_object('visit_id',v.id,'correction',p_correction),p_reason);
return x;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.apply_install(n visits, svc text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d date:=(n.ended_at at time zone 'America/Sao_Paulo')::date; eq public.equipment%rowtype; k uuid; pl uuid;
begin
 if svc not in ('Instalação','Desmontagem') or n.service_status<>'completed' then return; end if;
 select * into eq from public.equipment where id=n.equipment_id for update;
 update public.scheduled_occurrences set status='cycle_closed' where status='open' and cycle_id in (select id from public.maintenance_cycles where equipment_id=eq.id and ended_at is null);
 update public.maintenance_cycles set ended_at=n.ended_at,end_reason=case when svc='Desmontagem' then 'Desmontagem' else 'Nova montagem' end where equipment_id=eq.id and ended_at is null;
 if svc='Desmontagem' then
  update public.equipment set installation_status='dismantled',operational_status='unknown' where id=eq.id;
  update public.downtime_events set ended_at=greatest(n.ended_at,started_at),closing_visit_id=n.id where equipment_id=eq.id and ended_at is null;
 else
  update public.equipment set installation_status='installed' where id=eq.id;
  select id into k from public.contracts where equipment_id=eq.id and client_id=eq.client_id and active and starts_on<=d and (ends_on is null or ends_on>=d);
  select id into pl from public.plan_versions where type_id=eq.type_id and status='published' order by version desc limit 1;
  if k is not null and pl is not null then insert into public.maintenance_cycles(equipment_id,type_id,contract_id,plan_version_id,first_competence,trigger_kind,trigger_date)
   values(eq.id,eq.type_id,k,pl,(date_trunc('month',d)+interval '1 month')::date,'installation',d); end if;
 end if;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.audit_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin
if tg_op='UPDATE' and to_jsonb(old)=to_jsonb(new) then return new; end if;
insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values) values(auth.uid(),tg_table_name,new.id,lower(tg_op),case when tg_op='UPDATE' then to_jsonb(old) else null end,to_jsonb(new)); return new; end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.auvo_call(p_function text, p_body jsonb, p_anon text)
 RETURNS bigint
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select net.http_post(url:='https://your-project-ref.supabase.co/functions/v1/'||p_function,
  headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||p_anon,'x-pcm-cron',(select decrypted_secret from vault.decrypted_secrets where name='pcm_cron')),
  body:=p_body,timeout_milliseconds:=120000)
$function$
;
CREATE OR REPLACE FUNCTION pcm_private.auvo_pull(p_resource text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select pcm_private.auvo_call('auvo-sync',jsonb_build_object('resource',p_resource),'CHAVE_OMITIDA') $function$
;
CREATE OR REPLACE FUNCTION pcm_private.auvo_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare k constant text:='CHAVE_OMITIDA'; r record;
begin
 if exists(select 1 from public.clients where (auvo_id is null or auvo_dirty) and auvo_error is null)
  or exists(select 1 from public.equipment where (auvo_id is null or auvo_dirty) and auvo_error is null) then
  perform pcm_private.auvo_call('auvo-sync','{"resource":"push"}',k);
 end if;
 if exists(select 1 from public.auvo_removals where done_at is null and attempts<30) then perform pcm_private.auvo_call('auvo-remove','{}'::jsonb,k); end if;
 if exists(select 1 from public.auvo_delivery_settings where enabled) then
  for r in select id from public.integration_outbox where status in ('pending','failed')
    and next_attempt_at<=now()-case when attempts>10 then interval '1 hour' else interval '0' end order by created_at limit 3 loop
   perform pcm_private.auvo_call('auvo-delivery',jsonb_build_object('action','deliver','id',r.id),k);
  end loop;
 end if;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.cancel_launch_request(p_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
 if coalesce(length(btrim(p_reason)),0) not between 1 and 2000 then raise exception 'Informe a justificativa';end if;
 update public.launch_requests set status='cancelled',cancelled_at=now(),cancellation_reason=btrim(p_reason) where id=p_id and status='pending';
 if not found then raise exception 'Solicitação não está pendente';end if;
 insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values,reason) values(auth.uid(),'launch_requests',p_id,'update',jsonb_build_object('status','cancelled'),p_reason);
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.check_visit_context(v uuid, e uuid, expected_client uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid(); current_client uuid;
begin
 if not exists(select 1 from public.profiles where id=a and active) then raise exception 'Acesso restrito'; end if;
 if exists(select 1 from public.visits where id=v and technician_id=a and equipment_id=e and client_id=expected_client and status='finalized') then return false;end if;
 select client_id into current_client from public.equipment where id=e and active for update;
 if not found then raise exception 'Pendência: equipamento indisponível.';end if;
 if expected_client is null or current_client is distinct from expected_client then raise exception 'Pendência: o vínculo do equipamento com o cliente mudou. Confira o cliente e o equipamento.';end if;
 return true;
end $function$
;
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
if not exists(select 1 from public.visits where id=v and technician_id=a and equipment_id=e and status='finalized') and (select auvo_id like 'PCM-TEST-%' from public.equipment where id=e) is distinct from (a in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002')) then raise exception 'Pendência: conta de homologação deve usar equipamento fictício; conta real deve usar equipamento real.';end if;
perform pg_advisory_xact_lock(hashtextextended(a::text,91713));
select x.started_at,x.ended_at into hit from public.visits x where x.technician_id=a and x.id<>v and x.status='finalized' and x.started_at<f and x.ended_at>s order by x.started_at limit 1;
if found then raise exception 'Pendência: você já tem atendimento entre % e %. Confira os horários reais.',to_char(hit.started_at at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI'),to_char(hit.ended_at at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI'); end if;
select x.ended_at into hit from public.visits x where x.equipment_id=e and x.id<>v and x.status='finalized' and x.ended_at>f order by x.ended_at desc limit 1;
if found then raise exception 'Pendência: este equipamento possui atendimento posterior, encerrado em %. Confira o horário real de término.',to_char(hit.ended_at at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI'); end if;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.create_launch_request(p_technician uuid, p_client uuid, p_date date, p_message text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.clients%rowtype; rid uuid;
begin
 if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão'; end if;
 if p_date is null or p_date>(now() at time zone 'America/Sao_Paulo')::date or coalesce(length(btrim(p_message)),0) not between 1 and 2000 then raise exception 'Informe uma data de serviço já realizado e a mensagem';end if;
 if not exists(select 1 from public.profiles where id=p_technician and active and role in ('admin','technician')) then raise exception 'Técnico indisponível';end if;
 select * into c from public.clients where id=p_client and active;
 if not found then raise exception 'Cliente indisponível';end if;
 if coalesce(c.auvo_id like 'PCM-TEST-%',false) is distinct from (p_technician in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002')) then raise exception 'Não misture operação real e homologação';end if;
 insert into public.launch_requests(technician_id,client_id,client_name,service_date,message,created_by) values(p_technician,p_client,c.name,p_date,btrim(p_message),auth.uid()) returning id into rid;
 insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(auth.uid(),'launch_requests',rid,'insert',jsonb_build_object('technician_id',p_technician,'client_id',p_client,'service_date',p_date));
 return rid;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.delete_visit(p_visit uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.visits%rowtype; svc text; o public.integration_outbox%rowtype; before jsonb;
begin
 v:=pcm_private.lock_own_visit(p_visit);
 select name into svc from public.service_types where id=v.service_type_id;
 if svc in ('Instalação','Desmontagem') and exists(select 1 from public.visits x join public.service_types s on s.id=x.service_type_id
   where x.equipment_id=v.equipment_id and x.id<>v.id and x.status='finalized' and x.ended_at>v.ended_at and s.name in ('Instalação','Desmontagem')) then
  raise exception 'Existe montagem ou desmontagem posterior deste equipamento. Exclua primeiro a mais recente.'; end if;
 before:=to_jsonb(v)||jsonb_build_object('pendencias',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from public.technical_pending t where t.origin_visit_id=v.id or t.resolved_visit_id=v.id));
 update public.visits set status='void',revision=revision+1,updated_at=now() where id=v.id;
 update public.scheduled_occurrences o2 set status=case when c.ended_at is null then 'open' else 'cycle_closed' end,completed_at=null,completed_visit_id=null
  from public.maintenance_cycles c where c.id=o2.cycle_id and o2.completed_visit_id=v.id;
 perform pcm_private.undo_state(v);
 update public.technical_pending set status='open',resolved_visit_id=null,resolved_at=null,resolution_description=null where resolved_visit_id=v.id;
 update public.launch_requests set status='pending',visit_id=null,completed_at=null where visit_id=v.id;
 update public.maintenance_cases set resolved_visit_id=null where resolved_visit_id=v.id;
 delete from public.visit_book_records where visit_id=v.id;
 perform pcm_private.undo_install(v,svc);
 perform pcm_private.refresh_equipment_state(v.equipment_id,v.initial_state);
 select * into o from public.integration_outbox where visit_id=v.id;
 if found then perform pcm_private.drop_remote_task(v,o); delete from public.integration_outbox where id=o.id; end if;
 perform pcm_private.preventive_sync();
 insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values,reason) values(auth.uid(),'visits',v.id,'update',before,jsonb_build_object('status','void'),'Atendimento excluído');
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.drop_remote_task(v visits, o integration_outbox)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if o.auvo_task_id is not null or o.phase in ('creating','created') then
  insert into public.auvo_removals(visit_id,external_id,task_id,task_day) values(v.id,o.external_id,o.auvo_task_id::text,(v.started_at at time zone 'America/Sao_Paulo')::date);
 end if;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.edit_visit(p_visit uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.visits%rowtype; n public.visits%rowtype; os text; ns public.service_types%rowtype; eq public.equipment%rowtype; o public.integration_outbox%rowtype;
 moved boolean; old_inst boolean; new_inst boolean; old_prev boolean; new_prev boolean; redo_list boolean; redo_state boolean; redo_inst boolean; cy uuid; month date; sub text; comp text;
begin
 v:=pcm_private.lock_own_visit(p_visit); n:=v;
 n.equipment_id:=coalesce((p->>'equipment_id')::uuid,v.equipment_id);
 n.service_type_id:=coalesce((p->>'service_type_id')::uuid,v.service_type_id);
 n.technician_id:=coalesce((p->>'technician_id')::uuid,v.technician_id);
 select name into os from public.service_types where id=v.service_type_id;
 select * into ns from public.service_types where id=n.service_type_id;
 if ns.id is null then raise exception 'Tipo de serviço inválido'; end if;
 moved:=n.equipment_id<>v.equipment_id;
 old_inst:=os in ('Instalação','Desmontagem'); new_inst:=ns.name in ('Instalação','Desmontagem');
 old_prev:=os='Manutenção Preventiva mensal'; new_prev:=ns.name='Manutenção Preventiva mensal';
 if n.technician_id<>v.technician_id then
  if not pcm_private.is_admin() then raise exception 'Somente a gestão pode trocar o responsável'; end if;
  if not exists(select 1 from public.profiles where id=n.technician_id and active and role in ('admin','technician')) then raise exception 'Responsável inválido'; end if;
 end if;
 select * into eq from public.equipment where id=n.equipment_id for update;
 if moved then
  if eq.id is null or not eq.active or eq.client_id is null then raise exception 'Equipamento indisponível'; end if;
  n.client_id:=eq.client_id;
 end if;
 if new_inst and not exists(select 1 from public.equipment_types where id=eq.type_id and mobile) then raise exception 'Montagem e desmontagem exigem equipamento móvel'; end if;
 n.started_at:=coalesce((p->>'started_at')::timestamptz,v.started_at);
 n.ended_at:=coalesce((p->>'ended_at')::timestamptz,v.ended_at);
 if p?'description' then n.description:=btrim(p->>'description'); end if;
 if p?'fault_description' then n.fault_description:=btrim(p->>'fault_description'); end if;
 if p?'pending_description' then n.pending_description:=btrim(p->>'pending_description'); end if;
 if p?'parts_used' then n.parts_used:=btrim(p->>'parts_used'); end if;
 if p?'parts_required' then n.parts_required:=btrim(p->>'parts_required'); end if;
 n.final_state:=coalesce(p->>'final_state',v.final_state);
 n.service_status:=coalesce(p->>'service_status',v.service_status);
 if ns.name='Desmontagem' or (ns.name='Instalação' and n.service_status<>'completed') then n.final_state:='unknown';
 elsif ns.name='Instalação' and n.final_state not in ('running','running_pending','stopped') then n.final_state:='running';
 elsif not new_inst and n.final_state not in ('running','running_pending','stopped') and (n.final_state is distinct from v.final_state or old_inst) then raise exception 'Informe como ficou o equipamento'; end if;
 if n.ended_at<=n.started_at or n.ended_at>now()+interval '5 minutes' then raise exception 'Confira os horários: o término deve ser depois do início e não pode estar no futuro.'; end if;
 if exists(select 1 from public.visits x where x.technician_id=n.technician_id and x.id<>v.id and x.status='finalized' and x.started_at<n.ended_at and x.ended_at>n.started_at) then
  raise exception 'O responsável já tem outro atendimento nesse horário.'; end if;
 if not new_prev and coalesce(n.description,'')='' then raise exception 'Informe os serviços executados'; end if;
 if n.final_state in ('running_pending','stopped') and coalesce(n.pending_description,'')='' then raise exception 'Informe observações e pendências'; end if;

 redo_inst:=(old_inst or new_inst) and (moved or n.service_type_id<>v.service_type_id or n.service_status<>v.service_status or n.ended_at<>v.ended_at);
 if redo_inst and exists(select 1 from public.visits x join public.service_types s on s.id=x.service_type_id where x.equipment_id in (v.equipment_id,n.equipment_id) and x.id<>v.id
   and x.status='finalized' and x.ended_at>least(v.ended_at,n.ended_at) and s.name in ('Instalação','Desmontagem')) then
  raise exception 'Existe montagem ou desmontagem posterior deste equipamento. Ajuste primeiro a mais recente.'; end if;
 redo_state:=moved or redo_inst or (n.final_state,n.ended_at,n.started_at,n.pending_description,n.parts_required,n.service_type_id) is distinct from (v.final_state,v.ended_at,v.started_at,v.pending_description,v.parts_required,v.service_type_id);
 month:=date_trunc('month',n.ended_at at time zone 'America/Sao_Paulo')::date;
 redo_list:=moved or old_prev<>new_prev or p?'answers' or (new_prev and v.competence is distinct from month);
 if new_prev and redo_list and not p?'answers' then raise exception 'Confira o checklist antes de salvar'; end if;

 if moved and exists(select 1 from public.technical_pending where origin_visit_id=v.id and status='resolved') then
  raise exception 'A pendência aberta por este atendimento já foi resolvida por outro. Não é possível trocar o equipamento.'; end if;
 if redo_list then
  update public.scheduled_occurrences o2 set status=case when c.ended_at is null then 'open' else 'cycle_closed' end,completed_at=null,completed_visit_id=null
   from public.maintenance_cycles c where c.id=o2.cycle_id and o2.completed_visit_id=v.id;
  delete from public.visit_item_results where visit_id=v.id;
  n.cycle_id:=null; n.competence:=null;
 end if;
 if redo_state then
  if moved or not pcm_private.has_later(v.equipment_id,v.id,v.ended_at) then perform pcm_private.undo_state(v); end if;
  if moved then
   update public.technical_pending set status='open',resolved_visit_id=null,resolved_at=null,resolution_description=null where resolved_visit_id=v.id;
   if exists(select 1 from public.downtime_events where opening_visit_id=v.id or closing_visit_id=v.id) then
    raise exception 'Há paradas registradas depois deste atendimento. Exclua-o e lance novamente no equipamento correto.'; end if;
  end if;
 end if;
 if redo_inst then perform pcm_private.undo_install(v,os); end if;

 update public.visits set equipment_id=n.equipment_id,client_id=n.client_id,service_type_id=n.service_type_id,technician_id=n.technician_id,cycle_id=n.cycle_id,competence=n.competence,
  started_at=n.started_at,ended_at=n.ended_at,description=n.description,fault_description=n.fault_description,pending_description=n.pending_description,
  parts_used=n.parts_used,parts_required=n.parts_required,final_state=n.final_state,service_status=n.service_status,revision=v.revision+1,updated_at=now() where id=v.id;

 if new_prev and redo_list then
  if not moved and v.cycle_id is not null then cy:=v.cycle_id; else select id into cy from public.maintenance_cycles where equipment_id=n.equipment_id and ended_at is null; end if;
  if cy is not null then
   if exists(select 1 from jsonb_to_recordset(p->'answers') a(occurrence_id uuid,done boolean,reason text) where a.done is null or (not a.done and coalesce(btrim(a.reason),'')='')
      or not exists(select 1 from public.scheduled_occurrences s where s.id=a.occurrence_id and s.cycle_id=cy and s.completed_historical_id is null and (s.completed_visit_id is null or s.completed_visit_id=v.id))) then
    raise exception 'Checklist inválido. Confira as atividades e o motivo das não realizadas.'; end if;
   update public.visits set cycle_id=cy,competence=month where id=v.id;
   insert into public.visit_item_results(visit_id,occurrence_id,cycle_id,result,reason)
    select v.id,a.occurrence_id,cy,case when a.done then 'done' else 'not_done' end,case when not a.done then btrim(a.reason) end from jsonb_to_recordset(p->'answers') a(occurrence_id uuid,done boolean,reason text);
   update public.scheduled_occurrences s set status='completed',completed_at=n.ended_at,completed_visit_id=v.id from jsonb_to_recordset(p->'answers') a(occurrence_id uuid,done boolean) where s.id=a.occurrence_id and a.done;
  end if;
 elsif new_prev then
  update public.scheduled_occurrences set completed_at=n.ended_at where completed_visit_id=v.id;
 end if;

 if redo_inst then perform pcm_private.apply_install(n,ns.name); end if;
 if redo_state then
  if n.final_state in ('running','running_pending','stopped') and not pcm_private.has_later(n.equipment_id,v.id,n.ended_at) then
   if n.final_state='stopped' then
    if not exists(select 1 from public.downtime_events where equipment_id=n.equipment_id and ended_at is null) then
     insert into public.downtime_events(equipment_id,opening_visit_id,started_at) values(n.equipment_id,v.id,
      case when ns.kind='preventive' or ns.name in ('Manutenção Preventiva mensal','Manutenção Preventiva avulsa','Ascensão') then n.ended_at else n.started_at end);
    end if;
   else update public.downtime_events set ended_at=greatest(n.ended_at,started_at),closing_visit_id=v.id where equipment_id=n.equipment_id and ended_at is null; end if;
  end if;
  if (n.final_state in ('running_pending','stopped') or coalesce(n.parts_required,'')<>'') and coalesce(nullif(n.pending_description,''),n.description,'')<>''
     and not pcm_private.has_later(n.equipment_id,v.id,n.ended_at) and not exists(select 1 from public.technical_pending where origin_visit_id=v.id) then
   insert into public.technical_pending(equipment_id,origin_visit_id,description,parts_required,safety_blocking,opened_at)
    values(n.equipment_id,v.id,coalesce(nullif(n.pending_description,''),n.description),n.parts_required,null,n.ended_at);
  end if;
  perform pcm_private.refresh_equipment_state(v.equipment_id,v.initial_state);
  if moved then perform pcm_private.refresh_equipment_state(n.equipment_id,null); end if;
 end if;

 sub:=p->>'subsystem'; comp:=upper(btrim(p->>'component'));
 if ns.name='Manutenção Corretiva' and coalesce(sub,'')<>'' and coalesce(comp,'')<>'' then
  insert into public.failure_classifications(visit_id,original_subsystem,original_component,subsystem,component) values(v.id,sub,comp,sub,comp)
   on conflict(visit_id) do update set subsystem=excluded.subsystem,component=excluded.component;
 end if;

 select * into o from public.integration_outbox where visit_id=v.id;
 if found then
  perform pcm_private.drop_remote_task(v,o);
  update public.integration_outbox set external_id='MOVE-PCM-'||v.id::text||'-r'||(v.revision+1),auvo_task_id=null,status='pending',phase='queued',attempts=0,
   desired_revision=v.revision+1,sent_revision=0,next_attempt_at=now(),last_error=null,claim_token=null,claimed_at=null where id=o.id;
 end if;
 perform pcm_private.preventive_sync();
 insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values,reason) values(auth.uid(),'visits',v.id,'update',to_jsonb(v),to_jsonb(n),'Atendimento editado');
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.equipment_busy(p uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce((select v.service_status<>'completed' from public.visits v join public.service_types s on s.id=v.service_type_id
  where v.equipment_id=p and v.status='finalized' and s.name in ('Instalação','Desmontagem') order by v.ended_at desc limit 1),false) $function$
;
CREATE OR REPLACE FUNCTION pcm_private.finish_corrective(v uuid, e uuid, s timestamp with time zone, f timestamp with time zone, st text, fault text, work text, notes text, used text, needed text, files jsonb, resolutions jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid(); eq public.equipment%rowtype; svc uuid; x record; sig text;
begin
if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito'; end if;
if v is null or s is null or f is null or f<=s or f>now()+interval '5 minutes' or st is null or st not in ('running','running_pending','stopped') or coalesce(trim(fault),'')='' or coalesce(trim(work),'')='' or ((st<>'running' or coalesce(trim(needed),'')<>'') and coalesce(trim(notes),'')='') then raise exception 'Dados inválidos'; end if;
if jsonb_typeof(files) is distinct from 'array' or jsonb_typeof(resolutions) is distinct from 'array' then raise exception 'Anexos ou resoluções inválidos'; end if;
select * into eq from public.equipment where id=e and active for update;
if not found then raise exception 'Equipamento indisponível'; end if;
select id into svc from public.service_types where name='Manutenção Corretiva' and active;
if svc is null then raise exception 'Serviço indisponível'; end if;
if exists(select 1 from public.visits where id=v and technician_id=a and equipment_id=e and service_type_id=svc and status='finalized') then return v; end if;
for x in select * from jsonb_to_recordset(files) as z(path text,kind text,mime text) loop
if x.path is null or x.kind is null or x.mime is null or x.kind not in ('photo','signature') or x.mime not in ('image/png','image/jpeg','image/webp') or x.path not like a::text||'/'||v::text||'/%' or not exists(select 1 from storage.objects where bucket_id='pcm-attachments' and name=x.path and metadata->>'mimetype'=x.mime) then raise exception 'Anexo inválido'; end if;
if x.kind='signature' then if sig is not null or x.mime<>'image/png' then raise exception 'Assinatura inválida'; end if; sig:=x.path; end if;
end loop;
insert into public.visits(id,equipment_id,client_id,technician_id,service_type_id,status,started_at,ended_at,initial_state,final_state,fault_description,description,pending_description,parts_used,parts_required,signature_path) values(v,e,eq.client_id,a,svc,'finalized',s,f,eq.operational_status,st,fault,work,notes,used,needed,sig);
update public.equipment set operational_status=st where id=e;
insert into public.attachments(visit_id,kind,storage_path,mime_type) select v,z.kind,z.path,z.mime from jsonb_to_recordset(files) z(path text,kind text,mime text);
for x in select * from jsonb_to_recordset(resolutions) z(pending_id uuid,solution text) loop perform pcm_private.resolve_pending(x.pending_id,v,x.solution); end loop;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(a,'visits',v,'insert',jsonb_build_object('equipment_id',e,'final_state',st,'kind','corrective'));
return v;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.finish_installation(v uuid, e uuid, s timestamp with time zone, f timestamp with time zone, operation text, work text, st text, notes text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid(); eq public.equipment%rowtype; svc uuid; d date; k uuid; pl uuid; cy uuid;
begin
if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito'; end if;
if v is null or s is null or f is null or f<=s or f>now()+interval '5 minutes' or operation is null or operation not in ('installation','dismantling') or coalesce(trim(work),'')='' then raise exception 'Dados inválidos'; end if;
if operation='installation' and (st is null or st not in ('running','running_pending','stopped') or (st<>'running' and coalesce(trim(notes),'')='')) then raise exception 'Condição inválida'; end if;
perform pg_advisory_xact_lock(90301);
select * into eq from public.equipment where id=e and active for update;
if not found or not exists(select 1 from public.equipment_types where id=eq.type_id and mobile) then raise exception 'Equipamento móvel indisponível'; end if;
select id into svc from public.service_types where name=case when operation='installation' then 'Instalação' else 'Desmontagem' end and active;
if svc is null then raise exception 'Tipo de serviço indisponível'; end if;
if exists(select 1 from public.visits where id=v and technician_id=a and equipment_id=e and service_type_id=svc and status='finalized') then return v; end if;
if exists(select 1 from public.visits where equipment_id=e and status='finalized' and ended_at>f) then raise exception 'Atendimento posterior existente'; end if;
if operation='installation' and eq.installation_status='installed' or operation='dismantling' and eq.installation_status='dismantled' then raise exception 'Estado de montagem incompatível'; end if;
d:=(f at time zone 'America/Sao_Paulo')::date;
if operation='dismantling' then
update public.scheduled_occurrences set status='cycle_closed' where status='open' and cycle_id in (select id from public.maintenance_cycles where equipment_id=e and ended_at is null);
update public.maintenance_cycles set ended_at=f,end_reason='Desmontagem' where equipment_id=e and ended_at is null;
update public.equipment set installation_status='dismantled',operational_status='unknown' where id=e;
else
if exists(select 1 from public.maintenance_cycles where equipment_id=e and ended_at is null) then raise exception 'Ciclo anterior ainda aberto'; end if;
update public.equipment set installation_status='installed',operational_status=st where id=e;
select id into k from public.contracts where equipment_id=e and client_id=eq.client_id and active and starts_on<=d and (ends_on is null or ends_on>=d);
select id into pl from public.plan_versions where type_id=eq.type_id and status='published' order by version desc limit 1;
if k is not null and pl is not null then
insert into public.maintenance_cycles(equipment_id,type_id,contract_id,plan_version_id,first_competence,trigger_kind,trigger_date) values(e,eq.type_id,k,pl,(date_trunc('month',d)+interval '1 month')::date,'installation',d) returning id into cy;
end if;
end if;
insert into public.visits(id,equipment_id,client_id,technician_id,service_type_id,status,started_at,ended_at,initial_state,final_state,description,pending_description) values(v,e,eq.client_id,a,svc,'finalized',s,f,eq.operational_status,case when operation='dismantling' then 'unknown' else st end,work,notes);
if operation='dismantling' then update public.downtime_events set ended_at=f,closing_visit_id=v where equipment_id=e and ended_at is null; end if;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(a,'visits',v,'insert',jsonb_build_object('operation',operation,'equipment_id',e,'cycle_id',cy));
return v;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.finish_installation_signed(v uuid, e uuid, s timestamp with time zone, f timestamp with time zone, operation text, work text, st text, notes text, expected_client uuid, sig text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid(); eq public.equipment%rowtype; svc uuid; d date; k uuid; pl uuid; cy uuid;
begin
if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito'; end if;
if v is null or s is null or f is null or f<=s or f>now()+interval '5 minutes' or operation is null or operation not in ('installation','dismantling') or coalesce(trim(work),'')='' then raise exception 'Dados inválidos'; end if;
if operation='installation' and coalesce(nullif(current_setting('pcm.service_status',true),''),'completed')='completed' and (st is null or st not in ('running','running_pending','stopped') or (st<>'running' and coalesce(trim(notes),'')='')) then raise exception 'Condição inválida'; end if;
perform pg_advisory_xact_lock(90301);
if pcm_private.check_visit_context(v,e,expected_client) then perform pcm_private.check_visit_times(v,e,s,f);end if;
select * into eq from public.equipment where id=e and active for update;
if not found or not exists(select 1 from public.equipment_types where id=eq.type_id and mobile) then raise exception 'Equipamento móvel indisponível'; end if;
select id into svc from public.service_types where name=case when operation='installation' then 'Instalação' else 'Desmontagem' end and active;
if svc is null then raise exception 'Tipo de serviço indisponível'; end if;
if exists(select 1 from public.visits where id=v and technician_id=a and equipment_id=e and service_type_id=svc and status='finalized') then
 if not exists(select 1 from public.visits where id=v and signature_path is not distinct from sig) then raise exception 'Assinatura divergente no reenvio';end if;
 return v;
end if;
if sig is not null and (sig not like a::text||'/'||v::text||'/%' or not exists(select 1 from storage.objects where bucket_id='pcm-attachments' and name=sig and metadata->>'mimetype'='image/png')) then raise exception 'Assinatura inválida';end if;
if exists(select 1 from public.visits where equipment_id=e and status='finalized' and ended_at>f) then raise exception 'Atendimento posterior existente'; end if;
if operation='installation' and eq.installation_status='installed' or operation='dismantling' and eq.installation_status='dismantled' then raise exception 'Estado de montagem incompatível'; end if;
d:=(f at time zone 'America/Sao_Paulo')::date;
if coalesce(nullif(current_setting('pcm.service_status',true),''),'completed')<>'completed' then null;
elsif operation='dismantling' then
update public.scheduled_occurrences set status='cycle_closed' where status='open' and cycle_id in (select id from public.maintenance_cycles where equipment_id=e and ended_at is null);
update public.maintenance_cycles set ended_at=f,end_reason='Desmontagem' where equipment_id=e and ended_at is null;
update public.equipment set installation_status='dismantled',operational_status='unknown' where id=e;
else
update public.scheduled_occurrences set status='cycle_closed' where status='open' and cycle_id in (select id from public.maintenance_cycles where equipment_id=e and ended_at is null); update public.maintenance_cycles set ended_at=f,end_reason='Nova montagem' where equipment_id=e and ended_at is null;
update public.equipment set installation_status='installed',operational_status=st where id=e;
select id into k from public.contracts where equipment_id=e and client_id=eq.client_id and active and starts_on<=d and (ends_on is null or ends_on>=d);
select id into pl from public.plan_versions where type_id=eq.type_id and status='published' order by version desc limit 1;
if k is not null and pl is not null then
insert into public.maintenance_cycles(equipment_id,type_id,contract_id,plan_version_id,first_competence,trigger_kind,trigger_date) values(e,eq.type_id,k,pl,(date_trunc('month',d)+interval '1 month')::date,'installation',d) returning id into cy;
end if;
end if;
insert into public.visits(id,equipment_id,client_id,technician_id,service_type_id,status,started_at,ended_at,initial_state,final_state,description,pending_description,signature_path) values(v,e,eq.client_id,a,svc,'finalized',s,f,eq.operational_status,case when operation='dismantling' then 'unknown' else st end,work,notes,sig);
if sig is not null then insert into public.attachments(visit_id,kind,storage_path,mime_type) values(v,'signature',sig,'image/png');end if;
if operation='dismantling' and coalesce(nullif(current_setting('pcm.service_status',true),''),'completed')='completed' then update public.downtime_events set ended_at=f,closing_visit_id=v where equipment_id=e and ended_at is null; end if;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(a,'visits',v,'insert',jsonb_build_object('operation',operation,'equipment_id',e,'cycle_id',cy));
return v;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.finish_other(v uuid, e uuid, s timestamp with time zone, f timestamp with time zone, st text, fault text, work text, notes text, used text, needed text, files jsonb, resolutions jsonb, expected_client uuid, service uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid(); eq public.equipment%rowtype; svc uuid; x record; sig text;
begin
if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito'; end if;
if v is null or s is null or f is null or f<=s or f>now()+interval '5 minutes' or st is null or st not in ('running','running_pending','stopped') or coalesce(trim(work),'')='' or ((st<>'running' or coalesce(trim(needed),'')<>'') and coalesce(trim(notes),'')='') then raise exception 'Dados inválidos'; end if;
if jsonb_typeof(files) is distinct from 'array' or jsonb_typeof(resolutions) is distinct from 'array' then raise exception 'Anexos ou resoluções inválidos'; end if;
select * into eq from public.equipment where id=e and active for update;
if not found then raise exception 'Equipamento indisponível'; end if;
select id into svc from public.service_types where id=service and name not in ('Manutenção Preventiva mensal','Manutenção Corretiva','Instalação','Desmontagem') and active;
if svc is null then raise exception 'Serviço indisponível'; end if;
if exists(select 1 from public.visits where id=v and technician_id=a and equipment_id=e and client_id=expected_client and service_type_id=svc and status='finalized') then return v; end if;
perform pcm_private.check_visit_context(v,e,expected_client);
if exists(select 1 from public.service_types where id=svc and name='Ascensão') and (eq.installation_status<>'installed' or not exists(select 1 from public.equipment_types where id=eq.type_id and mobile)) then raise exception 'Pendência: ascensão exige equipamento móvel instalado.';end if;
for x in select * from jsonb_to_recordset(files) as z(path text,kind text,mime text) loop
if x.path is null or x.kind is null or x.mime is null or x.kind not in ('photo','signature') or x.mime not in ('image/png','image/jpeg','image/webp') or x.path not like a::text||'/'||v::text||'/%' or not exists(select 1 from storage.objects where bucket_id='pcm-attachments' and name=x.path and metadata->>'mimetype'=x.mime) then raise exception 'Anexo inválido'; end if;
if x.kind='signature' then if sig is not null or x.mime<>'image/png' then raise exception 'Assinatura inválida'; end if; sig:=x.path; end if;
end loop;
insert into public.visits(id,equipment_id,client_id,technician_id,service_type_id,status,started_at,ended_at,initial_state,final_state,fault_description,description,pending_description,parts_used,parts_required,signature_path) values(v,e,eq.client_id,a,svc,'finalized',s,f,eq.operational_status,st,fault,work,notes,used,needed,sig);
update public.equipment set operational_status=st where id=e;
insert into public.attachments(visit_id,kind,storage_path,mime_type) select v,z.kind,z.path,z.mime from jsonb_to_recordset(files) z(path text,kind text,mime text);
for x in select * from jsonb_to_recordset(resolutions) z(pending_id uuid,solution text) loop perform pcm_private.resolve_pending(x.pending_id,v,x.solution); end loop;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(a,'visits',v,'insert',jsonb_build_object('equipment_id',e,'final_state',st,'kind','other','service_type_id',svc));
return v;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.finish_requested(p_request uuid, p_rpc text, p_args jsonb, p_book_signed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.launch_requests%rowtype; v uuid; wanted uuid; a uuid:=auth.uid(); actual public.visits%rowtype; c uuid; s timestamptz; f timestamptz;
begin
 if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito ao técnico destinatário';end if;
 select * into r from public.launch_requests where id=p_request and technician_id=a for update;
 if not found then raise exception 'Pendência: solicitação indisponível para este técnico';end if;
 wanted:=coalesce(p_args->>'v',p_args->>'p_visit')::uuid;
 if r.status='completed' and r.visit_id=wanted then return wanted;end if;
 if r.status<>'pending' then raise exception 'Pendência: solicitação já encerrada ou cancelada. Consulte a gestão.';end if;
 c:=(p_args->>'expected_client')::uuid;
 s:=coalesce(p_args->>'s',p_args->>'p_start')::timestamptz;
 f:=coalesce(p_args->>'f',p_args->>'p_end')::timestamptz;
 if c is distinct from r.client_id or s is null or f is null or r.service_date not between (s at time zone 'America/Sao_Paulo')::date and ((f-interval '1 microsecond') at time zone 'America/Sao_Paulo')::date then raise exception 'Pendência: cliente ou data não corresponde ao aviso. Consulte a gestão para corrigir a solicitação.';end if;
 if exists(select 1 from public.launch_requests where visit_id=wanted and id<>p_request) then raise exception 'Pendência: atendimento já vinculado a outra solicitação';end if;
 v:=public.pcm_finish_documented(p_rpc,p_args,p_book_signed);
 select * into actual from public.visits where id=v and technician_id=a and client_id=r.client_id and status='finalized';
 if not found or v is distinct from wanted or r.service_date not between (actual.started_at at time zone 'America/Sao_Paulo')::date and ((actual.ended_at-interval '1 microsecond') at time zone 'America/Sao_Paulo')::date then raise exception 'Pendência: atendimento não corresponde à solicitação';end if;
 update public.launch_requests set status='completed',visit_id=v,completed_at=now() where id=r.id;
 insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(a,'launch_requests',r.id,'update',jsonb_build_object('status','completed','visit_id',v));
 return v;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.finish_signed(p_visit uuid, p_equipment uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_state text, p_description text, p_answers jsonb, p_parts_used text, p_parts_required text, p_resolutions jsonb, p_signature text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid; existing text;
begin
if auth.uid() is null then raise exception 'Acesso restrito'; end if;
if p_signature is not null and (p_signature not like auth.uid()::text||'/'||p_visit::text||'/signature-%' or not exists(select 1 from storage.objects where bucket_id='pcm-attachments' and name=p_signature and metadata->>'mimetype'='image/png')) then raise exception 'Assinatura indisponível'; end if;
v:=pcm_private.finish_with_resolutions(p_visit,p_equipment,p_start,p_end,p_state,p_description,p_answers,p_parts_used,p_parts_required,p_resolutions);
select signature_path into existing from public.visits where id=v for update;
if existing is not null and existing is distinct from p_signature then raise exception 'Assinatura já registrada'; end if;
if p_signature is not null and existing is null then
insert into public.attachments(visit_id,kind,storage_path,mime_type) values(v,'signature',p_signature,'image/png');
update public.visits set signature_path=p_signature where id=v;
end if;
return v;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.finish_with_resolutions(p_visit uuid, p_equipment uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_state text, p_description text, p_answers jsonb, p_parts_used text, p_parts_required text, p_resolutions jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid; x record;
begin
if jsonb_typeof(p_resolutions) is distinct from 'array' then raise exception 'Resoluções inválidas'; end if;
v:=pcm_private.pcm_finish_preventive(p_visit,p_equipment,p_start,p_end,p_state,p_description,p_answers,p_parts_used,p_parts_required);
for x in select * from jsonb_to_recordset(p_resolutions) as a(pending_id uuid,solution text) loop
perform pcm_private.resolve_pending(x.pending_id,v,x.solution);
end loop;
return v;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.guard_classification()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$ begin
if old.type_id is distinct from new.type_id and exists(select 1 from public.maintenance_cycles where equipment_id=old.id and ended_at is null) then raise exception 'Encerre o ciclo ativo antes de alterar a categoria'; end if; return new; end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.guard_plan()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$ begin
if old.status<>'draft' then raise exception 'Plano publicado é imutável'; end if;
if new.status='published' and not exists(select 1 from public.plan_items where plan_version_id=new.id) then raise exception 'Inclua atividades antes de publicar'; end if;
return new; end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.guard_simulation_visit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare test_equipment boolean;test_actor boolean;
begin
 if new.status<>'finalized' then return new;end if;
 select (auvo_id like 'PCM-TEST-%') into test_equipment from public.equipment where id=new.equipment_id;
 test_actor:=new.technician_id in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002');
 if test_equipment is distinct from test_actor then raise exception 'Pendência: conta de homologação deve usar equipamento fictício; conta real deve usar equipamento real.';end if;
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.guard_visit_times()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin if new.status='finalized' then if auth.uid() is distinct from new.technician_id then raise exception 'Responsável pelo atendimento incompatível'; end if; perform pcm_private.check_visit_times(new.id,new.equipment_id,new.started_at,new.ended_at); end if;return new;end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.has_later(p_equipment uuid, p_visit uuid, p_end timestamp with time zone)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.visits where equipment_id=p_equipment and id<>p_visit and status='finalized' and ended_at>p_end) $function$
;
CREATE OR REPLACE FUNCTION pcm_private.integrity_report()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
return jsonb_build_object('checked_at',now(),'visits',(select count(*) from public.visits where status='finalized'),'attachments',(select count(*) from public.attachments),'missing_objects',(select count(*) from public.attachments a where not exists(select 1 from storage.objects o where o.bucket_id='pcm-attachments' and o.name=a.storage_path)),'missing_signature_links',(select count(*) from public.visits v where v.signature_path is not null and not exists(select 1 from public.attachments a where a.visit_id=v.id and a.kind='signature' and a.storage_path=v.signature_path)),'public_bucket',(select public from storage.buckets where id='pcm-attachments'),'rls_disabled',(select coalesce(jsonb_agg(c.relname),'[]') from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity),'mismatched_open_cycles',(select count(*) from public.maintenance_cycles c join public.equipment e on e.id=c.equipment_id where c.ended_at is null and e.installation_status='dismantled'),'auvo_enabled',(select enabled from public.auvo_delivery_settings where singleton));
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin') $function$
;
CREATE OR REPLACE FUNCTION pcm_private.lock_own_visit(p_visit uuid)
 RETURNS visits
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid(); v public.visits%rowtype; adm boolean;
begin
 select role='admin' into adm from public.profiles where id=a and active and role in ('admin','technician');
 if adm is null then raise exception 'Acesso restrito'; end if;
 perform pg_advisory_xact_lock(90301);
 select * into v from public.visits where id=p_visit and status='finalized' for update;
 if not found then raise exception 'Atendimento não localizado'; end if;
 if not adm and v.technician_id<>a then raise exception 'Você só pode alterar os seus próprios atendimentos'; end if;
 if exists(select 1 from public.integration_outbox where visit_id=v.id and status='processing' and claimed_at>now()-interval '10 minutes') then
  raise exception 'O atendimento está sendo enviado pela integração. Aguarde um minuto e tente novamente.'; end if;
 return v;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.mark_client_dirty()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if (select auth.uid()) is null then return new; end if;
 if tg_op='INSERT' then new.auvo_dirty:=true; new.auvo_error:=null;
 elsif (new.name,new.tax_document,new.address,new.postal_code,new.city,new.state,new.phone,new.email,new.active) is distinct from (old.name,old.tax_document,old.address,old.postal_code,old.city,old.state,old.phone,old.email,old.active) then new.auvo_dirty:=true; new.auvo_error:=null; end if;
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.mark_equipment_dirty()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if (select auth.uid()) is null then return new; end if;
 if tg_op='INSERT' then new.auvo_dirty:=true; new.auvo_error:=null;
 elsif (new.name,new.manufacturer_model,new.asset_code,new.client_id,new.installation_status,new.active) is distinct from (old.name,old.manufacturer_model,old.asset_code,old.client_id,old.installation_status,old.active) then new.auvo_dirty:=true; new.auvo_error:=null; end if;
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.pcm_finish_preventive(p_visit uuid, p_equipment uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_state text, p_description text, p_answers jsonb, p_parts_used text, p_parts_required text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); eq public.equipment%rowtype; cy public.maintenance_cycles%rowtype; svc uuid; month date; n int; 
begin
if actor is null or not exists(select 1 from public.profiles where id=actor and active and role in ('admin','technician')) then raise exception 'Acesso restrito'; end if;
if p_visit is null or p_start is null or p_end is null or p_end<=p_start or p_end>now()+interval '5 minutes' or p_state is null or p_state not in ('running','running_pending','stopped') then raise exception 'Horários ou condição inválidos'; end if;
if (p_state<>'running' or coalesce(btrim(p_parts_required),'')<>'') and coalesce(btrim(p_description),'')='' then raise exception 'Descreva a condição do equipamento'; end if;
select * into eq from public.equipment where id=p_equipment and active for update;
if not found then raise exception 'Equipamento indisponível'; end if;
if exists(select 1 from public.visits where id=p_visit and technician_id=actor and equipment_id=p_equipment and status='finalized') then return p_visit; end if;
select * into cy from public.maintenance_cycles where equipment_id=eq.id and ended_at is null for update;
if not found then raise exception 'Ciclo indisponível'; end if;
if not exists(select 1 from public.contracts where id=cy.contract_id and active and starts_on<= (p_end at time zone 'America/Sao_Paulo')::date and (ends_on is null or ends_on >= (p_end at time zone 'America/Sao_Paulo')::date)) then raise exception 'Contrato indisponível'; end if;
month:=date_trunc('month',p_end at time zone 'America/Sao_Paulo')::date;
select id into svc from public.service_types where name='Manutenção Preventiva mensal' and active;
if svc is null then raise exception 'Tipo de serviço indisponível'; end if;
if jsonb_typeof(p_answers) is distinct from 'array' then raise exception 'Checklist inválido'; end if;
select count(distinct item_id) into n from public.scheduled_occurrences where cycle_id=cy.id and status='open' and competence<=month;
if n=0 or jsonb_array_length(p_answers)<>n then raise exception 'Checklist alterado. Atualize antes de finalizar'; end if;
if exists(select 1 from jsonb_to_recordset(p_answers) a(item_id uuid,done boolean,reason text) where a.done is null or (not a.done and coalesce(btrim(a.reason),'')='') or not exists(select 1 from public.scheduled_occurrences o where o.item_id=a.item_id and o.cycle_id=cy.id and o.status='open' and o.competence<=month)) or (select count(distinct item_id) from jsonb_to_recordset(p_answers) a(item_id uuid))<>n then raise exception 'Respostas inválidas'; end if;
insert into public.visits(id,equipment_id,client_id,technician_id,service_type_id,cycle_id,competence,status,started_at,ended_at,initial_state,final_state,description,pending_description,parts_used,parts_required) values(p_visit,eq.id,eq.client_id,actor,svc,cy.id,month,'finalized',p_start,p_end,eq.operational_status,p_state,p_description,case when p_state<>'running' or coalesce(btrim(p_parts_required),'')<>'' then p_description end,nullif(btrim(p_parts_used),''),nullif(btrim(p_parts_required),''));
insert into public.visit_item_results(visit_id,occurrence_id,cycle_id,result,reason) select p_visit,o.id,cy.id,case when a.done then 'done' else 'not_done' end,case when not a.done then a.reason end from public.scheduled_occurrences o join jsonb_to_recordset(p_answers) a(item_id uuid,done boolean,reason text) on a.item_id=o.item_id where o.cycle_id=cy.id and o.status='open' and o.competence<=month;
update public.scheduled_occurrences o set status='completed',completed_at=p_end,completed_visit_id=p_visit from jsonb_to_recordset(p_answers) a(item_id uuid,done boolean) where o.cycle_id=cy.id and o.item_id=a.item_id and a.done and o.status='open' and o.competence<=month;
update public.equipment set operational_status=p_state where id=eq.id;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(actor,'visits',p_visit,'insert',jsonb_build_object('equipment_id',eq.id,'final_state',p_state));
return p_visit;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.preventive_sync()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare today date:=(now() at time zone 'America/Sao_Paulo')::date; month date; t record; p uuid;
begin
 month:=date_trunc('month',today)::date;
 perform pg_advisory_xact_lock(90301);
 -- encerra contratos de equipamento desvinculado, transferido, desmontado, inativo ou em montagem/desmontagem
 update public.contracts c set active=false,ends_on=greatest(c.starts_on,today)
 from public.equipment e where e.id=c.equipment_id and c.active
  and (not e.active or e.client_id is distinct from c.client_id or e.installation_status not in ('installed','unknown') or pcm_private.equipment_busy(e.id));
 update public.scheduled_occurrences o set status='cycle_closed' from public.maintenance_cycles x join public.contracts c on c.id=x.contract_id
  where o.cycle_id=x.id and o.status='open' and x.ended_at is null and not c.active;
 update public.maintenance_cycles x set ended_at=now(),end_reason='Contrato encerrado' from public.contracts c
  where c.id=x.contract_id and x.ended_at is null and not c.active;
 -- contrato automático para equipamento vinculado a cliente
 insert into public.contracts(equipment_id,client_id,starts_on,active)
 select e.id,e.client_id,case when exists(select 1 from public.visits v join public.service_types s on s.id=v.service_type_id where v.equipment_id=e.id and v.status='finalized' and v.service_status='completed' and s.name='Instalação' and v.ended_at>=month) then (month+interval '1 month')::date else month end,true
 from public.equipment e join public.clients k on k.id=e.client_id and k.active
 where e.active and e.installation_status in ('installed','unknown') and not pcm_private.equipment_busy(e.id)
  and not exists(select 1 from public.contracts c where c.equipment_id=e.id and c.active);
 -- plano mensal simples para categorias sem plano publicado
 for t in select distinct e.type_id from public.equipment e join public.contracts c on c.equipment_id=e.id and c.active
   where not exists(select 1 from public.plan_versions v where v.type_id=e.type_id and v.status='published') loop
  insert into public.plan_versions(type_id,version,title,source_reference)
   values(t.type_id,(select coalesce(max(version),0)+1 from public.plan_versions where type_id=t.type_id),'Manutenção preventiva mensal','Definido pela gestão em 21/12/2026') returning id into p;
  insert into public.plan_items(plan_version_id,code,subsystem,description,interval_months,acceptance_criteria,sort_order)
   values(p,'1','Geral','Manutenção preventiva mensal',1,'Preventiva realizada',1);
  update public.plan_versions set status='published' where id=p;
 end loop;
 insert into public.maintenance_cycles(equipment_id,type_id,contract_id,plan_version_id,first_competence,trigger_kind,trigger_date)
 select e.id,e.type_id,c.id,v.id,date_trunc('month',c.starts_on)::date,'new_contract',c.starts_on
 from public.contracts c join public.equipment e on e.id=c.equipment_id and e.client_id=c.client_id
 join lateral (select id from public.plan_versions where type_id=e.type_id and status='published' order by version desc limit 1) v on true
 where c.active and c.starts_on<=today and (c.ends_on is null or c.ends_on>=today) and e.active
  and not exists(select 1 from public.maintenance_cycles x where x.equipment_id=e.id and x.ended_at is null)
  and not exists(select 1 from public.maintenance_cycles x where x.contract_id=c.id)
 on conflict do nothing;
 insert into public.scheduled_occurrences(cycle_id,plan_version_id,item_id,competence)
 select x.id,x.plan_version_id,i.id,g.month::date
 from public.maintenance_cycles x join public.contracts c on c.id=x.contract_id
 join public.plan_items i on i.plan_version_id=x.plan_version_id
 cross join lateral generate_series(x.first_competence::timestamp + make_interval(months=>i.interval_months-1),least(month,coalesce(c.ends_on,today)),make_interval(months=>i.interval_months)) g(month)
 where x.ended_at is null and c.active and (c.ends_on is null or c.ends_on>=today)
  and not exists(select 1 from public.scheduled_occurrences o join public.maintenance_cycles y on y.id=o.cycle_id
   where y.equipment_id=x.equipment_id and y.id<>x.id and o.competence=g.month::date and o.status='completed')
 on conflict do nothing;
 update public.scheduled_occurrences o set status='completed',completed_at=h.at,completed_historical_id=h.id
 from public.maintenance_cycles x, lateral (
   select a.id,coalesce(a.ended_at,a.started_at,(a.attendance_date+time '12:00') at time zone 'America/Sao_Paulo') as at
   from public.historical_attendances a
   join public.historical_attendance_equipment he on he.attendance_id=a.id and he.equipment_id=x.equipment_id
   join public.historical_attendance_activities ac on ac.attendance_id=a.id
   join public.service_types s on s.id=ac.service_type_id and s.name='Manutenção Preventiva mensal'
   where date_trunc('month',a.attendance_date)=date_trunc('month',month)
   order by a.attendance_date desc limit 1) h
 where o.cycle_id=x.id and o.status='open' and o.competence=month and x.ended_at is null;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.preventive_sync_trigger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin perform pcm_private.preventive_sync(); return null; end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.queue_auvo_visit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if new.status<>'finalized' or new.technician_id in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002') or exists(select 1 from public.equipment where id=new.equipment_id and auvo_id like 'PCM-TEST-%') or exists(select 1 from public.clients where id=new.client_id and auvo_id like 'PCM-TEST-%') then return new;end if;
insert into public.integration_outbox(visit_id,external_id,desired_revision) values(new.id,'MOVE-PCM-'||new.id::text,new.revision) on conflict(visit_id) do nothing;
return new;end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.record_failure_classification(p_visit uuid, p_data jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare sub text:=p_data->>'subsystem'; comp text:=upper(btrim(p_data->>'component'));
begin
if not exists(select 1 from public.visits v join public.service_types s on s.id=v.service_type_id join public.profiles p on p.id=v.technician_id where v.id=p_visit and v.status='finalized' and v.technician_id=auth.uid() and p.active and s.name='Manutenção Corretiva') then raise exception 'Classificação inválida';end if;
if sub is null or sub not in ('Elétrico','Mecânico','Estrutural','Operação','Segurança','Outros','Não identificado') or coalesce(length(comp),0) not between 1 and 120 then raise exception 'Informe subsistema e componente, ou Não identificado';end if;
insert into public.failure_classifications(visit_id,original_subsystem,original_component,subsystem,component) values(p_visit,sub,comp,sub,comp) on conflict(visit_id) do nothing;
if not exists(select 1 from public.failure_classifications where visit_id=p_visit and original_subsystem=sub and original_component=comp) then raise exception 'Classificação divergente no reenvio';end if;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.record_initial_equipment_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin if new.client_id is not null then insert into public.equipment_client_history(equipment_id,client_id,valid_from) values(new.id,new.client_id,now()); end if; return new; end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.record_visit_book(p_visit uuid, p_signed boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if p_signed is null or not exists(select 1 from public.visits v join public.profiles p on p.id=v.technician_id where v.id=p_visit and v.status='finalized' and v.technician_id=auth.uid() and p.active) then raise exception 'Confirmação do livro inválida';end if;
insert into public.visit_book_records(visit_id,signed) values(p_visit,p_signed) on conflict(visit_id) do nothing;
if not exists(select 1 from public.visit_book_records where visit_id=p_visit and signed=p_signed) then raise exception 'Confirmação do livro já registrada com outro valor';end if;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.refresh_equipment_state(p uuid, fallback text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 update public.equipment e set operational_status=coalesce(
  (select x.final_state from public.visits x where x.equipment_id=e.id and x.status='finalized' and x.final_state in ('running','running_pending','stopped') order by x.ended_at desc limit 1),
  fallback,e.operational_status) where e.id=p $function$
;
CREATE OR REPLACE FUNCTION pcm_private.regularize_equipment(p_equipment uuid, p_expected_client uuid, p_client uuid, p_installation text, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.equipment%rowtype; after_row public.equipment%rowtype; mobile boolean; stamp timestamptz:=clock_timestamp();
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
if coalesce(length(btrim(p_reason)),0) not between 1 and 2000 then raise exception 'Justificativa obrigatória';end if;
perform pg_advisory_xact_lock(90301);
perform pg_advisory_xact_lock(hashtextextended(p_equipment::text,0));
select * into e from public.equipment where id=p_equipment and active for update;
if not found or e.client_id is distinct from p_expected_client then raise exception 'Cadastro alterado ou indisponível. Atualize.';end if;
select t.mobile into mobile from public.equipment_types t where t.id=e.type_id;
if p_installation not in ('unknown','installed','dismantled') or p_installation is null then raise exception 'Situação de instalação inválida';end if;
if p_installation is distinct from e.installation_status and (e.installation_status<>'unknown' or exists(select 1 from public.visits where equipment_id=e.id and status='finalized') or exists(select 1 from public.maintenance_cycles where equipment_id=e.id)) then raise exception 'Regularização inicial somente sem histórico técnico ou ciclos. Use montagem/desmontagem para mudanças posteriores.';end if;
if p_installation='dismantled' and not mobile then raise exception 'Categoria não móvel';end if;
if p_client is distinct from e.client_id then
 if not mobile or p_installation<>'dismantled' or e.installation_status<>'dismantled' then raise exception 'Transferência somente de equipamento móvel já desmontado';end if;
 if exists(select 1 from public.downtime_events where equipment_id=e.id and ended_at is null) then raise exception 'Encerre a indisponibilidade antes da transferência';end if;
 if not exists(select 1 from public.clients where id=p_client and active) then raise exception 'Cliente indisponível';end if;
 update public.equipment_client_history set valid_until=stamp where equipment_id=e.id and valid_until is null;
 insert into public.equipment_client_history(equipment_id,client_id,valid_from) values(e.id,p_client,stamp);
end if;
update public.equipment set client_id=p_client,installation_status=p_installation where id=e.id returning * into after_row;
insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values,reason) values(auth.uid(),'equipment',e.id,'update',to_jsonb(e),to_jsonb(after_row),p_reason);
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.resolve_book(p_visit uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
if coalesce(length(btrim(p_reason)),0) not between 1 and 2000 then raise exception 'Informe a evidência da regularização';end if;
update public.visit_book_records set resolved_at=now(),resolved_by=auth.uid(),resolution=btrim(p_reason) where visit_id=p_visit and not signed and resolved_at is null;
if not found then raise exception 'Pendência documental indisponível';end if;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values,reason) values(auth.uid(),'visit_book_records',p_visit,'update',jsonb_build_object('resolved',true),p_reason);
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.resolve_pending(p_pending uuid, p_visit uuid, p_solution text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); v public.visits%rowtype; q public.technical_pending%rowtype;
begin
if actor is null or not exists(select 1 from public.profiles where id=actor and active and role in ('admin','technician')) then raise exception 'Acesso restrito'; end if;
if coalesce(btrim(p_solution),'')='' then raise exception 'Descreva a solução'; end if;
select * into v from public.visits where id=p_visit and status='finalized' and technician_id=actor;
if not found then raise exception 'Atendimento próprio finalizado obrigatório'; end if;
select * into q from public.technical_pending where id=p_pending for update;
if not found or q.equipment_id<>v.equipment_id or q.origin_visit_id=v.id or q.opened_at>v.ended_at then raise exception 'Pendência incompatível'; end if;
if q.status='resolved' then if q.resolved_visit_id=v.id and q.resolution_description=btrim(p_solution) then return; end if; raise exception 'Pendência já resolvida'; end if;
update public.technical_pending set status='resolved',resolved_visit_id=v.id,resolved_at=v.ended_at,resolution_description=btrim(p_solution) where id=q.id;
insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values) values(actor,'technical_pending',q.id,'update',to_jsonb(q),jsonb_build_object('status','resolved','resolved_visit_id',v.id,'resolution_description',btrim(p_solution)));
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.review_failure(p_visit uuid, p_subsystem text, p_component text, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare oldrow jsonb; comp text:=upper(btrim(p_component));
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
if p_subsystem is null or p_subsystem not in ('Elétrico','Mecânico','Estrutural','Operação','Segurança','Outros','Não identificado') or coalesce(length(comp),0) not between 1 and 120 or coalesce(length(btrim(p_reason)),0) not between 1 and 2000 then raise exception 'Informe classificação e justificativa';end if;
select to_jsonb(f) into oldrow from public.failure_classifications f where visit_id=p_visit for update;
if not found then raise exception 'Classificação técnica não registrada';end if;
update public.failure_classifications set subsystem=p_subsystem,component=comp,reviewed_at=now(),reviewed_by=auth.uid(),review_reason=btrim(p_reason) where visit_id=p_visit;
insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values,reason) values(auth.uid(),'failure_classifications',p_visit,'update',oldrow,(select to_jsonb(f) from public.failure_classifications f where visit_id=p_visit),p_reason);
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.save_maintenance_case(p_id uuid, p_equipment uuid, p_reference text, p_received timestamp with time zone, p_subsystem text, p_failure text, p_response integer, p_resolution integer, p_visits uuid[], p_resolved uuid, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare x uuid; oldrow jsonb; old_links uuid[]; n int; latest timestamptz;
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
if p_received is null or p_received>now() or coalesce(length(btrim(p_reason)),0) not between 1 and 2000 or coalesce(length(btrim(p_reference)),0) not between 1 and 120 or coalesce(length(btrim(p_failure)),0) not between 1 and 120 or p_visits is null or cardinality(p_visits)>1000 then raise exception 'Dados do chamado inválidos';end if;
perform pg_advisory_xact_lock(92001);
if not exists(select 1 from public.equipment where id=p_equipment and active) then raise exception 'Equipamento indisponível';end if;
select count(*),max(v.ended_at) into n,latest from public.visits v join public.service_types s on s.id=v.service_type_id where v.id=any(p_visits) and v.equipment_id=p_equipment and v.status='finalized' and s.name='Manutenção Corretiva' and v.started_at>=p_received;
if n<>cardinality(p_visits) then raise exception 'Atendimento inválido, repetido, anterior ao chamado ou de outro equipamento';end if;
if p_resolved is not null and not exists(select 1 from public.visits where id=p_resolved and id=any(p_visits) and final_state='running' and ended_at=latest) then raise exception 'Resolução exige o último atendimento vinculado com condição Funcionando';end if;
if exists(select 1 from public.maintenance_case_visits where visit_id=any(p_visits) and case_id is distinct from p_id) then raise exception 'Atendimento já vinculado a outro chamado';end if;
if p_id is not null then
 select to_jsonb(c) into oldrow from public.maintenance_cases c where id=p_id and equipment_id=p_equipment for update;
 if not found then raise exception 'Chamado indisponível';end if;
 select coalesce(array_agg(visit_id),'{}') into old_links from public.maintenance_case_visits where case_id=p_id;
 update public.maintenance_cases set reference=btrim(p_reference),received_at=p_received,subsystem=p_subsystem,failure_code=btrim(p_failure),response_target_minutes=p_response,resolution_target_minutes=p_resolution,resolved_visit_id=p_resolved,updated_at=now() where id=p_id returning id into x;
else
 insert into public.maintenance_cases(equipment_id,reference,received_at,subsystem,failure_code,response_target_minutes,resolution_target_minutes,resolved_visit_id,created_by) values(p_equipment,btrim(p_reference),p_received,p_subsystem,btrim(p_failure),p_response,p_resolution,p_resolved,auth.uid()) returning id into x;
end if;
delete from public.maintenance_case_visits where case_id=x;
insert into public.maintenance_case_visits(case_id,visit_id) select x,unnest(p_visits);
insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values,reason) values(auth.uid(),'maintenance_cases',x,case when p_id is null then 'insert' else 'update' end,jsonb_build_object('case',oldrow,'visits',old_links),jsonb_build_object('case',(select to_jsonb(c) from public.maintenance_cases c where id=x),'visits',p_visits),p_reason);
return x;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.save_os_review(p_visit uuid, p_revision integer, p_review_no integer, p_data jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.visits%rowtype;n integer;clean jsonb;
begin
if not pcm_private.is_admin() then raise exception 'Emissão de OS restrita à gestão';end if;
select * into v from public.visits where id=p_visit and status='finalized' for update;
if not found or v.revision<>p_revision then raise exception 'Atendimento alterado; atualize antes de revisar';end if;
select coalesce(max(review_no),0) into n from public.visit_os_reviews where visit_id=p_visit;
if n<>p_review_no then raise exception 'Outra revisão foi gravada; atualize a OS';end if;
if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>24000 then raise exception 'Dados complementares inválidos';end if;
if coalesce(p_data->>'safety','') not in ('not_evaluated','safe','restricted','unsafe') then raise exception 'Conclusão de segurança inválida';end if;
if p_data->>'safety'<>'not_evaluated' and (coalesce(btrim(p_data->>'safety_notes'),'')='' or coalesce(btrim(p_data->>'evaluator'),'')='') then raise exception 'Informe o profissional responsável e o fundamento da avaliação';end if;
if p_data->>'safety'='unsafe' and v.final_state in ('running','running_pending') then raise exception 'Condição de segurança incompatível com equipamento registrado em operação; regularize o atendimento antes de emitir';end if;
if p_data->>'safety' in ('safe','restricted') and v.final_state='unknown' then raise exception 'Não há condição operacional registrada para fundamentar liberação';end if;
select jsonb_object_agg(k,coalesce(p_data->>k,'')) into clean from unnest(array['provider_cnpj','client_cnpj','location','serial','rt','crea','art','evaluator','safety','safety_notes','signer','signer_role','tests','restrictions']) k;
insert into public.visit_os_reviews(visit_id,review_no,visit_revision,reviewed_by,data) values(p_visit,n+1,p_revision,auth.uid(),clean);
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values,reason) values(auth.uid(),'visit_os_reviews',p_visit,'insert',jsonb_build_object('review_no',n+1,'visit_revision',p_revision),'Complementação documental da OS');
return n+1;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.save_plan(p_type uuid, p_title text, p_source text, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p uuid; n integer; y uuid; x public.maintenance_cycles%rowtype; month date:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date;
begin
 if p_title is null or btrim(p_title)='' or jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Plano inválido'; end if;
 if jsonb_array_length(p_items) not between 1 and 2000 then raise exception 'Quantidade inválida de atividades'; end if;
 if exists(select 1 from jsonb_to_recordset(p_items) as a(code text,description text,interval_months integer) where coalesce(btrim(code),'')='' or coalesce(btrim(description),'')='' or interval_months is null or interval_months<1 or interval_months>120) then raise exception 'Atividade inválida'; end if;
 if (select count(distinct btrim(a.code)) from jsonb_to_recordset(p_items) as a(code text))<>jsonb_array_length(p_items) then raise exception 'Códigos duplicados'; end if;
 if not exists(select 1 from jsonb_to_recordset(p_items) as a(interval_months integer) where a.interval_months=1) then raise exception 'O plano precisa de ao menos uma atividade mensal'; end if;
 perform pg_advisory_xact_lock(90301);
 perform pcm_private.preventive_sync();
 select coalesce(max(version),0)+1 into n from public.plan_versions where type_id=p_type;
 insert into public.plan_versions(type_id,version,title,source_reference) values(p_type,n,btrim(p_title),p_source) returning id into p;
 insert into public.plan_items(plan_version_id,code,description,interval_months,subsystem,acceptance_criteria,sort_order)
 select p,btrim(a->>'code'),btrim(a->>'description'),(a->>'interval_months')::integer,a->>'subsystem',a->>'acceptance_criteria',ord::integer from jsonb_array_elements(p_items) with ordinality t(a,ord);
 update public.plan_versions set status='published' where id=p;
 for x in select * from public.maintenance_cycles where type_id=p_type and ended_at is null loop
  update public.maintenance_cycles set ended_at=now(),end_reason='Plano atualizado' where id=x.id;
  insert into public.maintenance_cycles(equipment_id,type_id,contract_id,plan_version_id,first_competence,trigger_kind,trigger_date)
   values(x.equipment_id,x.type_id,x.contract_id,p,x.first_competence,x.trigger_kind,x.trigger_date) returning id into y;
  -- cada atividade entra no mês conforme o cronograma do próprio equipamento (mês 1 = início do ciclo)
  insert into public.scheduled_occurrences(cycle_id,plan_version_id,item_id,competence)
   select y,p,ni.id,m.competence from (select distinct competence from public.scheduled_occurrences where cycle_id=x.id and status='open') m
   join public.plan_items ni on ni.plan_version_id=p
   where ((extract(year from age(m.competence,x.first_competence))*12+extract(month from age(m.competence,x.first_competence)))::int+1)%ni.interval_months=0
   on conflict do nothing;
  update public.scheduled_occurrences set status='cycle_closed' where cycle_id=x.id and status='open';
 end loop;
 perform pcm_private.preventive_sync();
 return jsonb_build_object('plan',p,'equipment',(select count(*) from public.maintenance_cycles where plan_version_id=p and ended_at is null));
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.set_auvo_mapping(p_profile uuid, p_auvo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare before_row public.profiles%rowtype;
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito';end if;
if p_profile in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002') then raise exception 'Conta de homologação não pode ser vinculada';end if;
if p_auvo is not null and not exists(select 1 from public.auvo_technicians where auvo_id=p_auvo and active is distinct from false) then raise exception 'Usuário Auvo indisponível';end if;
perform pg_advisory_xact_lock(91601);
select * into before_row from public.profiles where id=p_profile and active for update;
if not found then raise exception 'Conta PCM indisponível';end if;
if p_auvo is not null and exists(select 1 from public.profiles where auvo_id=p_auvo and id<>p_profile) then raise exception 'Usuário Auvo já vinculado';end if;
update public.profiles set auvo_id=p_auvo where id=p_profile;
insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values,reason) values(auth.uid(),'profiles',p_profile,'update',jsonb_build_object('auvo_id',before_row.auvo_id),jsonb_build_object('auvo_id',p_auvo),'Vínculo de usuário Auvo');
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.set_pending_followup(p_id uuid, p_status text, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare oldrow public.technical_pending%rowtype;newrow public.technical_pending%rowtype;
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito ao administrador';end if;
if p_status is null or p_status not in ('open','in_progress') or coalesce(btrim(p_reason),'')='' then raise exception 'Informe situação e justificativa';end if;
select * into oldrow from public.technical_pending where id=p_id for update;
if not found or oldrow.status='resolved' then raise exception 'Pendência inexistente ou já resolvida';end if;
if oldrow.status=p_status then return;end if;
update public.technical_pending set status=p_status where id=p_id returning * into newrow;
insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values,reason) values(auth.uid(),'technical_pending',p_id,'update',to_jsonb(oldrow),to_jsonb(newrow),btrim(p_reason));
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.set_visit_service_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin new.service_status:=coalesce(nullif(current_setting('pcm.service_status',true),''),new.service_status); return new; end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.undo_install(v visits, svc text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d date:=(v.ended_at at time zone 'America/Sao_Paulo')::date;
begin
 if svc not in ('Instalação','Desmontagem') or v.service_status<>'completed' then return; end if;
 if svc='Instalação' then
  update public.scheduled_occurrences set status='cycle_closed' where status='open' and cycle_id in
   (select id from public.maintenance_cycles where equipment_id=v.equipment_id and ended_at is null and trigger_kind='installation' and trigger_date=d);
  update public.maintenance_cycles set ended_at=now(),end_reason='Atendimento corrigido' where equipment_id=v.equipment_id and ended_at is null and trigger_kind='installation' and trigger_date=d;
  update public.equipment set installation_status='unknown' where id=v.equipment_id;
 else
  update public.equipment set installation_status='installed' where id=v.equipment_id;
 end if;
 if not exists(select 1 from public.maintenance_cycles where equipment_id=v.equipment_id and ended_at is null) then
  update public.contracts k set active=true,ends_on=null from public.maintenance_cycles c
   where c.equipment_id=v.equipment_id and c.ended_at=v.ended_at and c.contract_id=k.id
   and not exists(select 1 from public.contracts z where z.equipment_id=v.equipment_id and z.active);
  update public.scheduled_occurrences set status='open' where status='cycle_closed' and cycle_id in
   (select id from public.maintenance_cycles where equipment_id=v.equipment_id and ended_at=v.ended_at);
  update public.maintenance_cycles set ended_at=null,end_reason=null where equipment_id=v.equipment_id and ended_at=v.ended_at;
 end if;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.undo_state(v visits)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 delete from public.downtime_events where opening_visit_id=v.id and ended_at is null;
 if not pcm_private.has_later(v.equipment_id,v.id,v.ended_at) and not exists(select 1 from public.downtime_events where equipment_id=v.equipment_id and ended_at is null) then
  update public.downtime_events set ended_at=null,closing_visit_id=null where id=(select id from public.downtime_events where closing_visit_id=v.id and opening_visit_id<>v.id order by started_at desc limit 1);
 end if;
 delete from public.technical_pending where origin_visit_id=v.id and status<>'resolved';
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.validate_contract()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$ begin
if new.ends_on is not null and new.ends_on<new.starts_on then raise exception 'Vigência inválida'; end if;
if new.active then
perform pg_advisory_xact_lock(hashtextextended(new.equipment_id::text,0));
if not exists(select 1 from public.equipment e where e.id=new.equipment_id and e.client_id=new.client_id and e.active) then raise exception 'Equipamento não pertence ao cliente ou está inativo'; end if;
if exists(select 1 from public.contracts c where c.equipment_id=new.equipment_id and c.active and c.id<>new.id and daterange(c.starts_on,c.ends_on,'[]') && daterange(new.starts_on,new.ends_on,'[]')) then raise exception 'Contrato ativo com vigência sobreposta'; end if;
end if; return new; end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.visit_operational_effects()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if new.status<>'finalized' or new.final_state is null or new.final_state not in ('running','running_pending','stopped') then return new;end if;
if new.started_at is null or new.ended_at is null or new.ended_at<=new.started_at then raise exception 'Horários inválidos';end if;
perform 1 from public.equipment where id=new.equipment_id for update;
if exists(select 1 from public.visits v where v.equipment_id=new.equipment_id and v.id<>new.id and v.status='finalized' and v.ended_at>new.ended_at) then raise exception 'Atendimento anterior a outro já finalizado; requer revisão administrativa';end if;
if new.final_state='stopped' then
if not exists(select 1 from public.downtime_events where equipment_id=new.equipment_id and ended_at is null) then
insert into public.downtime_events(equipment_id,opening_visit_id,started_at) values(new.equipment_id,new.id,case when exists(select 1 from public.service_types s where s.id=new.service_type_id and (s.kind='preventive' or s.name in ('Manutenção Preventiva mensal','Manutenção Preventiva avulsa','Ascensão'))) then new.ended_at else new.started_at end);
end if;
else update public.downtime_events set ended_at=new.ended_at,closing_visit_id=new.id where equipment_id=new.equipment_id and ended_at is null;end if;
if new.final_state in ('running_pending','stopped') or coalesce(btrim(new.parts_required),'')<>'' then
if coalesce(btrim(new.pending_description),btrim(new.description),'')='' then raise exception 'Descreva a pendência técnica';end if;
insert into public.technical_pending(equipment_id,origin_visit_id,description,parts_required,safety_blocking,opened_at) values(new.equipment_id,new.id,coalesce(nullif(btrim(new.pending_description),''),new.description),new.parts_required,null,new.ended_at);
end if;return new;
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_regularize_equipment(p_equipment uuid, p_expected_client uuid, p_client uuid, p_installation text, p_reason text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$select pcm_private.regularize_equipment(p_equipment,p_expected_client,p_client,p_installation,p_reason)$function$
;
CREATE OR REPLACE FUNCTION public.pcm_resolve_book(p_visit uuid, p_reason text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$select pcm_private.resolve_book(p_visit,p_reason)$function$
;
CREATE OR REPLACE FUNCTION public.pcm_review_failure(p_visit uuid, p_subsystem text, p_component text, p_reason text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$select pcm_private.review_failure(p_visit,p_subsystem,p_component,p_reason)$function$
;
CREATE OR REPLACE FUNCTION public.pcm_save_client(p_id uuid, p_name text, p_document text, p_address text, p_postal text, p_city text, p_state text, p_phone text, p_email text, p_active boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
 if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
 if nullif(trim(p_name),'') is null then raise exception 'Informe o nome do cliente'; end if;
 perform pg_catalog.pg_advisory_xact_lock(837220);
 if p_id is null and exists(select 1 from public.clients c where c.active and (lower(trim(c.name))=lower(trim(p_name))
   or (length(regexp_replace(coalesce(p_document,''),'\D','','g'))>=11 and regexp_replace(coalesce(c.tax_document,''),'\D','','g')=regexp_replace(coalesce(p_document,''),'\D','','g'))))
   then raise exception 'Já existe um cliente com este nome ou CNPJ/CPF. Use a busca.'; end if;
 if p_id is null then
  insert into public.clients(name,tax_document,address,postal_code,city,state,phone,email,active)
  values(trim(p_name),nullif(trim(p_document),''),nullif(trim(p_address),''),nullif(trim(p_postal),''),nullif(trim(p_city),''),nullif(trim(p_state),''),nullif(trim(p_phone),''),nullif(trim(p_email),''),coalesce(p_active,true)) returning id into v_id;
 else
  update public.clients set name=trim(p_name),tax_document=nullif(trim(p_document),''),address=nullif(trim(p_address),''),postal_code=nullif(trim(p_postal),''),city=nullif(trim(p_city),''),state=nullif(trim(p_state),''),phone=nullif(trim(p_phone),''),email=nullif(trim(p_email),''),active=coalesce(p_active,true) where id=p_id returning id into v_id;
  if v_id is null then raise exception 'Cliente não encontrado'; end if;
 end if;
 return v_id;
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_save_equipment(p_id uuid, p_type uuid, p_name text, p_model text, p_asset text, p_notes text, p_client uuid, p_status text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$ declare v_id uuid; begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
if nullif(trim(p_name),'') is null or nullif(trim(p_asset),'') is null or p_type is null then raise exception 'Preencha categoria, nome e identificação'; end if;
perform pg_catalog.pg_advisory_xact_lock(837219);
if exists(select 1 from public.equipment e where e.id is distinct from p_id and e.type_id=p_type and lower(trim(e.asset_code))=lower(trim(p_asset)) and (lower(trim(coalesce(e.manufacturer_model,'')))=lower(trim(coalesce(p_model,''))) or nullif(trim(coalesce(e.manufacturer_model,'')),'') is null or nullif(trim(coalesce(p_model,'')),'') is null) and (e.client_id is not distinct from p_client or lower(trim(p_asset)) not in ('social 01','serviço 02'))) then raise exception 'Possível equipamento duplicado. Confira o cadastro existente.'; end if;
if p_id is null then
if p_status not in ('installed','unknown','dismantled') or (p_status='installed' and p_client is null) or (p_status='unknown' and p_client is not null) then raise exception 'Situação inicial inválida'; end if;
if p_client is not null and not exists(select 1 from public.clients where id=p_client and active) then raise exception 'Cliente inválido'; end if;
insert into public.equipment(name,type_id,asset_code,manufacturer_model,internal_code,technical_notes,client_id,installation_status,registry_reviewed_at) values(trim(p_name),p_type,trim(p_asset),nullif(trim(p_model),''),'PCM-'||gen_random_uuid()::text,nullif(trim(p_notes),''),p_client,p_status,now()) returning id into v_id;
else update public.equipment set name=trim(p_name),asset_code=trim(p_asset),manufacturer_model=nullif(trim(p_model),''),technical_notes=nullif(trim(p_notes),''),registry_reviewed_at=now() where id=p_id and type_id=p_type returning id into v_id; if v_id is null then raise exception 'Equipamento não encontrado ou categoria alterada'; end if; end if; return v_id; end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_save_maintenance_case(p_id uuid, p_equipment uuid, p_reference text, p_received timestamp with time zone, p_subsystem text, p_failure text, p_response integer, p_resolution integer, p_visits uuid[], p_resolved uuid, p_reason text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$select pcm_private.save_maintenance_case(p_id,p_equipment,p_reference,p_received,p_subsystem,p_failure,p_response,p_resolution,p_visits,p_resolved,p_reason)$function$
;
CREATE OR REPLACE FUNCTION public.pcm_save_os_review(p_visit uuid, p_revision integer, p_review_no integer, p_data jsonb)
 RETURNS integer
 LANGUAGE sql
 SET search_path TO ''
AS $function$select pcm_private.save_os_review(p_visit,p_revision,p_review_no,p_data)$function$
;
CREATE OR REPLACE FUNCTION public.pcm_save_plan(p_type uuid, p_title text, p_source text, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
 return pcm_private.save_plan(p_type,p_title,p_source,p_items);
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_save_service(p_id uuid, p_name text, p_active boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid; begin
 if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
 if nullif(trim(p_name),'') is null then raise exception 'Informe o nome do serviço'; end if;
 if exists(select 1 from public.service_types where id is distinct from p_id and lower(name)=lower(trim(p_name))) then raise exception 'Já existe um serviço com este nome'; end if;
 if p_id is null then insert into public.service_types(name,kind,active) values(trim(p_name),'other',true) returning id into v;
 else update public.service_types set active=coalesce(p_active,true), name=case when kind='other' and auvo_id is null and name not in ('Ascensão','Engenharia / laudo') then trim(p_name) else name end where id=p_id returning id into v; end if;
 return v;
end $function$
;
CREATE OR REPLACE FUNCTION public.pcm_set_auvo_mapping(p_profile uuid, p_auvo text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$select pcm_private.set_auvo_mapping(p_profile,p_auvo)$function$
;
CREATE OR REPLACE FUNCTION public.pcm_set_pending_followup(p_id uuid, p_status text, p_reason text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$select pcm_private.set_pending_followup(p_id,p_status,p_reason)$function$
;
CREATE OR REPLACE FUNCTION public.pcm_test_orphan_paths()
 RETURNS text[]
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$select coalesce(array_agg(name),'{}'::text[]) from storage.objects where bucket_id='pcm-attachments' and auth.uid()='0000000a-0000-4000-8000-000000000001'::uuid and name like '0000000a-0000-4000-8000-000000000001/%' and created_at<='2026-12-20 01:33:35.122579+00'::timestamptz and not exists(select 1 from public.attachments a where a.storage_path=storage.objects.name)$function$
;
CREATE OR REPLACE FUNCTION public.vendas_buscar_agora()
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not vendas_privado.autorizado() then raise exception 'Acesso restrito' using errcode='42501'; end if;
  if exists (select 1 from public.vendas_buscas where concluida_em > now()-interval '15 minutes') then
    raise exception 'A última busca acabou agora há pouco. Espere alguns minutos.';
  end if;
  return vendas_privado.iniciar_busca();
end $function$
;
CREATE OR REPLACE FUNCTION vendas_privado.autorizado()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.profiles where id=(select auth.uid()) and active and role='admin')
$function$
;
CREATE OR REPLACE FUNCTION vendas_privado.carimbar_negocio()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.atualizado_em := now();
  if new.etapa in ('ganho','perdido') then
    if tg_op='INSERT' or old.etapa is distinct from new.etapa then new.fechado_em := now(); end if;
    new.proximo_contato := null;
  else new.fechado_em := null; end if;
  return new;
end $function$
;
CREATE OR REPLACE FUNCTION vendas_privado.clientes_completar(c clients)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.move_clients; doc text := regexp_replace(coalesce(c.tax_document,''),'\D','','g'); cobranca jsonb; rua text; lugar text[]; v_uf text; v_cidade text;
begin
  if c.auvo_id is null or c.auvo_id like 'PCM-TEST-%' then return; end if;
  if length(doc) not in (11,14) or exists(select 1 from public.move_clients x where x.cnpj=doc and (x.source,x.external_id) is distinct from ('auvo',c.auvo_id)) then doc:=null; end if;
  select * into m from public.move_clients x where x.source='auvo' and x.external_id=c.auvo_id for update;
  if not found then
    if not c.active or (doc is null and length(regexp_replace(coalesce(c.tax_document,''),'\D','','g')) in (11,14)) then return; end if;
    insert into public.move_clients(legal_name,trade_name,source,external_id) values(c.name,c.name,'auvo',c.auvo_id) returning * into m;
  end if;
  -- Sem endereço no Auvo, vale o de cobrança que já veio dele.
  cobranca:=case when m.extra->'billing_address'->>'uf' ~ '^[A-Za-z]{2}$' then m.extra->'billing_address' else '{}' end;
  rua:=coalesce(nullif(trim(m.address->>'raw'),''),nullif(trim(c.address),''),
    case when cobranca->>'street'<>'' then concat_ws(', ',cobranca->>'street',nullif(cobranca->>'number',''),nullif(cobranca->>'complement',''),nullif(cobranca->>'district',''),nullif(concat_ws(' - ',cobranca->>'city',upper(cobranca->>'uf')),''),nullif(cobranca->>'cep','')) end);
  lugar:=regexp_match(coalesce(rua,''),'(?:^|, )([^,]+?) - ([A-Z]{2})(?:,|$)');
  -- Cidade e UF entram juntas e só quando as duas estão em branco, para não misturar lugares.
  if coalesce(m.address->>'city','')='' and coalesce(m.address->>'uf','')='' then
    v_cidade:=coalesce(nullif(trim(c.city),''),lugar[1],nullif(trim(cobranca->>'city'),''));
    v_uf:=case when nullif(trim(c.city),'') is not null then nullif(trim(c.state),'') when lugar is not null then lugar[2] else upper(cobranca->>'uf') end;
  end if;
  update public.move_clients x set
    cnpj=coalesce(x.cnpj,doc),
    phone=case when trim(x.phone)='' then coalesce(trim(c.phone),'') else x.phone end,
    email=case when trim(x.email)='' then coalesce(trim(c.email),'') else x.email end,
    address=x.address||jsonb_strip_nulls(jsonb_build_object('raw',rua,'city',v_cidade,'uf',v_uf))
  where x.id=m.id and (x.cnpj,x.phone,x.email,x.address) is distinct from
    (coalesce(x.cnpj,doc),case when trim(x.phone)='' then coalesce(trim(c.phone),'') else x.phone end,case when trim(x.email)='' then coalesce(trim(c.email),'') else x.email end,x.address||jsonb_strip_nulls(jsonb_build_object('raw',rua,'city',v_cidade,'uf',v_uf)));
end $function$
;
CREATE OR REPLACE FUNCTION vendas_privado.clientes_do_pcm()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform vendas_privado.clientes_completar(new);
  return null;
exception when others then
  -- Um cadastro com problema nas propostas não pode parar a leitura do Auvo.
  raise warning 'Cliente % não completado nas propostas: %', new.id, sqlerrm;
  return null;
end $function$
;
CREATE OR REPLACE FUNCTION vendas_privado.estados()
 RETURNS SETOF text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select 'MG' union select m.uf from vendas_privado.municipios m where m.km <= (select raio_km from public.vendas_ajustes)
$function$
;
CREATE OR REPLACE FUNCTION vendas_privado.fechar_busca(p_busca bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_inicio timestamptz; v_falhas integer;
begin
  if exists (select 1 from public.vendas_paginas where busca_id=p_busca and estado in ('pendente','lendo')) then return; end if;
  update public.vendas_buscas set concluida_em=now(), falhas=(select count(*) from public.vendas_paginas where busca_id=p_busca and estado='falhou')
   where id=p_busca and concluida_em is null returning iniciada_em, falhas into v_inicio, v_falhas;
  if v_falhas=0 then
    update public.vendas_licitacoes set aberta=false where aberta and situacao='nova' and vista_em < v_inicio;
  end if;
end $function$
;
CREATE OR REPLACE FUNCTION vendas_privado.iniciar_busca()
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(740021);
  select id into v from public.vendas_buscas where concluida_em is null and iniciada_em > now()-interval '2 hours' order by id desc limit 1;
  if v is not null then return v; end if;
  delete from public.vendas_paginas;
  insert into public.vendas_buscas default values returning id into v;
  -- Concorrência (4 e 5), pregão (6 e 7), dispensa (8), inexigibilidade (9) e credenciamento (12).
  insert into public.vendas_paginas (uf,modalidade,pagina,busca_id) select e, m, 1, v from vendas_privado.estados() e, unnest(array[4,5,6,7,8,9,12]) m;
  insert into public.vendas_paginas (uf,modalidade,pagina,busca_id) values ('FIEMG',0,1,v); -- lida de uma vez
  return v;
end $function$
;
CREATE OR REPLACE FUNCTION vendas_privado.propostas_carimbo()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin new.updated_at := now(); return new; end $function$
;
CREATE OR REPLACE FUNCTION vendas_privado.propostas_conferir(v jsonb)
 RETURNS void
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare r jsonb := v->'review'; s jsonb; p jsonb := v->'paymentPlan'; m text := v->'paymentPlan'->>'mode'; numero constant text := '^[0-9]+([.][0-9]+)?$';
begin
  if jsonb_typeof(r) is distinct from 'object' or coalesce(btrim(r->>'title'),'')='' or coalesce(btrim(r->>'objective'),'')='' or coalesce(btrim(v->>'client'),'')='' then
    raise exception 'Preencha cliente, título e objetivo antes de concluir'; end if;
  if jsonb_typeof(v->'services') is distinct from 'array' or jsonb_typeof(r->'services') is distinct from 'array' then raise exception 'Serviços inválidos'; end if;
  if jsonb_array_length(v->'services') not between 1 and 30 or jsonb_array_length(v->'services')<>jsonb_array_length(r->'services') then raise exception 'Quantidade de serviços inválida'; end if;
  if coalesce(v->>'valid','') !~ '^[0-9]{1,5}$' or (v->>'valid')::integer not between 1 and 3650 then raise exception 'Validade inválida'; end if;
  if length(v::text)>262144 then raise exception 'Proposta muito extensa'; end if;
  for s in select value from jsonb_array_elements(r->'services') loop
    if coalesce(btrim(s->>'name'),'')='' or jsonb_typeof(s->'desc') is distinct from 'string' then raise exception 'Informe o nome de cada serviço'; end if;
  end loop;
  for s in select value from jsonb_array_elements(v->'services') loop
    if coalesce(s->>'price','') !~ numero or coalesce(s->>'qty','') !~ numero or coalesce(s->>'type','') not in ('avulso','mensal','hora','eventual','incluso','cortesia') then raise exception 'Valores ou tipo de cobrança inválidos'; end if;
    if (s->>'qty')::numeric<=0 then raise exception 'Quantidade inválida'; end if;
    if s->>'type'='cortesia' and (s->>'price')::numeric<>0 then raise exception 'Cortesia deve ter valor zero'; end if;
  end loop;
  if jsonb_typeof(p)='object' then
    if m is null or m not in ('vista','parcelado','entrada_entrega','entrada_parcelado') then raise exception 'Forma de pagamento inválida'; end if;
    if m like 'entrada%' then
      if coalesce(p->>'entry','') !~ '^[0-9]+([.][0-9]{1,2})?$' then raise exception 'Percentual de entrada inválido'; end if;
      if (p->>'entry')::numeric<=0 or (p->>'entry')::numeric>=100 then raise exception 'Entrada deve ser maior que zero e menor que 100 por cento'; end if;
    end if;
    if m like '%parcelado' then
      if coalesce(p->>'installments','') !~ '^[0-9]{1,3}$' then raise exception 'Quantidade de parcelas inválida'; end if;
      if (p->>'installments')::integer not between 2 and 120 then raise exception 'Informe de 2 a 120 parcelas'; end if;
    end if;
  end if;
end $function$
;
CREATE OR REPLACE FUNCTION vendas_privado.propostas_copiar(p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t text; linhas jsonb; tabelas jsonb := '{}'; contagem jsonb; v jsonb; novo uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(740023);
  if p_motivo='manual' and exists (select 1 from vendas_privado.propostas_copias where created_at>clock_timestamp()-interval '2 minutes') then raise exception 'Já existe uma cópia recente. Aguarde dois minutos ou baixe a cópia existente.'; end if;
  foreach t in array array['move_clients','move_proposals','move_revisions','move_attachments','move_settings','move_service_catalog','move_norm_catalog','move_equipment_models','move_status_events'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by x.id),''[]'') from public.%I x', t) into linhas;
    tabelas := tabelas || jsonb_build_object(t,linhas);
  end loop;
  -- O formato original também traz pessoas e auditoria de acesso; aqui quem cuida disso é o PCM.
  tabelas := tabelas || jsonb_build_object('member_audit','[]'::jsonb,'move_members',(select coalesce(jsonb_agg(jsonb_build_object('user_id',id,'display_name',name,'role','admin','active',active) order by id),'[]') from public.profiles where role='admin'));
  select jsonb_object_agg(key,jsonb_array_length(value)) into contagem from jsonb_each(tabelas);
  v := jsonb_build_object('format','move-propostas-backup','version',1,'created_at',clock_timestamp(),'tables',tabelas,'counts',contagem);
  if octet_length(v::text)>8388608 then raise exception 'Cópia acima de 8 MB. Configure backup externo antes de continuar.'; end if;
  insert into vendas_privado.propostas_copias(reason,payload,counts,bytes,sha256) values (p_motivo,v,contagem,octet_length(v::text),encode(sha256(convert_to(v::text,'UTF8')),'hex')) returning id into novo;
  delete from vendas_privado.propostas_copias where id in (select id from vendas_privado.propostas_copias order by created_at desc, id desc offset 7);
  return novo;
end $function$
;
CREATE OR REPLACE FUNCTION vendas_privado.propostas_exigir()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
  if not vendas_privado.autorizado() then raise exception 'Acesso restrito' using errcode='42501'; end if;
  return auth.uid();
end $function$
;
CREATE OR REPLACE FUNCTION vendas_privado.propostas_norma()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.updated_at := clock_timestamp();
  if not new.verified then new.verified_at := null; new.verified_by := null;
  elsif tg_op='INSERT' or not old.verified or row(new.reference,new.title,new.source_url,new.applicability) is distinct from row(old.reference,old.title,old.source_url,old.applicability) then
    new.verified_by := auth.uid(); new.verified_at := clock_timestamp();
  else new.verified_by := old.verified_by; new.verified_at := old.verified_at; end if;
  return new;
end $function$
;
CREATE OR REPLACE FUNCTION vendas_privado.raio_mudou()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if exists (select 1 from vendas_privado.municipios m where m.uf<>'MG' and m.km <= new.raio_km
             and not exists (select 1 from public.vendas_paginas p where p.uf=m.uf)) then
    update public.vendas_buscas set concluida_em=now() where concluida_em is null;
    perform vendas_privado.iniciar_busca();
  end if;
  return null;
end $function$
;
CREATE OR REPLACE FUNCTION vendas_privado.tique()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if exists (select 1 from public.vendas_paginas where estado='lendo' and reservada_em > now()-interval '4 minutes')
     or not exists (select 1 from public.vendas_paginas where estado in ('pendente','lendo')) then return; end if;
  perform net.http_post(url:='https://your-project-ref.supabase.co/functions/v1/vendas-radar', body:='{}'::jsonb,
    headers:=jsonb_build_object('Content-Type','application/json','x-vendas-cron',(select decrypted_secret from vault.decrypted_secrets where name='vendas_cron')),
    timeout_milliseconds:=140000);
end $function$
;
CREATE OR REPLACE FUNCTION public.vendas_srv_falhou(p_busca bigint, p_uf text, p_modalidade integer, p_pagina integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.vendas_paginas set estado=case when tentativas>=4 then 'falhou' else 'pendente' end
   where busca_id=p_busca and uf=p_uf and modalidade=p_modalidade and pagina=p_pagina and estado='lendo';
  perform vendas_privado.fechar_busca(p_busca);
end $function$
;
CREATE OR REPLACE FUNCTION public.vendas_srv_reservar(p_limite integer)
 RETURNS TABLE(busca_id bigint, uf text, modalidade integer, pagina integer)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update public.vendas_paginas p set estado='lendo', tentativas=p.tentativas+1, reservada_em=now()
  from (select x.uf, x.modalidade, x.pagina from public.vendas_paginas x
        where x.estado='pendente' or (x.estado='lendo' and x.reservada_em < now()-interval '4 minutes')
        order by x.pagina, x.uf, x.modalidade limit least(p_limite,6) for update skip locked) q
  where p.uf=q.uf and p.modalidade=q.modalidade and p.pagina=q.pagina
  returning p.busca_id, p.uf, p.modalidade, p.pagina
$function$
;
CREATE OR REPLACE FUNCTION public.vendas_srv_salvar(p_busca bigint, p_uf text, p_modalidade integer, p_pagina integer, p_total_paginas integer, p_lidas integer, p_itens jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_novas integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(740022);
  update public.vendas_paginas set estado='lida' where busca_id=p_busca and uf=p_uf and modalidade=p_modalidade and pagina=p_pagina and estado='lendo';
  if not found then return; end if; -- resposta atrasada de uma busca antiga ou repetida
  if p_pagina=1 and p_total_paginas>1 then
    insert into public.vendas_paginas (uf,modalidade,pagina,busca_id) select p_uf, p_modalidade, n, p_busca from generate_series(2, least(p_total_paginas,400)) n on conflict do nothing;
  end if;
  with itens as (
    select distinct on (id) * from jsonb_to_recordset(p_itens) as x(id text, objeto text, orgao text, municipio text, ibge text, modalidade text, valor numeric, encerra timestamptz, link text, servicos text[], aberta boolean)
  ), gravadas as (
    insert into public.vendas_licitacoes as l (id,objeto,orgao,municipio,km,modalidade,valor,encerra,link,servicos,aberta)
    select id,objeto,orgao,coalesce(municipio,'')||case when p_uf not in ('MG','FIEMG') then '/'||p_uf else '' end,(select m.km from vendas_privado.municipios m where m.ibge=itens.ibge),coalesce(modalidade,''),valor,encerra,link,servicos,aberta from itens
     where aberta or exists (select 1 from public.vendas_licitacoes e where e.id=itens.id)
    on conflict (id) do update set objeto=excluded.objeto, valor=excluded.valor, encerra=excluded.encerra, servicos=excluded.servicos, aberta=excluded.aberta, vista_em=now()
    returning (xmax=0) as nova
  ) select count(*) filter (where nova) into v_novas from gravadas;
  update public.vendas_buscas set lidas=lidas+p_lidas, novas=novas+v_novas where id=p_busca;
  perform vendas_privado.fechar_busca(p_busca);
end $function$
;
CREATE OR REPLACE FUNCTION public.vendas_srv_segredo_ok(p_segredo text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from vault.decrypted_secrets where name='vendas_cron' and decrypted_secret=p_segredo)
$function$
;
CREATE OR REPLACE FUNCTION public.vendas_tenho_acesso()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select vendas_privado.autorizado()
$function$
;
CREATE OR REPLACE FUNCTION public.vendas_ter_interesse(p_licitacao text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l public.vendas_licitacoes; v uuid;
begin
  if not vendas_privado.autorizado() then raise exception 'Acesso restrito' using errcode='42501'; end if;
  update public.vendas_licitacoes set situacao='interesse' where id=p_licitacao returning * into l;
  if l.id is null then raise exception 'Licitação não encontrada'; end if;
  insert into public.vendas_negocios (cliente,servico,origem,valor,licitacao_id)
    values (left(l.orgao,200), left(array_to_string(l.servicos,', '),200), 'Licitação', case when l.valor>0 and l.valor<1e12 then l.valor end, l.id)
    on conflict (licitacao_id) do nothing;
  select id into v from public.vendas_negocios where licitacao_id=l.id;
  return v;
end $function$
;
--@ 50
create view auvo_historical_operator with (security_barrier=true,security_invoker=true) as  SELECT auvo_task_id,
    review_status,
    jsonb_build_object('taskDate', (payload -> 'taskDate'::text), 'customerDescription', (payload -> 'customerDescription'::text), 'userFromName', (payload -> 'userFromName'::text), 'userToName', (payload -> 'userToName'::text), 'taskTypeDescription', (payload -> 'taskTypeDescription'::text), 'finished', (payload -> 'finished'::text), 'checkInDate', (payload -> 'checkInDate'::text), 'checkOutDate', (payload -> 'checkOutDate'::text), 'equipmentsId', (payload -> 'equipmentsId'::text), 'orientation', (payload -> 'orientation'::text), 'report', (payload -> 'report'::text)) AS payload
   FROM auvo_historical_tasks
  WHERE (((author_id = ( SELECT auth.uid() AS uid)) OR (assignee_id = ( SELECT auth.uid() AS uid))) AND (EXISTS ( SELECT 1
           FROM profiles p
          WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active))));
--@ 60
CREATE TRIGGER pcm_mark_client_dirty BEFORE INSERT OR UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION pcm_private.mark_client_dirty();
CREATE TRIGGER vendas_clientes_mudou AFTER UPDATE ON public.clients FOR EACH ROW WHEN ((((((((new.auvo_id IS DISTINCT FROM old.auvo_id) OR (new.tax_document IS DISTINCT FROM old.tax_document)) OR (new.phone IS DISTINCT FROM old.phone)) OR (new.email IS DISTINCT FROM old.email)) OR (new.address IS DISTINCT FROM old.address)) OR (new.city IS DISTINCT FROM old.city)) OR (new.state IS DISTINCT FROM old.state))) EXECUTE FUNCTION vendas_privado.clientes_do_pcm();
CREATE TRIGGER vendas_clientes_novo AFTER INSERT ON public.clients FOR EACH ROW EXECUTE FUNCTION vendas_privado.clientes_do_pcm();
CREATE TRIGGER pcm_audit_contracts AFTER INSERT OR UPDATE ON public.contracts FOR EACH ROW EXECUTE FUNCTION pcm_private.audit_change();
CREATE TRIGGER pcm_validate_contract BEFORE INSERT OR UPDATE ON public.contracts FOR EACH ROW EXECUTE FUNCTION pcm_private.validate_contract();
CREATE TRIGGER pcm_audit_categories AFTER INSERT OR UPDATE ON public.equipment_types FOR EACH ROW EXECUTE FUNCTION pcm_private.audit_change();
CREATE TRIGGER pcm_audit_classification AFTER UPDATE OF type_id ON public.equipment FOR EACH ROW EXECUTE FUNCTION pcm_private.audit_change();
CREATE TRIGGER pcm_audit_equipment_registry AFTER INSERT OR UPDATE OF name, asset_code, manufacturer_model, technical_notes, client_id, installation_status, active ON public.equipment FOR EACH ROW EXECUTE FUNCTION pcm_private.audit_change();
CREATE CONSTRAINT TRIGGER pcm_equipment_contract AFTER INSERT OR UPDATE OF client_id, installation_status, active ON public.equipment DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION pcm_private.preventive_sync_trigger();
CREATE TRIGGER pcm_guard_classification BEFORE UPDATE OF type_id ON public.equipment FOR EACH ROW EXECUTE FUNCTION pcm_private.guard_classification();
CREATE TRIGGER pcm_initial_equipment_link AFTER INSERT ON public.equipment FOR EACH ROW EXECUTE FUNCTION pcm_private.record_initial_equipment_link();
CREATE TRIGGER pcm_mark_equipment_dirty BEFORE INSERT OR UPDATE ON public.equipment FOR EACH ROW EXECUTE FUNCTION pcm_private.mark_equipment_dirty();
CREATE TRIGGER fin_boletos_sem_apagar BEFORE DELETE ON public.fin_boletos FOR EACH ROW EXECUTE FUNCTION fin_privado.so_acrescenta();
CREATE TRIGGER fin_boletos_sem_limpeza BEFORE TRUNCATE ON public.fin_boletos FOR EACH STATEMENT EXECUTE FUNCTION fin_privado.so_acrescenta();
CREATE TRIGGER fin_envios_sem_apagar BEFORE DELETE ON public.fin_envios FOR EACH ROW EXECUTE FUNCTION fin_privado.so_acrescenta();
CREATE TRIGGER fin_envios_sem_limpeza BEFORE TRUNCATE ON public.fin_envios FOR EACH STATEMENT EXECUTE FUNCTION fin_privado.so_acrescenta();
CREATE TRIGGER fin_eventos_imutaveis BEFORE DELETE OR UPDATE ON public.fin_eventos FOR EACH ROW EXECUTE FUNCTION fin_privado.so_acrescenta();
CREATE TRIGGER fin_eventos_sem_limpeza BEFORE TRUNCATE ON public.fin_eventos FOR EACH STATEMENT EXECUTE FUNCTION fin_privado.so_acrescenta();
CREATE TRIGGER move_clients_touch BEFORE UPDATE ON public.move_clients FOR EACH ROW EXECUTE FUNCTION vendas_privado.propostas_carimbo();
CREATE TRIGGER move_models_touch BEFORE UPDATE ON public.move_equipment_models FOR EACH ROW EXECUTE FUNCTION vendas_privado.propostas_carimbo();
CREATE TRIGGER move_norm_stamp BEFORE INSERT OR UPDATE ON public.move_norm_catalog FOR EACH ROW EXECUTE FUNCTION vendas_privado.propostas_norma();
CREATE TRIGGER move_proposals_touch BEFORE UPDATE ON public.move_proposals FOR EACH ROW EXECUTE FUNCTION vendas_privado.propostas_carimbo();
CREATE TRIGGER move_catalog_touch BEFORE UPDATE ON public.move_service_catalog FOR EACH ROW EXECUTE FUNCTION vendas_privado.propostas_carimbo();
CREATE TRIGGER pcm_audit_plan AFTER INSERT OR UPDATE ON public.plan_versions FOR EACH ROW EXECUTE FUNCTION pcm_private.audit_change();
CREATE TRIGGER pcm_guard_plan BEFORE UPDATE ON public.plan_versions FOR EACH ROW EXECUTE FUNCTION pcm_private.guard_plan();
CREATE TRIGGER pcm_audit_profiles AFTER INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION pcm_private.audit_change();
CREATE TRIGGER vendas_ajustes_raio AFTER UPDATE OF raio_km ON public.vendas_ajustes FOR EACH ROW WHEN ((new.raio_km IS DISTINCT FROM old.raio_km)) EXECUTE FUNCTION vendas_privado.raio_mudou();
CREATE TRIGGER vendas_negocios_carimbo BEFORE INSERT OR UPDATE ON public.vendas_negocios FOR EACH ROW EXECUTE FUNCTION vendas_privado.carimbar_negocio();
CREATE TRIGGER pcm_guard_simulation_visit BEFORE INSERT ON public.visits FOR EACH ROW EXECUTE FUNCTION pcm_private.guard_simulation_visit();
CREATE TRIGGER pcm_guard_visit_times BEFORE INSERT ON public.visits FOR EACH ROW EXECUTE FUNCTION pcm_private.guard_visit_times();
CREATE TRIGGER pcm_queue_auvo_visit AFTER INSERT ON public.visits FOR EACH ROW EXECUTE FUNCTION pcm_private.queue_auvo_visit();
CREATE TRIGGER pcm_set_visit_service_status BEFORE INSERT ON public.visits FOR EACH ROW EXECUTE FUNCTION pcm_private.set_visit_service_status();
CREATE CONSTRAINT TRIGGER pcm_visit_contract AFTER INSERT ON public.visits DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION pcm_private.preventive_sync_trigger();
CREATE TRIGGER pcm_visit_operational_effects AFTER INSERT ON public.visits FOR EACH ROW EXECUTE FUNCTION pcm_private.visit_operational_effects();
--@ 70
alter table attachments enable row level security;
alter table audit_events enable row level security;
alter table auvo_delivery_settings enable row level security;
alter table auvo_historical_tasks enable row level security;
alter table auvo_removals enable row level security;
alter table auvo_sync_history enable row level security;
alter table auvo_technicians enable row level security;
alter table clients enable row level security;
alter table company_vehicles enable row level security;
alter table contracts enable row level security;
alter table downtime_events enable row level security;
alter table equipment enable row level security;
alter table equipment_client_history enable row level security;
alter table equipment_types enable row level security;
alter table failure_classifications enable row level security;
alter table fin_ajustes enable row level security;
alter table fin_boletos enable row level security;
alter table fin_categorias enable row level security;
alter table fin_contas_auvo enable row level security;
alter table fin_envios enable row level security;
alter table fin_eventos enable row level security;
alter table fin_historico enable row level security;
alter table fin_movimentacoes enable row level security;
alter table fin_painel enable row level security;
alter table fin_painel_nomes enable row level security;
alter table fin_regras enable row level security;
alter table fin_sincronizacoes enable row level security;
alter table historical_attendance_activities enable row level security;
alter table historical_attendance_equipment enable row level security;
alter table historical_attendance_executors enable row level security;
alter table historical_attendances enable row level security;
alter table integration_outbox enable row level security;
alter table laudo_avisos enable row level security;
alter table laudo_contatos enable row level security;
alter table laudos enable row level security;
alter table launch_requests enable row level security;
alter table maintenance_case_visits enable row level security;
alter table maintenance_cases enable row level security;
alter table maintenance_cycles enable row level security;
alter table move_attachments enable row level security;
alter table move_clients enable row level security;
alter table move_equipment_models enable row level security;
alter table move_norm_catalog enable row level security;
alter table move_proposals enable row level security;
alter table move_revisions enable row level security;
alter table move_service_catalog enable row level security;
alter table move_settings enable row level security;
alter table move_status_events enable row level security;
alter table plan_items enable row level security;
alter table plan_versions enable row level security;
alter table profiles enable row level security;
alter table scheduled_occurrences enable row level security;
alter table service_types enable row level security;
alter table signature_requests enable row level security;
alter table technical_pending enable row level security;
alter table vendas_ajustes enable row level security;
alter table vendas_buscas enable row level security;
alter table vendas_licitacoes enable row level security;
alter table vendas_negocios enable row level security;
alter table vendas_paginas enable row level security;
alter table vendas_privado.laudos_removidos_20261225 enable row level security;
alter table vendas_privado.propostas_copias enable row level security;
alter table visit_amendments enable row level security;
alter table visit_book_records enable row level security;
alter table visit_item_results enable row level security;
alter table visit_os_reviews enable row level security;
alter table visits enable row level security;
--@ 71
create policy attachments_read on public.attachments as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM visits v
  WHERE (v.id = attachments.visit_id))));
create policy admin_read on public.audit_events as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))));
create policy auvo_delivery_admin_read on public.auvo_delivery_settings as PERMISSIVE for SELECT to authenticated using (( SELECT pcm_private.is_admin() AS is_admin));
create policy historical_admin_read on public.auvo_historical_tasks as PERMISSIVE for SELECT to authenticated using (( SELECT pcm_private.is_admin() AS is_admin));
create policy auvo_history_admin on public.auvo_sync_history as PERMISSIVE for SELECT to authenticated using (( SELECT pcm_private.is_admin() AS is_admin));
create policy auvo_technicians_admin on public.auvo_technicians as PERMISSIVE for SELECT to authenticated using (( SELECT pcm_private.is_admin() AS is_admin));
create policy active_staff_read on public.clients as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active))));
create policy pcm_admin_vehicles on public.company_vehicles as PERMISSIVE for ALL to authenticated using (pcm_private.is_admin()) with check (pcm_private.is_admin());
create policy admin_read on public.contracts as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))));
create policy pcm_admin_contract_insert on public.contracts as PERMISSIVE for INSERT to authenticated with check (( SELECT pcm_private.is_admin() AS is_admin));
create policy pcm_admin_contract_update on public.contracts as PERMISSIVE for UPDATE to authenticated using (( SELECT pcm_private.is_admin() AS is_admin)) with check (( SELECT pcm_private.is_admin() AS is_admin));
create policy active_staff_read on public.downtime_events as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active))));
create policy active_staff_read on public.equipment_client_history as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active))));
create policy equipment_history_admin_insert on public.equipment_client_history as PERMISSIVE for INSERT to authenticated with check (( SELECT pcm_private.is_admin() AS is_admin));
create policy equipment_history_admin_update on public.equipment_client_history as PERMISSIVE for UPDATE to authenticated using (( SELECT pcm_private.is_admin() AS is_admin)) with check (( SELECT pcm_private.is_admin() AS is_admin));
create policy active_staff_read on public.equipment_types as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active))));
create policy pcm_admin_category_update on public.equipment_types as PERMISSIVE for UPDATE to authenticated using (( SELECT pcm_private.is_admin() AS is_admin)) with check (( SELECT pcm_private.is_admin() AS is_admin));
create policy pcm_category_insert on public.equipment_types as PERMISSIVE for INSERT to authenticated with check (( SELECT pcm_private.is_admin() AS is_admin));
create policy active_staff_read on public.equipment as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active))));
create policy equipment_admin_create on public.equipment as PERMISSIVE for INSERT to authenticated with check ((( SELECT pcm_private.is_admin() AS is_admin) AND (auvo_id IS NULL) AND (internal_code IS NOT NULL) AND ((installation_status <> 'installed'::text) OR (client_id IS NOT NULL))));
create policy pcm_equipment_classify on public.equipment as PERMISSIVE for UPDATE to authenticated using (( SELECT pcm_private.is_admin() AS is_admin)) with check (( SELECT pcm_private.is_admin() AS is_admin));
create policy failure_admin_read on public.failure_classifications as PERMISSIVE for SELECT to authenticated using (( SELECT pcm_private.is_admin() AS is_admin));
create policy leitura on public.fin_ajustes as PERMISSIVE for SELECT to authenticated using (( SELECT fin_privado.autorizado() AS autorizado));
create policy leitura on public.fin_boletos as PERMISSIVE for SELECT to authenticated using (( SELECT fin_privado.autorizado() AS autorizado));
create policy leitura on public.fin_categorias as PERMISSIVE for SELECT to authenticated using (( SELECT fin_privado.autorizado() AS autorizado));
create policy leitura on public.fin_contas_auvo as PERMISSIVE for SELECT to authenticated using (( SELECT fin_privado.autorizado() AS autorizado));
create policy leitura on public.fin_envios as PERMISSIVE for SELECT to authenticated using (( SELECT fin_privado.autorizado() AS autorizado));
create policy leitura on public.fin_eventos as PERMISSIVE for SELECT to authenticated using (( SELECT fin_privado.autorizado() AS autorizado));
create policy leitura on public.fin_historico as PERMISSIVE for SELECT to authenticated using (( SELECT fin_privado.autorizado() AS autorizado));
create policy leitura on public.fin_movimentacoes as PERMISSIVE for SELECT to authenticated using (( SELECT fin_privado.autorizado() AS autorizado));
create policy leitura on public.fin_painel_nomes as PERMISSIVE for SELECT to authenticated using (( SELECT fin_privado.autorizado() AS autorizado));
create policy leitura on public.fin_painel as PERMISSIVE for SELECT to authenticated using (( SELECT fin_privado.autorizado() AS autorizado));
create policy leitura on public.fin_regras as PERMISSIVE for SELECT to authenticated using (( SELECT fin_privado.autorizado() AS autorizado));
create policy leitura on public.fin_sincronizacoes as PERMISSIVE for SELECT to authenticated using (( SELECT fin_privado.autorizado() AS autorizado));
create policy historical_admin_read on public.historical_attendance_activities as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))));
create policy historical_admin_read on public.historical_attendance_equipment as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))));
create policy historical_admin_read on public.historical_attendance_executors as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))));
create policy historical_admin_read on public.historical_attendances as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))));
create policy admin_read on public.integration_outbox as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))));
create policy pcm_admin_laudo_avisos on public.laudo_avisos as PERMISSIVE for ALL to authenticated using (( SELECT pcm_private.is_admin() AS is_admin)) with check (( SELECT pcm_private.is_admin() AS is_admin));
create policy pcm_admin_laudo_contatos on public.laudo_contatos as PERMISSIVE for ALL to authenticated using (( SELECT pcm_private.is_admin() AS is_admin)) with check (( SELECT pcm_private.is_admin() AS is_admin));
create policy pcm_admin_laudos on public.laudos as PERMISSIVE for ALL to authenticated using (( SELECT pcm_private.is_admin() AS is_admin)) with check (( SELECT pcm_private.is_admin() AS is_admin));
create policy launch_requests_read on public.launch_requests as PERMISSIVE for SELECT to authenticated using ((( SELECT pcm_private.is_admin() AS is_admin) OR ((technician_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'technician'::text)))))));
create policy pcm_case_visits_admin on public.maintenance_case_visits as PERMISSIVE for SELECT to authenticated using (( SELECT pcm_private.is_admin() AS is_admin));
create policy pcm_cases_admin on public.maintenance_cases as PERMISSIVE for SELECT to authenticated using (( SELECT pcm_private.is_admin() AS is_admin));
create policy active_staff_read on public.maintenance_cycles as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active))));
create policy pcm_cycle_admin_insert on public.maintenance_cycles as PERMISSIVE for INSERT to authenticated with check (( SELECT pcm_private.is_admin() AS is_admin));
create policy gestor_le on public.move_attachments as PERMISSIVE for SELECT to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_altera on public.move_clients as PERMISSIVE for UPDATE to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado)) with check (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_cria on public.move_clients as PERMISSIVE for INSERT to authenticated with check (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_le on public.move_clients as PERMISSIVE for SELECT to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_altera on public.move_equipment_models as PERMISSIVE for UPDATE to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado)) with check (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_cria on public.move_equipment_models as PERMISSIVE for INSERT to authenticated with check (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_le on public.move_equipment_models as PERMISSIVE for SELECT to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_altera on public.move_norm_catalog as PERMISSIVE for UPDATE to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado)) with check (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_cria on public.move_norm_catalog as PERMISSIVE for INSERT to authenticated with check (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_le on public.move_norm_catalog as PERMISSIVE for SELECT to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_altera_rascunho on public.move_proposals as PERMISSIVE for UPDATE to authenticated using ((( SELECT vendas_privado.autorizado() AS autorizado) AND (number_seq IS NULL) AND (status = ANY (ARRAY['rascunho'::text, 'aguardando_orcamento'::text, 'em_revisao'::text])))) with check ((( SELECT vendas_privado.autorizado() AS autorizado) AND (number_seq IS NULL) AND (status = ANY (ARRAY['rascunho'::text, 'aguardando_orcamento'::text, 'em_revisao'::text])) AND (COALESCE((content ->> 'approved'::text), 'false'::text) = 'false'::text)));
create policy gestor_apaga_rascunho on public.move_proposals as PERMISSIVE for DELETE to authenticated using ((( SELECT vendas_privado.autorizado() AS autorizado) AND (number_seq IS NULL) AND (status = ANY (ARRAY['rascunho'::text, 'aguardando_orcamento'::text, 'em_revisao'::text]))));
create policy gestor_cria_rascunho on public.move_proposals as PERMISSIVE for INSERT to authenticated with check ((( SELECT vendas_privado.autorizado() AS autorizado) AND (created_by = ( SELECT auth.uid() AS uid)) AND (number_seq IS NULL) AND (status = ANY (ARRAY['rascunho'::text, 'aguardando_orcamento'::text, 'em_revisao'::text])) AND (COALESCE((content ->> 'approved'::text), 'false'::text) = 'false'::text)));
create policy gestor_le on public.move_proposals as PERMISSIVE for SELECT to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_le on public.move_revisions as PERMISSIVE for SELECT to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_altera on public.move_service_catalog as PERMISSIVE for UPDATE to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado)) with check (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_cria on public.move_service_catalog as PERMISSIVE for INSERT to authenticated with check (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_le on public.move_service_catalog as PERMISSIVE for SELECT to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_le on public.move_settings as PERMISSIVE for SELECT to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor_le on public.move_status_events as PERMISSIVE for SELECT to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado));
create policy active_staff_read on public.plan_items as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active))));
create policy pcm_items_admin_delete on public.plan_items as PERMISSIVE for DELETE to authenticated using ((( SELECT pcm_private.is_admin() AS is_admin) AND (EXISTS ( SELECT 1
   FROM plan_versions p
  WHERE ((p.id = plan_items.plan_version_id) AND (p.status = 'draft'::text))))));
create policy pcm_items_admin_insert on public.plan_items as PERMISSIVE for INSERT to authenticated with check ((( SELECT pcm_private.is_admin() AS is_admin) AND (EXISTS ( SELECT 1
   FROM plan_versions p
  WHERE ((p.id = plan_items.plan_version_id) AND (p.status = 'draft'::text))))));
create policy pcm_items_admin_update on public.plan_items as PERMISSIVE for UPDATE to authenticated using ((( SELECT pcm_private.is_admin() AS is_admin) AND (EXISTS ( SELECT 1
   FROM plan_versions p
  WHERE ((p.id = plan_items.plan_version_id) AND (p.status = 'draft'::text)))))) with check ((( SELECT pcm_private.is_admin() AS is_admin) AND (EXISTS ( SELECT 1
   FROM plan_versions p
  WHERE ((p.id = plan_items.plan_version_id) AND (p.status = 'draft'::text))))));
create policy active_staff_read on public.plan_versions as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active))));
create policy pcm_plan_insert on public.plan_versions as PERMISSIVE for INSERT to authenticated with check ((( SELECT pcm_private.is_admin() AS is_admin) AND (status = 'draft'::text)));
create policy pcm_plan_update on public.plan_versions as PERMISSIVE for UPDATE to authenticated using ((( SELECT pcm_private.is_admin() AS is_admin) AND (status = 'draft'::text))) with check ((( SELECT pcm_private.is_admin() AS is_admin) AND (status = ANY (ARRAY['draft'::text, 'published'::text]))));
create policy pcm_admin_profiles_update on public.profiles as PERMISSIVE for UPDATE to authenticated using ((( SELECT pcm_private.is_admin() AS is_admin) AND (id <> ( SELECT auth.uid() AS uid)))) with check ((( SELECT pcm_private.is_admin() AS is_admin) AND (id <> ( SELECT auth.uid() AS uid))));
create policy profile_self_read on public.profiles as PERMISSIVE for SELECT to authenticated using (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT pcm_private.is_admin() AS is_admin)));
create policy active_staff_read on public.scheduled_occurrences as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active))));
create policy pcm_occurrence_admin_insert on public.scheduled_occurrences as PERMISSIVE for INSERT to authenticated with check (( SELECT pcm_private.is_admin() AS is_admin));
create policy active_staff_read on public.service_types as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active))));
create policy signature_requests_read on public.signature_requests as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM visits v
  WHERE (v.id = signature_requests.visit_id))));
create policy active_staff_read on public.technical_pending as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active))));
create policy gestor on public.vendas_ajustes as PERMISSIVE for ALL to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado)) with check (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor on public.vendas_buscas as PERMISSIVE for ALL to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado)) with check (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor on public.vendas_licitacoes as PERMISSIVE for ALL to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado)) with check (( SELECT vendas_privado.autorizado() AS autorizado));
create policy gestor on public.vendas_negocios as PERMISSIVE for ALL to authenticated using (( SELECT vendas_privado.autorizado() AS autorizado)) with check (( SELECT vendas_privado.autorizado() AS autorizado));
create policy pcm_amendment_admin on public.visit_amendments as PERMISSIVE for SELECT to authenticated using (( SELECT pcm_private.is_admin() AS is_admin));
create policy book_admin_read on public.visit_book_records as PERMISSIVE for SELECT to authenticated using (( SELECT pcm_private.is_admin() AS is_admin));
create policy active_staff_read on public.visit_item_results as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active))));
create policy pcm_os_reviews_admin_read on public.visit_os_reviews as PERMISSIVE for SELECT to authenticated using (( SELECT pcm_private.is_admin() AS is_admin));
create policy visits_read on public.visits as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND ((p.role = 'admin'::text) OR (p.id = visits.technician_id))))));
create policy pcm_attachment_read on storage.objects as PERMISSIVE for SELECT to authenticated using (((bucket_id = 'pcm-attachments'::text) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND p.active AND ((p.role = 'admin'::text) OR ((p.role = 'technician'::text) AND ((storage.foldername(objects.name))[1] = (auth.uid())::text))))))));
create policy pcm_attachment_upload on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'pcm-attachments'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND p.active AND (p.role = ANY (ARRAY['admin'::text, 'technician'::text])))))));
create policy pcm_old_test_orphans_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'pcm-attachments'::text) AND (auth.uid() = '0000000a-0000-4000-8000-000000000001'::uuid) AND (name ~~ '0000000a-0000-4000-8000-000000000001/%'::text) AND (created_at <= '2026-12-20 01:33:35.122579+00'::timestamp with time zone) AND (NOT (EXISTS ( SELECT 1
   FROM attachments a
  WHERE (a.storage_path = objects.name))))));
create policy vendas_propostas_envia on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'move-proposal-files'::text) AND (name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.](pdf|jpg|png|webp|gif|heic|heif|avif)$'::text) AND ( SELECT vendas_privado.autorizado() AS autorizado)));
create policy vendas_propostas_le on storage.objects as PERMISSIVE for SELECT to authenticated using (((bucket_id = 'move-proposal-files'::text) AND ( SELECT vendas_privado.autorizado() AS autorizado)));
--@ 80
grant usage on schema fin_privado to authenticated;
grant usage on schema fin_privado to service_role;
grant usage on schema pcm_private to authenticated;
grant usage on schema public to anon;
grant usage on schema public to authenticated;
grant usage on schema public to service_role;
grant usage on schema vendas_privado to authenticated;
grant usage on schema vendas_privado to service_role;
--@ 81
grant select on attachments to authenticated;
grant select,insert,update,delete on attachments to service_role;
grant select on audit_events to authenticated;
grant select,insert,update,delete on audit_events to service_role;
grant select on auvo_delivery_settings to authenticated;
grant select,insert,update,delete on auvo_delivery_settings to service_role;
grant select on auvo_historical_operator to authenticated;
grant select,insert,update,delete on auvo_historical_operator to service_role;
grant select on auvo_historical_tasks to authenticated;
grant select,insert,update,delete on auvo_historical_tasks to service_role;
grant select,insert,update,delete on auvo_removals to service_role;
grant select on auvo_sync_history to authenticated;
grant select,insert,update,delete on auvo_sync_history to service_role;
grant select on auvo_technicians to authenticated;
grant select,insert,update,delete on auvo_technicians to service_role;
grant select on clients to authenticated;
grant select,insert,update,delete on clients to service_role;
grant select,insert,update,delete on company_vehicles to authenticated;
grant select,insert,update,delete on company_vehicles to service_role;
grant select on contracts to authenticated;
grant select,insert,update,delete on contracts to service_role;
grant select on downtime_events to authenticated;
grant select,insert,update,delete on downtime_events to service_role;
grant select on equipment_client_history to authenticated;
grant select,insert,update,delete on equipment_client_history to service_role;
grant select on equipment_types to authenticated;
grant select,insert,update,delete on equipment_types to service_role;
grant select on equipment to authenticated;
grant select,insert,update,delete on equipment to service_role;
grant select on failure_classifications to authenticated;
grant select,insert,update,delete on failure_classifications to service_role;
grant select on fin_ajustes to authenticated;
grant select,insert,update,delete on fin_ajustes to service_role;
grant select on fin_boletos to authenticated;
grant select,insert,update,delete on fin_boletos to service_role;
grant select on fin_categorias to authenticated;
grant select,insert,update,delete on fin_categorias to service_role;
grant select on fin_contas_auvo to authenticated;
grant select,insert,update,delete on fin_contas_auvo to service_role;
grant select on fin_envios to authenticated;
grant select,insert,update,delete on fin_envios to service_role;
grant select on fin_eventos to authenticated;
grant select,insert,update,delete on fin_eventos to service_role;
grant select on fin_historico to authenticated;
grant select,insert,update,delete on fin_historico to service_role;
grant select on fin_movimentacoes to authenticated;
grant select,insert,update,delete on fin_movimentacoes to service_role;
grant select on fin_painel_nomes to authenticated;
grant select,insert,update,delete on fin_painel_nomes to service_role;
grant select on fin_painel to authenticated;
grant select,insert,update,delete on fin_painel to service_role;
grant select on fin_regras to authenticated;
grant select,insert,update,delete on fin_regras to service_role;
grant select on fin_sincronizacoes to authenticated;
grant select,insert,update,delete on fin_sincronizacoes to service_role;
grant select on historical_attendance_activities to authenticated;
grant select,insert,update,delete on historical_attendance_activities to service_role;
grant select on historical_attendance_equipment to authenticated;
grant select,insert,update,delete on historical_attendance_equipment to service_role;
grant select on historical_attendance_executors to authenticated;
grant select,insert,update,delete on historical_attendance_executors to service_role;
grant select on historical_attendances to authenticated;
grant select,insert,update,delete on historical_attendances to service_role;
grant select on integration_outbox to authenticated;
grant select,insert,update,delete on integration_outbox to service_role;
grant select,insert,delete on laudo_avisos to authenticated;
grant select,insert,update,delete on laudo_avisos to service_role;
grant select,insert,update on laudo_contatos to authenticated;
grant select,insert,update,delete on laudo_contatos to service_role;
grant select,insert,update,delete on laudos to authenticated;
grant select,insert,update,delete on laudos to service_role;
grant select on launch_requests to authenticated;
grant select,insert,update,delete on launch_requests to service_role;
grant select on maintenance_case_visits to authenticated;
grant select,insert,update,delete on maintenance_case_visits to service_role;
grant select on maintenance_cases to authenticated;
grant select,insert,update,delete on maintenance_cases to service_role;
grant select on maintenance_cycles to authenticated;
grant select,insert,update,delete on maintenance_cycles to service_role;
grant select on move_attachments to authenticated;
grant select,insert,update,delete on move_attachments to service_role;
grant select,insert,update on move_clients to authenticated;
grant select,insert,update,delete on move_clients to service_role;
grant select,insert,update on move_equipment_models to authenticated;
grant select,insert,update,delete on move_equipment_models to service_role;
grant select,insert,update on move_norm_catalog to authenticated;
grant select,insert,update,delete on move_norm_catalog to service_role;
grant select,delete on move_proposals to authenticated;
grant select,insert,update,delete on move_proposals to service_role;
grant select on move_revisions to authenticated;
grant select,insert,update,delete on move_revisions to service_role;
grant select,insert,update on move_service_catalog to authenticated;
grant select,insert,update,delete on move_service_catalog to service_role;
grant select on move_settings to authenticated;
grant select,insert,update,delete on move_settings to service_role;
grant select on move_status_events to authenticated;
grant select,insert,update,delete on move_status_events to service_role;
grant select,delete on plan_items to authenticated;
grant select,insert,update,delete on plan_items to service_role;
grant select on plan_versions to authenticated;
grant select,insert,update,delete on plan_versions to service_role;
grant select on profiles to authenticated;
grant select,insert,update,delete on profiles to service_role;
grant select on scheduled_occurrences to authenticated;
grant select,insert,update,delete on scheduled_occurrences to service_role;
grant select on service_types to authenticated;
grant select,insert,update,delete on service_types to service_role;
grant select,insert,update,delete on signature_requests to service_role;
grant select on technical_pending to authenticated;
grant select,insert,update,delete on technical_pending to service_role;
grant select on vendas_ajustes to authenticated;
grant select,insert,update,delete on vendas_ajustes to service_role;
grant select on vendas_buscas to authenticated;
grant select,insert,update,delete on vendas_buscas to service_role;
grant select on vendas_licitacoes to authenticated;
grant select,insert,update,delete on vendas_licitacoes to service_role;
grant select,delete on vendas_negocios to authenticated;
grant select,insert,update,delete on vendas_negocios to service_role;
grant select,insert,update,delete on vendas_paginas to service_role;
grant select on visit_amendments to authenticated;
grant select,insert,update,delete on visit_amendments to service_role;
grant select on visit_book_records to authenticated;
grant select,insert,update,delete on visit_book_records to service_role;
grant select on visit_item_results to authenticated;
grant select,insert,update,delete on visit_item_results to service_role;
grant select on visit_os_reviews to authenticated;
grant select,insert,update,delete on visit_os_reviews to service_role;
grant select on visits to authenticated;
grant select,insert,update,delete on visits to service_role;
--@ 82
grant insert (active,equipment_id,client_id,starts_on,ends_on) on contracts to authenticated;
grant update (ends_on,starts_on,active) on contracts to authenticated;
grant insert (equipment_id,client_id,valid_from) on equipment_client_history to authenticated;
grant update (valid_until) on equipment_client_history to authenticated;
grant insert (mobile,name) on equipment_types to authenticated;
grant update (name,mobile) on equipment_types to authenticated;
grant insert (client_id,technical_notes,type_id,name,asset_code,installation_status,manufacturer_model,internal_code,registry_reviewed_at) on equipment to authenticated;
grant update (technical_notes,registry_reviewed_at,asset_code,name,type_id,client_id,manufacturer_model,installation_status,active) on equipment to authenticated;
grant insert (first_competence,trigger_date,equipment_id,type_id,contract_id,trigger_kind,plan_version_id) on maintenance_cycles to authenticated;
grant insert (client_id,id,title,client_snapshot,content,status) on move_proposals to authenticated;
grant update (status,title,content,client_snapshot,client_id) on move_proposals to authenticated;
grant insert (acceptance_criteria,plan_version_id,code,description,interval_months,sort_order,subsystem) on plan_items to authenticated;
grant update (interval_months,subsystem,code,sort_order,description,acceptance_criteria) on plan_items to authenticated;
grant insert (type_id,version,source_reference,title) on plan_versions to authenticated;
grant update (source_reference,title,status) on plan_versions to authenticated;
grant update (name,active,role) on profiles to authenticated;
grant insert (plan_version_id,competence,item_id,cycle_id) on scheduled_occurrences to authenticated;
grant select (signed_at,visit_id,id) on signature_requests to authenticated;
grant update (servicos_ocultos,raio_km) on vendas_ajustes to authenticated;
grant update (situacao) on vendas_licitacoes to authenticated;
grant insert (email,cliente,servico,contato,telefone,origem,valor,etapa,proximo_contato,observacoes) on vendas_negocios to authenticated;
grant update (origem,etapa,cliente,proximo_contato,servico,valor,email,contato,observacoes,telefone) on vendas_negocios to authenticated;
--@ 83
grant usage,select on sequence fin_boletos_numero to service_role;
grant usage,select on sequence fin_eventos_id_seq to anon;
grant usage,select on sequence fin_eventos_id_seq to authenticated;
grant usage,select on sequence fin_eventos_id_seq to service_role;
grant usage,select on sequence fin_historico_id_seq to anon;
grant usage,select on sequence fin_historico_id_seq to authenticated;
grant usage,select on sequence fin_historico_id_seq to service_role;
grant usage,select on sequence vendas_buscas_id_seq to anon;
grant usage,select on sequence vendas_buscas_id_seq to authenticated;
grant usage,select on sequence vendas_buscas_id_seq to service_role;
--@ 90
grant execute on function fin_cancelar_fila() to authenticated;
grant execute on function fin_cancelar_fila() to service_role;
grant execute on function fin_classificar(uuid[],uuid,text,text) to authenticated;
grant execute on function fin_classificar(uuid[],uuid,text,text) to service_role;
grant execute on function fin_criar_boleto(uuid,jsonb) to authenticated;
grant execute on function fin_criar_boleto(uuid,jsonb) to service_role;
grant execute on function fin_criar_envios(uuid[],bigint) to authenticated;
grant execute on function fin_criar_envios(uuid[],bigint) to service_role;
grant execute on function fin_criar_regra(text,text,bigint,uuid) to authenticated;
grant execute on function fin_criar_regra(text,text,bigint,uuid) to service_role;
grant execute on function fin_descartar_boleto(uuid) to authenticated;
grant execute on function fin_descartar_boleto(uuid) to service_role;
grant execute on function fin_excluir_regra(uuid) to authenticated;
grant execute on function fin_excluir_regra(uuid) to service_role;
grant execute on function fin_importar_arquivo(jsonb) to authenticated;
grant execute on function fin_importar_arquivo(jsonb) to service_role;
grant execute on function fin_liberar_envio(boolean) to authenticated;
grant execute on function fin_liberar_envio(boolean) to service_role;
grant execute on function fin_painel_ensinar(text,text,uuid,boolean,text) to authenticated;
grant execute on function fin_painel_ensinar(text,text,uuid,boolean,text) to service_role;
grant execute on function fin_pedir_cancelamento_boleto(uuid,text) to authenticated;
grant execute on function fin_pedir_cancelamento_boleto(uuid,text) to service_role;
grant execute on function fin_privado.autorizado() to authenticated;
grant execute on function fin_resolver_incerto(uuid,bigint,text) to authenticated;
grant execute on function fin_resolver_incerto(uuid,bigint,text) to service_role;
grant execute on function fin_salvar_categoria(uuid,text,text,boolean,boolean) to authenticated;
grant execute on function fin_salvar_categoria(uuid,text,text,boolean,boolean) to service_role;
grant execute on function fin_srv_boletos_a_consultar(integer) to service_role;
grant execute on function fin_srv_cadastros_auvo(jsonb,uuid,uuid) to service_role;
grant execute on function fin_srv_cancelamento_recusado(uuid,text) to service_role;
grant execute on function fin_srv_concluir_boleto(uuid,text,text,text) to service_role;
grant execute on function fin_srv_concluir_envio(uuid,text,bigint,text) to service_role;
grant execute on function fin_srv_contas_auvo(date,date,jsonb) to service_role;
grant execute on function fin_srv_historico(date,date,jsonb) to service_role;
grant execute on function fin_srv_importar(jsonb) to service_role;
grant execute on function fin_srv_painel(bigint,text) to service_role;
grant execute on function fin_srv_reservar_boleto(uuid) to service_role;
grant execute on function fin_srv_reservar_envio() to service_role;
grant execute on function fin_srv_sincronizacao(text,boolean,integer,text,date,date) to service_role;
grant execute on function fin_srv_situacao_boleto(uuid,jsonb) to service_role;
grant execute on function fin_tenho_acesso() to authenticated;
grant execute on function fin_tenho_acesso() to service_role;
grant execute on function fin_vincular(uuid,bigint) to authenticated;
grant execute on function fin_vincular(uuid,bigint) to service_role;
grant execute on function move_backup_create() to authenticated;
grant execute on function move_backup_create() to service_role;
grant execute on function move_backup_export(uuid) to authenticated;
grant execute on function move_backup_export(uuid) to service_role;
grant execute on function move_backup_list() to authenticated;
grant execute on function move_backup_list() to service_role;
grant execute on function move_delete_drafts(jsonb) to authenticated;
grant execute on function move_delete_drafts(jsonb) to service_role;
grant execute on function move_finalize_proposal(uuid,timestamp with time zone) to authenticated;
grant execute on function move_finalize_proposal(uuid,timestamp with time zone) to service_role;
grant execute on function move_finish_revision(uuid,timestamp with time zone) to authenticated;
grant execute on function move_finish_revision(uuid,timestamp with time zone) to service_role;
grant execute on function move_set_commercial_status(uuid,timestamp with time zone,text) to authenticated;
grant execute on function move_set_commercial_status(uuid,timestamp with time zone,text) to service_role;
grant execute on function move_start_revision(uuid,timestamp with time zone) to authenticated;
grant execute on function move_start_revision(uuid,timestamp with time zone) to service_role;
grant execute on function pcm_add_visit_amendment(uuid,text,text) to authenticated;
grant execute on function pcm_add_visit_amendment(uuid,text,text) to service_role;
grant execute on function pcm_auvo_claim(uuid) to service_role;
grant execute on function pcm_auvo_retry() to authenticated;
grant execute on function pcm_auvo_retry() to service_role;
grant execute on function pcm_cancel_launch_request(uuid,text) to authenticated;
grant execute on function pcm_cancel_launch_request(uuid,text) to service_role;
grant execute on function pcm_case_snapshot() to authenticated;
grant execute on function pcm_case_snapshot() to service_role;
grant execute on function pcm_check_visit_times(uuid,uuid,timestamp with time zone,timestamp with time zone) to service_role;
grant execute on function pcm_check_visit_times(uuid,uuid,timestamp with time zone,timestamp with time zone) to authenticated;
grant execute on function pcm_create_contract(uuid,uuid,uuid,date,date,boolean,text) to authenticated;
grant execute on function pcm_create_contract(uuid,uuid,uuid,date,date,boolean,text) to service_role;
grant execute on function pcm_create_launch_request(uuid,uuid,date,text) to authenticated;
grant execute on function pcm_create_launch_request(uuid,uuid,date,text) to service_role;
grant execute on function pcm_cron_ok(text) to service_role;
grant execute on function pcm_delete_visit(uuid) to authenticated;
grant execute on function pcm_delete_visit(uuid) to service_role;
grant execute on function pcm_edit_visit(uuid,jsonb) to authenticated;
grant execute on function pcm_edit_visit(uuid,jsonb) to service_role;
grant execute on function pcm_finish_corrective(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,text,text,text,text,jsonb,jsonb,uuid) to authenticated;
grant execute on function pcm_finish_corrective(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,text,text,text,text,jsonb,jsonb,uuid) to service_role;
grant execute on function pcm_finish_corrective(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,text,text,text,text,jsonb,jsonb) to service_role;
grant execute on function pcm_finish_corrective(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,text,text,text,text,jsonb,jsonb) to authenticated;
grant execute on function pcm_finish_documented(text,jsonb,boolean) to authenticated;
grant execute on function pcm_finish_documented(text,jsonb,boolean) to service_role;
grant execute on function pcm_finish_installation(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,text,text) to authenticated;
grant execute on function pcm_finish_installation(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,text,text) to service_role;
grant execute on function pcm_finish_installation(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,text,text,uuid) to service_role;
grant execute on function pcm_finish_installation(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,text,text,uuid) to authenticated;
grant execute on function pcm_finish_other(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,text,text,text,text,jsonb,jsonb,uuid,uuid) to authenticated;
grant execute on function pcm_finish_other(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,text,text,text,text,jsonb,jsonb,uuid,uuid) to service_role;
grant execute on function pcm_finish_preventive(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,jsonb,text,text) to service_role;
grant execute on function pcm_finish_preventive(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,jsonb,text,text) to authenticated;
grant execute on function pcm_finish_requested(uuid,text,jsonb,boolean) to authenticated;
grant execute on function pcm_finish_requested(uuid,text,jsonb,boolean) to service_role;
grant execute on function pcm_finish_signed(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,jsonb,text,text,jsonb,text) to service_role;
grant execute on function pcm_finish_signed(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,jsonb,text,text,jsonb,text,uuid,uuid[]) to authenticated;
grant execute on function pcm_finish_signed(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,jsonb,text,text,jsonb,text,uuid,uuid[]) to service_role;
grant execute on function pcm_finish_signed(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,jsonb,text,text,jsonb,text) to authenticated;
grant execute on function pcm_finish_with_resolutions(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,jsonb,text,text,jsonb) to authenticated;
grant execute on function pcm_finish_with_resolutions(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,jsonb,text,text,jsonb) to service_role;
grant execute on function pcm_generate_schedule() to authenticated;
grant execute on function pcm_generate_schedule() to service_role;
grant execute on function pcm_import_plan(uuid,text,text,jsonb) to authenticated;
grant execute on function pcm_import_plan(uuid,text,text,jsonb) to service_role;
grant execute on function pcm_integrity_report() to authenticated;
grant execute on function pcm_integrity_report() to service_role;
grant execute on function pcm_manage_equipment_link(uuid,uuid,text) to authenticated;
grant execute on function pcm_manage_equipment_link(uuid,uuid,text) to service_role;
grant execute on function pcm_management_snapshot() to authenticated;
grant execute on function pcm_management_snapshot() to service_role;
grant execute on function pcm_os_data(uuid) to authenticated;
grant execute on function pcm_os_data(uuid) to service_role;
grant execute on function pcm_private.add_visit_amendment(uuid,text,text) to authenticated;
grant execute on function pcm_private.cancel_launch_request(uuid,text) to authenticated;
grant execute on function pcm_private.check_visit_context(uuid,uuid,uuid) to authenticated;
grant execute on function pcm_private.check_visit_times(uuid,uuid,timestamp with time zone,timestamp with time zone) to authenticated;
grant execute on function pcm_private.create_launch_request(uuid,uuid,date,text) to authenticated;
grant execute on function pcm_private.delete_visit(uuid) to authenticated;
grant execute on function pcm_private.edit_visit(uuid,jsonb) to authenticated;
grant execute on function pcm_private.equipment_busy(uuid) to anon;
grant execute on function pcm_private.equipment_busy(uuid) to authenticated;
grant execute on function pcm_private.equipment_busy(uuid) to service_role;
grant execute on function pcm_private.finish_corrective(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,text,text,text,text,jsonb,jsonb) to authenticated;
grant execute on function pcm_private.finish_installation(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,text,text) to authenticated;
grant execute on function pcm_private.finish_installation_signed(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,text,text,uuid,text) to authenticated;
grant execute on function pcm_private.finish_other(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,text,text,text,text,jsonb,jsonb,uuid,uuid) to authenticated;
grant execute on function pcm_private.finish_requested(uuid,text,jsonb,boolean) to authenticated;
grant execute on function pcm_private.finish_signed(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,jsonb,text,text,jsonb,text) to authenticated;
grant execute on function pcm_private.finish_with_resolutions(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,jsonb,text,text,jsonb) to authenticated;
grant execute on function pcm_private.guard_classification() to anon;
grant execute on function pcm_private.guard_classification() to authenticated;
grant execute on function pcm_private.guard_classification() to service_role;
grant execute on function pcm_private.guard_plan() to anon;
grant execute on function pcm_private.guard_plan() to authenticated;
grant execute on function pcm_private.guard_plan() to service_role;
grant execute on function pcm_private.integrity_report() to authenticated;
grant execute on function pcm_private.is_admin() to authenticated;
grant execute on function pcm_private.mark_client_dirty() to anon;
grant execute on function pcm_private.mark_client_dirty() to authenticated;
grant execute on function pcm_private.mark_client_dirty() to service_role;
grant execute on function pcm_private.mark_equipment_dirty() to anon;
grant execute on function pcm_private.mark_equipment_dirty() to authenticated;
grant execute on function pcm_private.mark_equipment_dirty() to service_role;
grant execute on function pcm_private.pcm_finish_preventive(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,jsonb,text,text) to service_role;
grant execute on function pcm_private.pcm_finish_preventive(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,jsonb,text,text) to authenticated;
grant execute on function pcm_private.record_failure_classification(uuid,jsonb) to authenticated;
grant execute on function pcm_private.record_visit_book(uuid,boolean) to authenticated;
grant execute on function pcm_private.regularize_equipment(uuid,uuid,uuid,text,text) to authenticated;
grant execute on function pcm_private.resolve_book(uuid,text) to authenticated;
grant execute on function pcm_private.review_failure(uuid,text,text,text) to authenticated;
grant execute on function pcm_private.save_maintenance_case(uuid,uuid,text,timestamp with time zone,text,text,integer,integer,uuid[],uuid,text) to authenticated;
grant execute on function pcm_private.save_os_review(uuid,integer,integer,jsonb) to authenticated;
grant execute on function pcm_private.set_auvo_mapping(uuid,text) to authenticated;
grant execute on function pcm_private.set_pending_followup(uuid,text,text) to authenticated;
grant execute on function pcm_private.set_visit_service_status() to anon;
grant execute on function pcm_private.set_visit_service_status() to authenticated;
grant execute on function pcm_private.set_visit_service_status() to service_role;
grant execute on function pcm_private.validate_contract() to anon;
grant execute on function pcm_private.validate_contract() to authenticated;
grant execute on function pcm_private.validate_contract() to service_role;
grant execute on function pcm_regularize_equipment(uuid,uuid,uuid,text,text) to authenticated;
grant execute on function pcm_regularize_equipment(uuid,uuid,uuid,text,text) to service_role;
grant execute on function pcm_resolve_book(uuid,text) to authenticated;
grant execute on function pcm_resolve_book(uuid,text) to service_role;
grant execute on function pcm_review_failure(uuid,text,text,text) to authenticated;
grant execute on function pcm_review_failure(uuid,text,text,text) to service_role;
grant execute on function pcm_save_client(uuid,text,text,text,text,text,text,text,text,boolean) to service_role;
grant execute on function pcm_save_client(uuid,text,text,text,text,text,text,text,text,boolean) to authenticated;
grant execute on function pcm_save_equipment(uuid,uuid,text,text,text,text,uuid,text) to authenticated;
grant execute on function pcm_save_equipment(uuid,uuid,text,text,text,text,uuid,text) to service_role;
grant execute on function pcm_save_maintenance_case(uuid,uuid,text,timestamp with time zone,text,text,integer,integer,uuid[],uuid,text) to service_role;
grant execute on function pcm_save_maintenance_case(uuid,uuid,text,timestamp with time zone,text,text,integer,integer,uuid[],uuid,text) to authenticated;
grant execute on function pcm_save_os_review(uuid,integer,integer,jsonb) to authenticated;
grant execute on function pcm_save_os_review(uuid,integer,integer,jsonb) to service_role;
grant execute on function pcm_save_plan(uuid,text,text,jsonb) to authenticated;
grant execute on function pcm_save_plan(uuid,text,text,jsonb) to service_role;
grant execute on function pcm_save_service(uuid,text,boolean) to authenticated;
grant execute on function pcm_save_service(uuid,text,boolean) to service_role;
grant execute on function pcm_set_auvo_mapping(uuid,text) to authenticated;
grant execute on function pcm_set_auvo_mapping(uuid,text) to service_role;
grant execute on function pcm_set_pending_followup(uuid,text,text) to authenticated;
grant execute on function pcm_set_pending_followup(uuid,text,text) to service_role;
grant execute on function pcm_test_orphan_paths() to authenticated;
grant execute on function pcm_test_orphan_paths() to service_role;
grant execute on function vendas_buscar_agora() to authenticated;
grant execute on function vendas_buscar_agora() to service_role;
grant execute on function vendas_privado.autorizado() to authenticated;
grant execute on function vendas_srv_falhou(bigint,text,integer,integer) to service_role;
grant execute on function vendas_srv_reservar(integer) to service_role;
grant execute on function vendas_srv_salvar(bigint,text,integer,integer,integer,integer,jsonb) to service_role;
grant execute on function vendas_srv_segredo_ok(text) to service_role;
grant execute on function vendas_tenho_acesso() to authenticated;
grant execute on function vendas_tenho_acesso() to service_role;
grant execute on function vendas_ter_interesse(text) to authenticated;
grant execute on function vendas_ter_interesse(text) to service_role;
--@ 95
insert into storage.buckets(id,name,public) values ('move-proposal-files','move-proposal-files',false);
insert into storage.buckets(id,name,public) values ('pcm-attachments','pcm-attachments',false);
--@ 96
-- 06b-3: plano do dia compartilhado entre aparelhos e visível ao técnico.
-- APLICADA NA PRODUÇÃO em 26/12/2026, com aprovação de Alex. Aditiva: não altera tabela existente.
-- Ensaiada em tests/plano-compartilhado.test.mjs. Retorno: 041-plano-do-dia-retorno.sql.
create table public.plan_day_items (
  -- Mesma chave da tela: 'p-<equipamento>|AAAA-MM' (preventiva), 't-<pendência>' ou 'e-<número>' (encaixe).
  id text primary key check (id ~ '^(p-[0-9a-f-]{36}\|\d{4}-\d{2}|t-[0-9a-f-]{36}|e-\d{1,20})$'),
  day date not null,
  note text not null default '' check (length(note) <= 200),
  -- Vazio: aparece para todos os técnicos ativos.
  technician_id uuid references public.profiles(id),
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now(),
  check ((id like 'e-%') = (note <> ''))
);
create index plan_day_items_day on public.plan_day_items (day);
alter table public.plan_day_items enable row level security;
revoke all on public.plan_day_items from anon, authenticated;
grant select on public.plan_day_items to authenticated;
grant select, insert, update, delete on public.plan_day_items to service_role;

create policy plan_day_read on public.plan_day_items for select to authenticated using (
  (select pcm_private.is_admin())
  or ((technician_id is null or technician_id = (select auth.uid()))
      and day >= (now() at time zone 'America/Sao_Paulo')::date - 7
      and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active and p.role = 'technician'))
);

-- Única forma de gravar pela tela. Sem dia, tira do plano (só a marcação; o serviço continua aberto).
create function public.pcm_set_plan_item(p_id text, p_day date, p_note text default '', p_technician uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if p_day is null then
    delete from public.plan_day_items where id = p_id;
    return;
  end if;
  if p_technician is not null and not exists (select 1 from public.profiles where id = p_technician and active and role = 'technician') then
    raise exception 'Técnico indisponível';
  end if;
  insert into public.plan_day_items (id, day, note, technician_id, updated_by)
  values (p_id, p_day, coalesce(trim(p_note), ''), p_technician, (select auth.uid()))
  on conflict (id) do update set day = excluded.day, note = excluded.note, technician_id = excluded.technician_id, updated_by = excluded.updated_by, updated_at = now();
end $$;
revoke all on function public.pcm_set_plan_item(text, date, text, uuid) from public, anon;
grant execute on function public.pcm_set_plan_item(text, date, text, uuid) to authenticated;
--@ 97
-- 11: patrimônio de ferramentas, com entrega, transferência, devolução, perda e aceite do termo.
-- APLICADA NA PRODUÇÃO em 26/12/2026, com aprovação de Alex. Aditiva: não altera tabela existente.
-- Ensaiada em tests/ferramentas-banco.test.mjs. Fotos e tela ficam para depois. Retorno: 042-ferramentas-retorno.sql.
create table public.tools (
  id uuid primary key default gen_random_uuid(),
  -- O que vai no QR da etiqueta.
  code text not null unique check (code ~ '^[A-Z0-9-]{3,30}$'),
  name text not null check (length(trim(name)) between 1 and 120),
  serial_number text not null default '' check (length(serial_number) <= 80),
  condition text not null default 'boa' check (condition in ('boa','desgastada','danificada')),
  calibration_due date,
  holder_id uuid references public.profiles(id),
  lost boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
-- Histórico: só acrescenta. Nenhum registro gera desconto ou cobrança.
create table public.tool_movements (
  id bigint generated always as identity primary key,
  tool_id uuid not null references public.tools(id),
  kind text not null check (kind in ('entrega','transferencia','devolucao','perda','recuperacao')),
  from_id uuid references public.profiles(id),
  to_id uuid references public.profiles(id),
  condition text not null check (condition in ('boa','desgastada','danificada')),
  note text not null default '' check (length(note) <= 500),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);
create index tool_movements_tool on public.tool_movements (tool_id, id desc);

create function pcm_private.tool_history_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  -- A única mudança permitida é o aceite de quem recebeu, uma vez.
  if tg_op = 'UPDATE' and old.accepted_at is null and new.accepted_at is not null
     and (to_jsonb(new) - 'accepted_at') = (to_jsonb(old) - 'accepted_at') then return new; end if;
  raise exception 'O histórico de ferramentas não pode ser alterado nem apagado';
end $$;
create trigger tool_history_guard before update or delete on public.tool_movements for each row execute function pcm_private.tool_history_guard();

alter table public.tools enable row level security;
alter table public.tool_movements enable row level security;
revoke all on public.tools, public.tool_movements from anon, authenticated;
grant select on public.tools, public.tool_movements to authenticated;
grant select, insert, update on public.tools, public.tool_movements to service_role;
create policy tools_read on public.tools for select to authenticated using (
  (select pcm_private.is_admin())
  or (holder_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active)));
create policy tool_movements_read on public.tool_movements for select to authenticated using (
  (select pcm_private.is_admin())
  or ((to_id = (select auth.uid()) or from_id = (select auth.uid())) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active)));

create function public.pcm_save_tool(p_id uuid, p_code text, p_name text, p_serial text, p_calibration date, p_active boolean default true)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if p_id is null then
    insert into public.tools (code, name, serial_number, calibration_due, active) values (upper(trim(p_code)), trim(p_name), coalesce(trim(p_serial), ''), p_calibration, p_active) returning id into v;
  else
    if not p_active and exists (select 1 from public.tools where id = p_id and holder_id is not null) then raise exception 'Registre a devolução antes de desativar'; end if;
    update public.tools set code = upper(trim(p_code)), name = trim(p_name), serial_number = coalesce(trim(p_serial), ''), calibration_due = p_calibration, active = p_active where id = p_id returning id into v;
    if v is null then raise exception 'Ferramenta não encontrada'; end if;
  end if;
  return v;
end $$;

-- p_expected_holder é o responsável que a pessoa viu na tela: se mudou, nada é gravado (evita repetir o toque).
create function public.pcm_move_tool(p_tool uuid, p_kind text, p_expected_holder uuid, p_to uuid, p_condition text, p_note text default '')
returns bigint language plpgsql security definer set search_path = '' as $$
declare t public.tools; v bigint;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  select * into t from public.tools where id = p_tool and active for update;
  if t.id is null then raise exception 'Ferramenta indisponível'; end if;
  if t.holder_id is distinct from p_expected_holder then raise exception 'O responsável mudou. Atualize e confira de novo'; end if;
  if (p_kind = 'entrega' and (t.holder_id is not null or p_to is null or t.lost))
     or (p_kind = 'transferencia' and (t.holder_id is null or p_to is null or p_to = t.holder_id or t.lost))
     or (p_kind = 'devolucao' and (t.holder_id is null or p_to is not null or t.lost))
     or (p_kind = 'perda' and (p_to is not null or t.lost or coalesce(trim(p_note), '') = ''))
     or (p_kind = 'recuperacao' and (p_to is not null or not t.lost)) then
    raise exception 'Movimentação incompatível com a situação da ferramenta';
  end if;
  if p_to is not null and not exists (select 1 from public.profiles where id = p_to and active) then raise exception 'Pessoa indisponível'; end if;
  insert into public.tool_movements (tool_id, kind, from_id, to_id, condition, note, created_by)
  values (p_tool, p_kind, t.holder_id, p_to, p_condition, coalesce(trim(p_note), ''), (select auth.uid())) returning id into v;
  -- A perda mantém quem estava com ela, para a apuração.
  update public.tools set holder_id = case when p_kind = 'perda' then t.holder_id else p_to end, condition = p_condition,
    lost = case p_kind when 'perda' then true when 'recuperacao' then false else t.lost end where id = p_tool;
  return v;
end $$;

-- Termo de responsabilidade: só quem recebeu aceita, e só a entrega que ainda está valendo.
create function public.pcm_accept_tool(p_movement bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.tool_movements m set accepted_at = now()
   where m.id = p_movement and m.to_id = (select auth.uid()) and m.accepted_at is null
     and m.id = (select max(x.id) from public.tool_movements x where x.tool_id = m.tool_id)
     and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active);
  if not found then raise exception 'Não há termo pendente para você nesta movimentação'; end if;
end $$;

revoke all on function public.pcm_save_tool(uuid, text, text, text, date, boolean), public.pcm_move_tool(uuid, text, uuid, uuid, text, text), public.pcm_accept_tool(bigint), pcm_private.tool_history_guard() from public, anon;
grant execute on function public.pcm_save_tool(uuid, text, text, text, date, boolean), public.pcm_move_tool(uuid, text, uuid, uuid, text, text), public.pcm_accept_tool(bigint) to authenticated;
--@ 98
-- 10: segurança do trabalho. Entrega de EPI e registros com validade (treinamento, autorização, ASO).
-- APLICADA NA PRODUÇÃO em 26/12/2026, com aprovação de Alex. Aditiva: não altera tabela existente.
-- Ensaiada em tests/seguranca-banco.test.mjs. Telas, APR, PT, ocorrências e anexos ficam para depois. Retorno: 043-seguranca-trabalho-retorno.sql.
-- Do ASO guarda só data e validade: nenhum resultado ou dado clínico.
create table public.safety_records (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles(id),
  kind text not null check (kind in ('epi','treinamento','autorizacao','aso')),
  title text not null check (length(trim(title)) between 1 and 120),
  issued_on date not null,
  expires_on date check (expires_on >= issued_on),
  -- CA do EPI, número do certificado ou referência do documento.
  reference text not null default '' check (length(reference) <= 80),
  note text not null default '' check (length(note) <= 500),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  -- Recebimento confirmado pela própria pessoa.
  acknowledged_at timestamptz,
  -- Registro errado não se apaga: anula-se com motivo.
  voided_at timestamptz,
  void_reason text check (length(trim(void_reason)) between 3 and 200)
);
create index safety_records_profile on public.safety_records (profile_id, expires_on);

create function pcm_private.safety_record_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.voided_at is null
     and (to_jsonb(new) - array['acknowledged_at','voided_at','void_reason']) = (to_jsonb(old) - array['acknowledged_at','voided_at','void_reason'])
     and (old.acknowledged_at is null or new.acknowledged_at is not distinct from old.acknowledged_at) then return new; end if;
  raise exception 'O registro de segurança não pode ser alterado nem apagado';
end $$;
create trigger safety_record_guard before update or delete on public.safety_records for each row execute function pcm_private.safety_record_guard();

alter table public.safety_records enable row level security;
revoke all on public.safety_records from anon, authenticated;
grant select on public.safety_records to authenticated;
grant select, insert, update on public.safety_records to service_role;
create policy safety_records_read on public.safety_records for select to authenticated using (
  (select pcm_private.is_admin())
  or (profile_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active)));

create function public.pcm_add_safety_record(p_profile uuid, p_kind text, p_title text, p_issued date, p_expires date, p_reference text default '', p_note text default '')
returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = p_profile and active) then raise exception 'Pessoa indisponível'; end if;
  if exists (select 1 from public.safety_records where profile_id = p_profile and kind = p_kind and title = trim(p_title) and issued_on = p_issued and voided_at is null) then
    raise exception 'Este registro já foi lançado';
  end if;
  insert into public.safety_records (profile_id, kind, title, issued_on, expires_on, reference, note, created_by)
  values (p_profile, p_kind, trim(p_title), p_issued, p_expires, coalesce(trim(p_reference), ''), coalesce(trim(p_note), ''), (select auth.uid())) returning id into v;
  return v;
end $$;

create function public.pcm_void_safety_record(p_id bigint, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  update public.safety_records set voided_at = now(), void_reason = trim(p_reason) where id = p_id and voided_at is null and length(trim(p_reason)) >= 3;
  if not found then raise exception 'Informe o motivo; um registro só é anulado uma vez'; end if;
end $$;

create function public.pcm_acknowledge_safety_record(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.safety_records set acknowledged_at = now()
   where id = p_id and profile_id = (select auth.uid()) and acknowledged_at is null and voided_at is null
     and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active);
  if not found then raise exception 'Não há confirmação pendente para você neste registro'; end if;
end $$;

revoke all on function public.pcm_add_safety_record(uuid, text, text, date, date, text, text), public.pcm_void_safety_record(bigint, text), public.pcm_acknowledge_safety_record(bigint), pcm_private.safety_record_guard() from public, anon;
grant execute on function public.pcm_add_safety_record(uuid, text, text, date, date, text, text), public.pcm_void_safety_record(bigint, text), public.pcm_acknowledge_safety_record(bigint) to authenticated;
--@ 99
-- 10-2: ocorrências de segurança (quase acidente, condição insegura, incidente, acidente).
-- APLICADA NA PRODUÇÃO em 26/12/2026 (~23h40), após backup com restauração conferida. Aditiva: não altera tabela existente. Ensaiada em tests/ocorrencias-banco.test.mjs.
-- Retorno: 044-ocorrencias-retorno.sql.
-- É registro interno: não substitui CAT nem outra comunicação legal, e não guarda dado de saúde.
create table public.safety_incidents (
  id bigint generated always as identity primary key,
  reported_by uuid not null references public.profiles(id),
  happened_on date not null,
  kind text not null check (kind in ('quase_acidente','condicao_insegura','incidente','acidente')),
  place text not null check (length(trim(place)) between 1 and 160),
  description text not null check (length(trim(description)) between 10 and 1500),
  immediate_action text not null default '' check (length(immediate_action) <= 500),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references public.profiles(id),
  action_taken text check (length(trim(action_taken)) between 3 and 1000),
  check ((closed_at is null) = (closed_by is null) and (closed_at is null) = (action_taken is null))
);
create index safety_incidents_reporter on public.safety_incidents (reported_by, happened_on);

create function pcm_private.safety_incident_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.closed_at is null and new.closed_at is not null
     and (to_jsonb(new) - array['closed_at','closed_by','action_taken']) = (to_jsonb(old) - array['closed_at','closed_by','action_taken']) then return new; end if;
  raise exception 'A ocorrência registrada não pode ser alterada nem apagada';
end $$;
create trigger safety_incident_guard before update or delete on public.safety_incidents for each row execute function pcm_private.safety_incident_guard();

alter table public.safety_incidents enable row level security;
revoke all on public.safety_incidents from anon, authenticated;
grant select on public.safety_incidents to authenticated;
grant select, insert, update on public.safety_incidents to service_role;
create policy safety_incidents_read on public.safety_incidents for select to authenticated using (
  (select pcm_private.is_admin())
  or (reported_by = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active)));

create function public.pcm_report_incident(p_happened date, p_kind text, p_place text, p_description text, p_action text default '')
returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  if not exists (select 1 from public.profiles where id = (select auth.uid()) and active) then raise exception 'Acesso restrito à equipe' using errcode = '42501'; end if;
  if p_happened > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data não pode ser futura'; end if;
  if exists (select 1 from public.safety_incidents where reported_by = (select auth.uid()) and happened_on = p_happened and description = trim(p_description)) then
    raise exception 'Esta ocorrência já foi registrada';
  end if;
  insert into public.safety_incidents (reported_by, happened_on, kind, place, description, immediate_action)
  values ((select auth.uid()), p_happened, p_kind, trim(p_place), trim(p_description), coalesce(trim(p_action), '')) returning id into v;
  return v;
end $$;

create function public.pcm_close_incident(p_id bigint, p_action text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  update public.safety_incidents set closed_at = now(), closed_by = (select auth.uid()), action_taken = trim(p_action)
   where id = p_id and closed_at is null and length(trim(p_action)) >= 3;
  if not found then raise exception 'Informe a providência; uma ocorrência só é encerrada uma vez'; end if;
end $$;

revoke all on function public.pcm_report_incident(date, text, text, text, text), public.pcm_close_incident(bigint, text), pcm_private.safety_incident_guard() from public, anon;
grant execute on function public.pcm_report_incident(date, text, text, text, text), public.pcm_close_incident(bigint, text) to authenticated;
--@ 100
-- 08-3: motivo de perda do negócio. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: uma coluna com padrão vazio; nada existente muda. Retorno: 045-motivo-perda-retorno.sql.
alter table public.vendas_negocios add column motivo_perda text not null default ''
  constraint vendas_negocios_motivo_perda_check check (motivo_perda in ('','Preço','Prazo','Escolheu outra empresa','Cliente desistiu','Sem resposta','Outro'));
grant insert (motivo_perda), update (motivo_perda) on public.vendas_negocios to authenticated;
--@ 101
-- 10-3: APR e permissão de trabalho guardadas. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: não altera tabela existente. Ensaiada em tests/apr-banco.test.mjs. Retorno: 046-apr-guardada-retorno.sql.
-- É a cópia do que foi escrito na tela; a via que vale continua sendo a assinada em papel.
create table public.safety_documents (
  id bigint generated always as identity primary key,
  happened_on date not null,
  place text not null check (length(trim(place)) between 1 and 200),
  activity text not null check (length(trim(activity)) between 1 and 300),
  content jsonb not null check (octet_length(content::text) <= 60000),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create function pcm_private.safety_document_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'A APR guardada não pode ser alterada nem apagada';
end $$;
create trigger safety_document_guard before update or delete on public.safety_documents for each row execute function pcm_private.safety_document_guard();

alter table public.safety_documents enable row level security;
revoke all on public.safety_documents from anon, authenticated;
grant select on public.safety_documents to authenticated;
grant select, insert on public.safety_documents to service_role;
create policy safety_documents_read on public.safety_documents for select to authenticated using ((select pcm_private.is_admin()));

create function public.pcm_save_apr(p_content jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint; d date; local_ text; atividade text;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  d := (p_content->'apr'->>'data')::date;
  local_ := trim(coalesce(p_content->'apr'->>'local', ''));
  atividade := trim(coalesce(p_content->'apr'->>'atividade', ''));
  if d is null or local_ = '' or atividade = '' then raise exception 'Informe local, atividade e data'; end if;
  if exists (select 1 from public.safety_documents where happened_on = d and content = p_content) then raise exception 'Esta APR já está guardada'; end if;
  insert into public.safety_documents (happened_on, place, activity, content, created_by)
  values (d, local_, atividade, p_content, (select auth.uid())) returning id into v;
  return v;
end $$;

revoke all on function public.pcm_save_apr(jsonb), pcm_private.safety_document_guard() from public, anon;
grant execute on function public.pcm_save_apr(jsonb) to authenticated;
--@ 102
-- 09-2: numeração e revisões da inspeção. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: não altera tabela existente. Ensaiada em tests/inspecao-banco.test.mjs. Retorno: 047-inspecao-numerada-retorno.sql.
-- Guarda os textos de cada revisão; as fotos ficam só no aparelho. Não é aprovação nem assinatura técnica.
create table public.inspection_documents (
  id bigint generated always as identity primary key,
  draft_id uuid not null,
  year integer not null,
  seq integer not null check (seq > 0),
  revision integer not null check (revision >= 0),
  client text not null check (length(trim(client)) between 1 and 200),
  equipment text not null check (length(trim(equipment)) between 1 and 200),
  inspected_on date not null,
  content jsonb not null check (octet_length(content::text) <= 200000),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (year, seq, revision),
  unique (draft_id, revision)
);

create function pcm_private.inspection_document_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'A revisão registrada não pode ser alterada nem apagada';
end $$;
create trigger inspection_document_guard before update or delete on public.inspection_documents for each row execute function pcm_private.inspection_document_guard();

alter table public.inspection_documents enable row level security;
revoke all on public.inspection_documents from anon, authenticated;
grant select on public.inspection_documents to authenticated;
grant select, insert on public.inspection_documents to service_role;
create policy inspection_documents_read on public.inspection_documents for select to authenticated using ((select pcm_private.is_admin()));

-- Repetir o mesmo conteúdo devolve a mesma revisão: um toque repetido após falha de rede não duplica.
create function public.pcm_register_inspection(p_draft uuid, p_content jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare ultima public.inspection_documents; a integer; s integer; r integer; d date; cliente text; equip text;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  d := (p_content->>'data')::date;
  cliente := trim(coalesce(p_content->>'cliente', ''));
  equip := trim(coalesce(p_content->>'equipamento', ''));
  if p_draft is null or d is null or cliente = '' or equip = '' then raise exception 'Informe cliente, equipamento e data'; end if;
  perform pg_advisory_xact_lock(hashtext('public.inspection_documents'));
  select * into ultima from public.inspection_documents where draft_id = p_draft order by revision desc limit 1;
  if ultima.id is not null and ultima.content = p_content then
    return jsonb_build_object('ano', ultima.year, 'sequencia', ultima.seq, 'revisao', ultima.revision);
  end if;
  if ultima.id is null then
    a := extract(year from now() at time zone 'America/Sao_Paulo');
    select coalesce(max(seq), 0) + 1 into s from public.inspection_documents where year = a;
    r := 0;
  else
    a := ultima.year; s := ultima.seq; r := ultima.revision + 1;
  end if;
  insert into public.inspection_documents (draft_id, year, seq, revision, client, equipment, inspected_on, content, created_by)
  values (p_draft, a, s, r, cliente, equip, d, p_content, (select auth.uid()));
  return jsonb_build_object('ano', a, 'sequencia', s, 'revisao', r);
end $$;

revoke all on function public.pcm_register_inspection(uuid, jsonb), pcm_private.inspection_document_guard() from public, anon;
grant execute on function public.pcm_register_inspection(uuid, jsonb) to authenticated;
--@ 103
-- 08-4: prazos de retorno das propostas, ajustáveis. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: uma coluna com o padrão que já valia (3, 7 e 15 dias). Retorno: 048-prazos-retorno-retorno.sql.
alter table public.vendas_ajustes add column retorno_dias integer[] not null default '{3,7,15}'
  constraint vendas_ajustes_retorno_dias_check check (
    cardinality(retorno_dias) = 3 and array_position(retorno_dias, null) is null
    and retorno_dias[1] >= 1 and retorno_dias[1] < retorno_dias[2] and retorno_dias[2] < retorno_dias[3] and retorno_dias[3] <= 365);
grant update (retorno_dias) on public.vendas_ajustes to authenticated;
--@ 104
-- 11-2: foto da ferramenta. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: uma coluna, um bucket privado só para JPEG e duas políticas. Fotos antigas não são apagadas.
-- Retorno: 049-foto-ferramenta-retorno.sql. Ensaiada em tests/ferramentas-foto-banco.test.mjs.
alter table public.tools add column photo_path text not null default '';

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('pcm-tools','pcm-tools',false,2097152,array['image/jpeg']) on conflict (id) do nothing;

create policy pcm_tool_photo_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'pcm-tools' and (select pcm_private.is_admin()) and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.]jpg$');
create policy pcm_tool_photo_read on storage.objects for select to authenticated using (
  bucket_id = 'pcm-tools' and ((select pcm_private.is_admin()) or exists (
    select 1 from public.tools t join public.profiles p on p.id = t.holder_id
    where t.photo_path = objects.name and p.id = (select auth.uid()) and p.active)));

create function public.pcm_set_tool_photo(p_tool uuid, p_path text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if p_path is null or p_path not like p_tool::text || '/%'
     or not exists (select 1 from storage.objects where bucket_id = 'pcm-tools' and name = p_path) then raise exception 'A foto não foi recebida'; end if;
  update public.tools set photo_path = p_path where id = p_tool;
  if not found then raise exception 'Ferramenta não encontrada'; end if;
end $$;
revoke all on function public.pcm_set_tool_photo(uuid, text) from public, anon;
grant execute on function public.pcm_set_tool_photo(uuid, text) to authenticated;
--@ 105
-- 04a-4: marcar o que já foi faturado. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: não altera tabela existente. Não emite nada: registra a referência da nota ou do boleto feito fora daqui.
-- Retorno: 050-faturado-retorno.sql. Ensaiada em tests/faturado-banco.test.mjs.
create table public.billing_marks (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id),
  month date not null check (extract(day from month) = 1),
  items text[] not null check (cardinality(items) between 1 and 500),
  reference text not null check (length(trim(reference)) between 1 and 200),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  void_reason text
);
create index billing_marks_month on public.billing_marks (month);

-- A única mudança permitida é desfazer, uma vez, com motivo.
create function pcm_private.billing_mark_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.voided_at is null and new.voided_at is not null
     and (to_jsonb(new) - 'voided_at' - 'void_reason') = (to_jsonb(old) - 'voided_at' - 'void_reason') then return new; end if;
  raise exception 'A marcação de faturado não pode ser alterada nem apagada';
end $$;
create trigger billing_mark_guard before update or delete on public.billing_marks for each row execute function pcm_private.billing_mark_guard();

alter table public.billing_marks enable row level security;
revoke all on public.billing_marks from anon, authenticated;
grant select on public.billing_marks to authenticated;
grant select, insert, update on public.billing_marks to service_role;
create policy billing_marks_read on public.billing_marks for select to authenticated using ((select pcm_private.is_admin()));

create function public.pcm_mark_billed(p_client uuid, p_month date, p_items text[], p_reference text) returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint; ref text := trim(coalesce(p_reference, ''));
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if ref = '' then raise exception 'Informe o número da nota ou do boleto'; end if;
  if coalesce(cardinality(p_items), 0) = 0 or array_position(p_items, null) is not null then raise exception 'Nenhum atendimento para marcar'; end if;
  perform pg_advisory_xact_lock(hashtext('public.billing_marks'));
  if exists (select 1 from public.billing_marks where voided_at is null and items && p_items) then raise exception 'Algum destes atendimentos já está marcado como faturado. Atualize a tela'; end if;
  insert into public.billing_marks (client_id, month, items, reference, created_by)
  values (p_client, p_month, p_items, ref, (select auth.uid())) returning id into v;
  return v;
end $$;

create function public.pcm_void_billing_mark(p_id bigint, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then raise exception 'Informe o motivo'; end if;
  update public.billing_marks set voided_at = now(), void_reason = left(trim(p_reason), 300) where id = p_id and voided_at is null;
  if not found then raise exception 'Marcação não encontrada ou já desfeita'; end if;
end $$;

revoke all on function public.pcm_mark_billed(uuid, date, text[], text), public.pcm_void_billing_mark(bigint, text), pcm_private.billing_mark_guard() from public, anon;
grant execute on function public.pcm_mark_billed(uuid, date, text[], text), public.pcm_void_billing_mark(bigint, text) to authenticated;
--@ 106
-- 03a-2: radar de contas a pagar. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: não altera tabela existente. Só anota: não paga, não agenda e não fala com o banco.
-- Retorno: 051-contas-a-pagar-retorno.sql. Ensaiada em tests/a-pagar-banco.test.mjs.
create table public.fin_a_pagar (
  id bigint generated always as identity primary key,
  -- Os 44 dígitos do código de barras, quando houver. Conta sem código (Pix, recibo) fica em branco.
  codigo text not null default '' check (codigo = '' or codigo ~ '^[0-9]{44}$'),
  beneficiario text not null check (length(trim(beneficiario)) between 1 and 160),
  valor_centavos bigint check (valor_centavos > 0),
  vencimento date not null,
  observacao text not null default '' check (length(observacao) <= 300),
  pago_em date,
  removido_em timestamptz,
  criado_por uuid not null references public.profiles(id),
  criado_em timestamptz not null default now()
);
-- O mesmo título não entra duas vezes, pago ou não.
create unique index fin_a_pagar_codigo on public.fin_a_pagar (codigo) where codigo <> '' and removido_em is null;

alter table public.fin_a_pagar enable row level security;
revoke all on public.fin_a_pagar from anon, authenticated;
grant select on public.fin_a_pagar to authenticated;
grant select, insert, update on public.fin_a_pagar to service_role;
create policy leitura on public.fin_a_pagar for select to authenticated using ((select fin_privado.autorizado()));

create function public.fin_a_pagar_guardar(p_codigo text, p_beneficiario text, p_valor bigint, p_vencimento date, p_observacao text default '') returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint; cod text := coalesce(p_codigo, ''); quem text := trim(coalesce(p_beneficiario, ''));
begin
  perform fin_privado.exigir();
  if quem = '' or p_vencimento is null then raise exception 'Informe quem recebe e o vencimento'; end if;
  if exists (select 1 from public.fin_a_pagar where removido_em is null and cod <> '' and codigo = cod) then raise exception 'Este código já está no radar'; end if;
  if cod = '' and exists (select 1 from public.fin_a_pagar where removido_em is null and codigo = '' and lower(beneficiario) = lower(quem) and vencimento = p_vencimento and valor_centavos is not distinct from p_valor)
    then raise exception 'Já há uma conta igual: mesmo beneficiário, valor e vencimento'; end if;
  insert into public.fin_a_pagar (codigo, beneficiario, valor_centavos, vencimento, observacao, criado_por)
  values (cod, quem, p_valor, p_vencimento, trim(coalesce(p_observacao, '')), (select auth.uid())) returning id into v;
  perform fin_privado.anotar('a_pagar_guardar', jsonb_build_object('id', v, 'valor_centavos', p_valor, 'vencimento', p_vencimento));
  return v;
end $$;

create function public.fin_a_pagar_marcar(p_id bigint, p_acao text, p_pago_em date default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform fin_privado.exigir();
  if p_acao = 'pago' then
    if p_pago_em is null or p_pago_em > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'Informe a data do pagamento, até hoje'; end if;
    update public.fin_a_pagar set pago_em = p_pago_em where id = p_id and removido_em is null and pago_em is null;
  elsif p_acao = 'reabrir' then
    update public.fin_a_pagar set pago_em = null where id = p_id and removido_em is null and pago_em is not null;
  elsif p_acao = 'remover' then
    update public.fin_a_pagar set removido_em = now() where id = p_id and removido_em is null and pago_em is null;
  else
    raise exception 'Ação desconhecida';
  end if;
  if not found then raise exception 'A conta mudou. Atualize e confira de novo'; end if;
  perform fin_privado.anotar('a_pagar_' || p_acao, jsonb_build_object('id', p_id, 'pago_em', p_pago_em));
end $$;

revoke all on function public.fin_a_pagar_guardar(text, text, bigint, date, text), public.fin_a_pagar_marcar(bigint, text, date) from public, anon;
grant execute on function public.fin_a_pagar_guardar(text, text, bigint, date, text), public.fin_a_pagar_marcar(bigint, text, date) to authenticated;
--@ 107
-- 10-4: certificado ou ASO anexado ao registro de segurança. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: uma tabela, um bucket privado (PDF ou JPEG, até 5 MB) e duas políticas. Anexo não se apaga.
-- Retorno: 053-anexo-seguranca-retorno.sql. Ensaiada em tests/anexo-seguranca-banco.test.mjs.
create table public.safety_files (
  id bigint generated always as identity primary key,
  record_id bigint not null references public.safety_records(id),
  path text not null unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index safety_files_record on public.safety_files (record_id);

create function pcm_private.safety_file_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'O anexo não pode ser alterado nem apagado';
end $$;
create trigger safety_file_guard before update or delete on public.safety_files for each row execute function pcm_private.safety_file_guard();

alter table public.safety_files enable row level security;
revoke all on public.safety_files from anon, authenticated;
grant select on public.safety_files to authenticated;
grant select, insert on public.safety_files to service_role;
-- A própria pessoa só enxerga o anexo de um registro que ela já pode ler.
create policy safety_files_read on public.safety_files for select to authenticated using (
  (select pcm_private.is_admin()) or exists (select 1 from public.safety_records r where r.id = safety_files.record_id));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('pcm-safety','pcm-safety',false,5242880,array['application/pdf','image/jpeg']) on conflict (id) do nothing;
create policy pcm_safety_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'pcm-safety' and (select pcm_private.is_admin()) and name ~ '^[0-9]{1,18}/[0-9a-f-]{36}[.](pdf|jpg)$');
create policy pcm_safety_read on storage.objects for select to authenticated using (
  bucket_id = 'pcm-safety' and ((select pcm_private.is_admin()) or exists (select 1 from public.safety_files f where f.path = objects.name)));

create function public.pcm_add_safety_file(p_record bigint, p_path text) returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if p_path is null or p_path not like p_record::text || '/%'
     or not exists (select 1 from storage.objects where bucket_id = 'pcm-safety' and name = p_path) then raise exception 'O arquivo não foi recebido'; end if;
  if not exists (select 1 from public.safety_records where id = p_record and voided_at is null) then raise exception 'Registro anulado ou inexistente'; end if;
  insert into public.safety_files (record_id, path, created_by) values (p_record, p_path, (select auth.uid())) returning id into v;
  return v;
end $$;
revoke all on function public.pcm_add_safety_file(bigint, text), pcm_private.safety_file_guard() from public, anon;
grant execute on function public.pcm_add_safety_file(bigint, text) to authenticated;
--@ 108
-- 05-2: pedido de avaliação no Google, sem repetir. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: duas tabelas. O sistema não envia nada: guarda o link e a data em que a mensagem foi copiada.
-- Retorno: 054-avaliacao-google-retorno.sql. Ensaiada em tests/avaliacao-banco.test.mjs.
create table public.review_settings (
  unico boolean primary key default true check (unico),
  link text not null check (link ~ '^https://[^[:space:]]+$' and length(link) between 12 and 400),
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now()
);
create table public.review_requests (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id),
  requested_by uuid not null references public.profiles(id),
  requested_at timestamptz not null default now()
);
create index review_requests_client on public.review_requests (client_id, id desc);

alter table public.review_settings enable row level security;
alter table public.review_requests enable row level security;
revoke all on public.review_settings, public.review_requests from anon, authenticated;
grant select on public.review_settings, public.review_requests to authenticated;
grant select, insert, update on public.review_settings, public.review_requests to service_role;
create policy review_settings_read on public.review_settings for select to authenticated using ((select pcm_private.is_admin()));
create policy review_requests_read on public.review_requests for select to authenticated using ((select pcm_private.is_admin()));

create function public.pcm_set_review_link(p_link text) returns void language plpgsql security definer set search_path = '' as $$
declare l text := trim(coalesce(p_link, ''));
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if l !~ '^https://[^[:space:]]+$' or length(l) not between 12 and 400 then raise exception 'Cole o endereço completo, começando por https://'; end if;
  insert into public.review_settings (link, updated_by) values (l, (select auth.uid()))
  on conflict (unico) do update set link = excluded.link, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- p_again confirma um segundo pedido ao mesmo cliente; um toque repetido no mesmo dia nunca duplica.
create function public.pcm_record_review_request(p_client uuid, p_again boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare ultimo timestamptz;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if not exists (select 1 from public.clients where id = p_client) then raise exception 'Cliente não encontrado'; end if;
  perform pg_advisory_xact_lock(hashtext('public.review_requests' || p_client::text));
  select max(requested_at) into ultimo from public.review_requests where client_id = p_client;
  if ultimo is not null and (ultimo at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date then return; end if;
  if ultimo is not null and not coalesce(p_again, false) then raise exception 'Este cliente já recebeu o pedido'; end if;
  insert into public.review_requests (client_id, requested_by) values (p_client, (select auth.uid()));
end $$;

revoke all on function public.pcm_set_review_link(text), public.pcm_record_review_request(uuid, boolean) from public, anon;
grant execute on function public.pcm_set_review_link(text), public.pcm_record_review_request(uuid, boolean) to authenticated;
--@ 109
-- 07-4: viagens guardadas (estimativa). APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: uma tabela. Guarda só os totais; o custo por hora de cada pessoa não é gravado.
-- Retorno: 055-viagens-retorno.sql. Ensaiada em tests/viagens-banco.test.mjs.
create table public.trip_records (
  id bigint generated always as identity primary key,
  happened_on date not null,
  title text not null check (length(trim(title)) between 1 and 160),
  total_cents bigint not null check (total_cents between 0 and 100000000000),
  content jsonb not null check (octet_length(content::text) <= 30000),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  voided_at timestamptz
);

-- A única mudança permitida é anular, uma vez.
create function pcm_private.trip_record_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.voided_at is null and new.voided_at is not null
     and (to_jsonb(new) - 'voided_at') = (to_jsonb(old) - 'voided_at') then return new; end if;
  raise exception 'A viagem guardada não pode ser alterada nem apagada';
end $$;
create trigger trip_record_guard before update or delete on public.trip_records for each row execute function pcm_private.trip_record_guard();

alter table public.trip_records enable row level security;
revoke all on public.trip_records from anon, authenticated;
grant select on public.trip_records to authenticated;
grant select, insert, update on public.trip_records to service_role;
create policy trip_records_read on public.trip_records for select to authenticated using ((select pcm_private.is_admin()));

create function public.pcm_save_trip(p_day date, p_title text, p_total bigint, p_content jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint; t text := trim(coalesce(p_title, ''));
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if p_day is null or t = '' or p_total is null then raise exception 'Informe a data e a descrição da viagem'; end if;
  perform pg_advisory_xact_lock(hashtext('public.trip_records'));
  if exists (select 1 from public.trip_records where voided_at is null and happened_on = p_day and lower(title) = lower(t) and total_cents = p_total) then raise exception 'Esta viagem já está guardada'; end if;
  insert into public.trip_records (happened_on, title, total_cents, content, created_by)
  values (p_day, t, p_total, p_content, (select auth.uid())) returning id into v;
  return v;
end $$;

create function public.pcm_void_trip(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  update public.trip_records set voided_at = now() where id = p_id and voided_at is null;
  if not found then raise exception 'Viagem não encontrada ou já anulada'; end if;
end $$;

revoke all on function public.pcm_save_trip(date, text, bigint, jsonb), public.pcm_void_trip(bigint), pcm_private.trip_record_guard() from public, anon;
grant execute on function public.pcm_save_trip(date, text, bigint, jsonb), public.pcm_void_trip(bigint) to authenticated;

--@ 110
-- 07-5: comprovante (PDF ou foto) anexado a uma viagem guardada.
-- Aditiva: uma tabela, um bucket privado (PDF ou JPEG, até 5 MB), duas políticas e uma função. Anexo não se apaga.
-- Retorno: 056-comprovantes-viagem-retorno.sql. Ensaiada em tests/comprovante-viagem-banco.test.mjs.
create table public.trip_files (
  id bigint generated always as identity primary key,
  trip_id bigint not null references public.trip_records(id),
  path text not null unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index trip_files_trip on public.trip_files (trip_id);

create function pcm_private.trip_file_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'O comprovante não pode ser alterado nem apagado';
end $$;
create trigger trip_file_guard before update or delete on public.trip_files for each row execute function pcm_private.trip_file_guard();

alter table public.trip_files enable row level security;
revoke all on public.trip_files from anon, authenticated;
grant select on public.trip_files to authenticated;
grant select, insert on public.trip_files to service_role;
create policy trip_files_read on public.trip_files for select to authenticated using ((select pcm_private.is_admin()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('pcm-trips','pcm-trips',false,5242880,array['application/pdf','image/jpeg']) on conflict (id) do nothing;
create policy pcm_trips_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'pcm-trips' and (select pcm_private.is_admin()) and name ~ '^[0-9]{1,18}/[0-9a-f-]{36}[.](pdf|jpg)$');
create policy pcm_trips_read on storage.objects for select to authenticated using (
  bucket_id = 'pcm-trips' and (select pcm_private.is_admin()));

create function public.pcm_add_trip_file(p_trip bigint, p_path text) returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if p_path is null or p_path not like p_trip::text || '/%'
     or not exists (select 1 from storage.objects where bucket_id = 'pcm-trips' and name = p_path) then raise exception 'O arquivo não foi recebido'; end if;
  if not exists (select 1 from public.trip_records where id = p_trip and voided_at is null) then raise exception 'Viagem anulada ou inexistente'; end if;
  insert into public.trip_files (trip_id, path, created_by) values (p_trip, p_path, (select auth.uid())) returning id into v;
  return v;
end $$;
revoke all on function public.pcm_add_trip_file(bigint, text), pcm_private.trip_file_guard() from public, anon;
grant execute on function public.pcm_add_trip_file(bigint, text) to authenticated;

--@ 111
-- 05-3: anotar que o lembrete de um boleto foi copiado ou que o PDF foi para o compartilhamento. Não confirma entrega.
-- Aditiva: uma função. Grava no registro de eventos do Financeiro, que só acrescenta.
-- Retorno: 057-envio-boleto-retorno.sql. Ensaiada em tests/envio-boleto-banco.test.mjs.
create function public.fin_boleto_anotar_envio(p_id uuid, p_tipo text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform fin_privado.exigir();
  if p_tipo is null or p_tipo not in ('lembrete', 'pdf') then raise exception 'Ação desconhecida'; end if;
  if not exists (select 1 from public.fin_boletos where id = p_id) then raise exception 'Boleto não encontrado'; end if;
  perform fin_privado.anotar('boleto_envio', jsonb_build_object('boleto', p_id, 'tipo', p_tipo));
end $$;
revoke all on function public.fin_boleto_anotar_envio(uuid, text) from public, anon;
grant execute on function public.fin_boleto_anotar_envio(uuid, text) to authenticated;

--@ 112
-- 05-4: anotar que o PDF de uma OS ou proposta foi para o compartilhamento do aparelho. Não confirma entrega.
-- Aditiva: uma tabela (sem acesso direto) e duas funções. OS: gestão ou o técnico do atendimento. Proposta: quem acessa Vendas.
-- Retorno: 058-envio-documentos-retorno.sql. Ensaiada em tests/envio-documentos-banco.test.mjs.
create table public.document_sends (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('os', 'proposta')),
  ref uuid not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index document_sends_ref on public.document_sends (kind, ref, created_at desc);
alter table public.document_sends enable row level security;
revoke all on public.document_sends from anon, authenticated;

create function pcm_private.document_send_check(p_kind text, p_ref uuid) returns void language plpgsql stable set search_path = '' as $$
begin
  if p_kind = 'proposta' and not coalesce(vendas_privado.autorizado(), false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('os', 'proposta') then
    if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  end if;
  if p_kind = 'os' then
    if not exists (select 1 from public.visits v join public.profiles p on p.id = (select auth.uid()) and p.active
      where v.id = p_ref and (p.role = 'admin' or v.technician_id = p.id)) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  elsif p_kind = 'proposta' then
    if not exists (select 1 from public.move_proposals where id = p_ref) then raise exception 'Proposta não encontrada'; end if;
  else
    raise exception 'Documento desconhecido';
  end if;
end $$;

create function public.pcm_log_document_send(p_kind text, p_ref uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pcm_private.document_send_check(p_kind, p_ref);
  insert into public.document_sends (kind, ref, created_by) values (p_kind, p_ref, (select auth.uid()));
end $$;

create function public.pcm_document_sends(p_kind text, p_ref uuid) returns table (sent_at timestamptz, sent_by text) language plpgsql stable security definer set search_path = '' as $$
begin
  perform pcm_private.document_send_check(p_kind, p_ref);
  return query select s.created_at, p.name::text from public.document_sends s join public.profiles p on p.id = s.created_by
    where s.kind = p_kind and s.ref = p_ref order by s.created_at desc, s.id desc limit 5;
end $$;

revoke all on function pcm_private.document_send_check(text, uuid), public.pcm_log_document_send(text, uuid), public.pcm_document_sends(text, uuid) from public, anon;
grant execute on function public.pcm_log_document_send(text, uuid), public.pcm_document_sends(text, uuid) to authenticated;

-- 04a-5: valor mensal e data-base por cliente, e o histórico dos reajustes aplicados. Só a gestão lê e grava.
-- Aditiva: duas tabelas (sem acesso direto) e três funções. Retorno: 060-reajuste-contrato-retorno.sql.
create table public.contract_prices (
  client_id uuid primary key references public.clients(id),
  monthly_cents bigint not null check (monthly_cents > 0 and monthly_cents <= 99999999999),
  base_date date not null,
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now()
);
create table public.contract_adjustments (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id),
  old_cents bigint not null,
  new_cents bigint not null check (new_cents > 0),
  index_name text not null check (length(index_name) between 2 and 40),
  pct numeric(9,4) not null check (pct > -100 and pct < 1000),
  effective_date date not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (client_id, effective_date)
);
alter table public.contract_prices enable row level security;
alter table public.contract_adjustments enable row level security;
revoke all on public.contract_prices, public.contract_adjustments from anon, authenticated;

create function public.pcm_contract_prices() returns table (client_id uuid, client_name text, monthly_cents bigint, base_date date, last_index text, last_pct numeric, last_date date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  return query select p.client_id, c.name::text, p.monthly_cents, p.base_date, h.index_name, h.pct, h.effective_date
    from public.contract_prices p join public.clients c on c.id = p.client_id
    left join lateral (select a.index_name, a.pct, a.effective_date from public.contract_adjustments a where a.client_id = p.client_id order by a.effective_date desc limit 1) h on true
    order by c.name;
end $$;

create function public.pcm_set_contract_price(p_client uuid, p_cents bigint, p_base date) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  if p_client is null or p_cents is null or p_base is null then raise exception 'Informe cliente, valor e data'; end if;
  insert into public.contract_prices (client_id, monthly_cents, base_date, updated_by) values (p_client, p_cents, p_base, (select auth.uid()))
  on conflict (client_id) do update set monthly_cents = excluded.monthly_cents, base_date = excluded.base_date, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Só aplica sobre o valor que a pessoa viu, e nunca duas vezes no mesmo aniversário.
create function public.pcm_apply_adjustment(p_client uuid, p_old bigint, p_index text, p_pct numeric, p_date date) returns bigint language plpgsql security definer set search_path = '' as $$
declare atual public.contract_prices; novo bigint;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  select * into atual from public.contract_prices where client_id = p_client for update;
  if not found then raise exception 'Cliente sem valor cadastrado'; end if;
  if atual.monthly_cents is distinct from p_old then raise exception 'O valor mudou. Atualize a tela'; end if;
  if p_date is null or p_date <= atual.base_date or date_trunc('month', p_date) > date_trunc('month', (now() at time zone 'America/Sao_Paulo')) then raise exception 'Ainda não é o mês do reajuste'; end if;
  novo := round(atual.monthly_cents * (1 + p_pct / 100));
  insert into public.contract_adjustments (client_id, old_cents, new_cents, index_name, pct, effective_date, created_by)
    values (p_client, atual.monthly_cents, novo, p_index, p_pct, p_date, (select auth.uid()));
  update public.contract_prices set monthly_cents = novo, base_date = p_date, updated_by = (select auth.uid()), updated_at = now() where client_id = p_client;
  return novo;
end $$;

revoke all on function public.pcm_contract_prices(), public.pcm_set_contract_price(uuid, bigint, date), public.pcm_apply_adjustment(uuid, bigint, text, numeric, date) from public, anon;
grant execute on function public.pcm_contract_prices(), public.pcm_set_contract_price(uuid, bigint, date), public.pcm_apply_adjustment(uuid, bigint, text, numeric, date) to authenticated;
--@ 113
-- 05-4b: a gestão lê as anotações de envio, para elas entrarem na cópia dos dados. Gravação continua só pela função.
-- Aditiva: uma permissão de leitura e uma regra. Retorno: 059-envio-documentos-leitura-retorno.sql.
grant select on public.document_sends to authenticated;
create policy document_sends_read on public.document_sends for select to authenticated using ((select pcm_private.is_admin()));
--@ 114
-- 1a: livro de contas próprio: fornecedores, títulos a pagar e a receber, baixas e estornos.
-- Aditiva: três tabelas, uma visão e funções; não altera tabela existente, não paga, não emite e não fala com o Auvo nem com o banco.
-- Só gestor ativo lê; a gravação passa pelas funções. Nada é apagado: cancela ou estorna, com motivo.
-- Retorno: 061-livro-de-contas-retorno.sql. Ensaiada em tests/livro-contas-banco.test.mjs.
create table public.fin_fornecedores (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 160),
  documento text not null default '' check (documento = '' or documento ~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$'),
  email text not null default '' check (length(email) <= 160),
  telefone text not null default '' check (length(telefone) <= 40),
  observacao text not null default '' check (length(observacao) <= 600),
  ativo boolean not null default true,
  criado_por uuid not null references public.profiles(id),
  criado_em timestamptz not null default now()
);
create unique index fin_fornecedores_documento on public.fin_fornecedores (documento) where documento <> '';

create table public.fin_titulos (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('pagar', 'receber')),
  -- A pessoa é um cliente ou um fornecedor, nunca os dois.
  cliente_id uuid references public.clients(id),
  fornecedor_id uuid references public.fin_fornecedores(id),
  descricao text not null check (length(trim(descricao)) between 1 and 200),
  categoria_id uuid references public.fin_categorias(id),
  valor_centavos bigint not null check (valor_centavos between 1 and 99999999999),
  emissao date not null,
  competencia date not null check (extract(day from competencia) = 1),
  vencimento date not null,
  forma text not null default '' check (forma in ('', 'pix', 'boleto', 'transferencia', 'cartao', 'dinheiro', 'debito', 'outra')),
  codigo_barras text not null default '' check (codigo_barras = '' or codigo_barras ~ '^[0-9]{44}$'),
  -- Centro de custo: no máximo um.
  custo_cliente_id uuid references public.clients(id),
  custo_contrato_id uuid references public.contracts(id),
  custo_equipamento_id uuid references public.equipment(id),
  -- Excluir um atendimento continua possível, como hoje.
  custo_visita_id uuid references public.visits(id) on delete set null,
  observacao text not null default '' check (length(observacao) <= 600),
  previsto boolean not null default false,
  -- De onde veio e o código de lá: impede importar ou gerar duas vezes.
  origem text not null default 'manual' check (origem in ('manual', 'radar', 'repeticao', 'faturamento', 'proposta', 'auvo')),
  origem_chave text not null default '' check (length(origem_chave) <= 200),
  cancelado_em timestamptz,
  cancelado_por uuid references public.profiles(id),
  cancelado_motivo text,
  versao integer not null default 1,
  criado_por uuid not null references public.profiles(id),
  criado_em timestamptz not null default now(),
  alterado_em timestamptz not null default now(),
  constraint fin_titulos_pessoa check (num_nonnulls(cliente_id, fornecedor_id) = 1),
  constraint fin_titulos_custo check (num_nonnulls(custo_cliente_id, custo_contrato_id, custo_equipamento_id, custo_visita_id) <= 1),
  constraint fin_titulos_cancelado check ((cancelado_em is null) = (cancelado_motivo is null) and (cancelado_em is null) = (cancelado_por is null))
);
create unique index fin_titulos_origem on public.fin_titulos (origem, origem_chave) where origem_chave <> '' and cancelado_em is null;
create unique index fin_titulos_codigo on public.fin_titulos (codigo_barras) where codigo_barras <> '' and cancelado_em is null;
create index fin_titulos_vencimento on public.fin_titulos (tipo, vencimento);
create index fin_titulos_cliente on public.fin_titulos (cliente_id);
create index fin_titulos_fornecedor on public.fin_titulos (fornecedor_id);
create index fin_titulos_visita on public.fin_titulos (custo_visita_id);

create table public.fin_baixas (
  id bigint generated always as identity primary key,
  -- As baixas feitas juntas (um Pix que paga vários títulos) têm o mesmo grupo.
  grupo uuid not null,
  titulo_id bigint not null references public.fin_titulos(id),
  data date not null,
  -- valor_centavos é o dinheiro que passou pela conta, já com juros e multa e sem o desconto e a retenção.
  valor_centavos bigint not null check (valor_centavos >= 0),
  juros_centavos bigint not null default 0 check (juros_centavos >= 0),
  multa_centavos bigint not null default 0 check (multa_centavos >= 0),
  desconto_centavos bigint not null default 0 check (desconto_centavos >= 0),
  retencao_centavos bigint not null default 0 check (retencao_centavos >= 0),
  -- Quanto a baixa diminui do saldo do título.
  abatido_centavos bigint not null generated always as (valor_centavos - juros_centavos - multa_centavos + desconto_centavos + retencao_centavos) stored,
  movimentacao_id uuid references public.fin_movimentacoes(id),
  observacao text not null default '' check (length(observacao) <= 300),
  estornado_em timestamptz,
  estornado_por uuid references public.profiles(id),
  estornado_motivo text,
  criado_por uuid not null references public.profiles(id),
  criado_em timestamptz not null default now(),
  constraint fin_baixas_abatido check (valor_centavos >= juros_centavos + multa_centavos and valor_centavos - juros_centavos - multa_centavos + desconto_centavos + retencao_centavos > 0),
  constraint fin_baixas_estorno check ((estornado_em is null) = (estornado_motivo is null) and (estornado_em is null) = (estornado_por is null))
);
create index fin_baixas_titulo on public.fin_baixas (titulo_id);
create index fin_baixas_movimentacao on public.fin_baixas (movimentacao_id);

alter table public.fin_fornecedores enable row level security;
alter table public.fin_titulos enable row level security;
alter table public.fin_baixas enable row level security;
revoke all on public.fin_fornecedores, public.fin_titulos, public.fin_baixas from anon, authenticated;
grant select on public.fin_fornecedores, public.fin_titulos, public.fin_baixas to authenticated;
create policy leitura on public.fin_fornecedores for select to authenticated using ((select fin_privado.autorizado()));
create policy leitura on public.fin_titulos for select to authenticated using ((select fin_privado.autorizado()));
create policy leitura on public.fin_baixas for select to authenticated using ((select fin_privado.autorizado()));
create trigger fin_titulos_sem_apagar before delete on public.fin_titulos for each row execute function fin_privado.so_acrescenta();
create trigger fin_titulos_sem_limpeza before truncate on public.fin_titulos for each statement execute function fin_privado.so_acrescenta();
create trigger fin_baixas_sem_apagar before delete on public.fin_baixas for each row execute function fin_privado.so_acrescenta();
create trigger fin_baixas_sem_limpeza before truncate on public.fin_baixas for each statement execute function fin_privado.so_acrescenta();

-- A situação é calculada. Quem consulta passa pelas regras de acesso das tabelas (security_invoker).
create view public.fin_titulos_situacao with (security_invoker = true) as
select t.*, coalesce(c.name, f.nome) as pessoa,
  b.abatido as abatido_centavos, b.dinheiro as dinheiro_centavos,
  case when t.cancelado_em is null then t.valor_centavos - b.abatido else 0 end as saldo_centavos,
  case when t.cancelado_em is not null then 'cancelado'
    when b.abatido >= t.valor_centavos then 'pago'
    when t.previsto then 'previsto'
    when b.abatido > 0 then 'pago_em_parte'
    when t.vencimento < h.hoje then 'vencido'
    when t.vencimento = h.hoje then 'vence_hoje'
    else 'em_aberto' end as situacao,
  -- Título pago em parte também atrasa; o previsto ainda não é dívida.
  case when t.cancelado_em is null and not t.previsto and b.abatido < t.valor_centavos then greatest(h.hoje - t.vencimento, 0) else 0 end as dias_atraso
from public.fin_titulos t
cross join (select (now() at time zone 'America/Sao_Paulo')::date as hoje) h
left join public.clients c on c.id = t.cliente_id
left join public.fin_fornecedores f on f.id = t.fornecedor_id
cross join lateral (select coalesce(sum(x.abatido_centavos), 0)::bigint as abatido, coalesce(sum(x.valor_centavos), 0)::bigint as dinheiro
  from public.fin_baixas x where x.titulo_id = t.id and x.estornado_em is null) b;
revoke all on public.fin_titulos_situacao from anon, authenticated;
grant select on public.fin_titulos_situacao to authenticated;

-- Mesma conta de documentoValido (dominio/boleto.ts); o CNPJ novo também tem letras.
create function fin_privado.documento_valido(p text) returns boolean language plpgsql immutable set search_path = '' as $$
declare corpo text; soma integer; dv text := ''; dist integer; cpf boolean := p ~ '^[0-9]{11}$';
begin
  if p is null or p ~ '^(.)\1+$' or not (cpf or p ~ '^[0-9A-Z]{12}[0-9]{2}$') then return false; end if;
  corpo := left(p, -2);
  for volta in 1..2 loop
    soma := 0;
    for i in 1..length(corpo) loop
      dist := length(corpo) - i;
      soma := soma + (ascii(substr(corpo, i, 1)) - 48) * (case when cpf then dist else dist % 8 end + 2);
    end loop;
    dv := dv || case when soma % 11 < 2 then 0 else 11 - soma % 11 end;
    corpo := left(p, -2) || dv;
  end loop;
  return right(p, 2) = dv;
end $$;
revoke all on function fin_privado.documento_valido(text) from public, anon, authenticated;

create function public.fin_fornecedor_guardar(p_id uuid, p_dados jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; quem text := trim(coalesce(p_dados->>'nome', '')); antes jsonb;
  doc text := regexp_replace(upper(coalesce(p_dados->>'documento', '')), '[^0-9A-Z]', '', 'g');
begin
  perform fin_privado.exigir();
  perform pg_catalog.pg_advisory_xact_lock(740061);
  if quem = '' then raise exception 'Informe o nome do fornecedor'; end if;
  if doc <> '' and not fin_privado.documento_valido(doc) then raise exception 'O CPF ou CNPJ não é válido'; end if;
  if doc <> '' and exists (select 1 from public.fin_fornecedores where documento = doc and id is distinct from p_id) then raise exception 'Já existe um fornecedor com este CPF ou CNPJ'; end if;
  if not coalesce((p_dados->>'confirmar_repetido')::boolean, false) and exists (select 1 from public.fin_fornecedores where lower(trim(nome)) = lower(quem) and id is distinct from p_id)
    then raise exception 'Já existe um fornecedor com este nome. Confirme se é outro'; end if;
  if p_id is null then
    insert into public.fin_fornecedores (nome, documento, email, telefone, observacao, criado_por)
    values (quem, doc, trim(coalesce(p_dados->>'email', '')), trim(coalesce(p_dados->>'telefone', '')), trim(coalesce(p_dados->>'observacao', '')), (select auth.uid())) returning id into v;
  else
    select to_jsonb(f) into antes from public.fin_fornecedores f where id = p_id for update;
    if antes is null then raise exception 'Fornecedor não encontrado'; end if;
    update public.fin_fornecedores set nome = quem, documento = doc, email = trim(coalesce(p_dados->>'email', '')), telefone = trim(coalesce(p_dados->>'telefone', '')),
      observacao = trim(coalesce(p_dados->>'observacao', '')), ativo = coalesce((p_dados->>'ativo')::boolean, ativo) where id = p_id returning id into v;
  end if;
  perform fin_privado.anotar('fornecedor_guardar', jsonb_build_object('id', v, 'antes', antes));
  return v;
end $$;

-- Cria (p_id nulo) ou altera um título. Na alteração, p_versao é a versão que a pessoa viu, e p_dados traz o título inteiro.
create function public.fin_titulo_guardar(p_id bigint, p_versao integer, p_dados jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare n public.fin_titulos; atual public.fin_titulos; abatido bigint; v bigint;
begin
  perform fin_privado.exigir();
  -- Uma gravação por vez: dois toques no botão não criam dois títulos.
  perform pg_catalog.pg_advisory_xact_lock(740061);
  n := jsonb_populate_record(null::public.fin_titulos, p_dados);
  n.descricao := trim(coalesce(n.descricao, '')); n.observacao := trim(coalesce(n.observacao, ''));
  n.forma := coalesce(n.forma, ''); n.codigo_barras := coalesce(n.codigo_barras, ''); n.previsto := coalesce(n.previsto, false);
  if n.tipo is null or n.tipo not in ('pagar', 'receber') then raise exception 'Informe se é a pagar ou a receber'; end if;
  if num_nonnulls(n.cliente_id, n.fornecedor_id) <> 1 then raise exception 'Escolha um cliente ou um fornecedor'; end if;
  if n.descricao = '' or n.vencimento is null then raise exception 'Informe a descrição e o vencimento'; end if;
  if n.valor_centavos is null or n.valor_centavos <= 0 then raise exception 'Informe o valor'; end if;
  if num_nonnulls(n.custo_cliente_id, n.custo_contrato_id, n.custo_equipamento_id, n.custo_visita_id) > 1 then raise exception 'Escolha só um centro de custo'; end if;
  n.emissao := coalesce(n.emissao, (now() at time zone 'America/Sao_Paulo')::date);
  n.competencia := date_trunc('month', coalesce(n.competencia, n.emissao)::timestamp)::date;
  if n.codigo_barras <> '' and exists (select 1 from public.fin_titulos where codigo_barras = n.codigo_barras and cancelado_em is null and id is distinct from p_id) then raise exception 'Este código de barras já está em outro título'; end if;
  if p_id is null then
    if not coalesce((p_dados->>'confirmar_repetido')::boolean, false) and exists (select 1 from public.fin_titulos t where t.cancelado_em is null and t.tipo = n.tipo
      and t.cliente_id is not distinct from n.cliente_id and t.fornecedor_id is not distinct from n.fornecedor_id and t.valor_centavos = n.valor_centavos and t.vencimento = n.vencimento)
      then raise exception 'Já há um título igual: mesma pessoa, valor e vencimento. Confirme se é outro'; end if;
    -- A origem é sempre manual aqui; as outras origens terão função própria.
    insert into public.fin_titulos (tipo, cliente_id, fornecedor_id, descricao, categoria_id, valor_centavos, emissao, competencia, vencimento, forma, codigo_barras,
      custo_cliente_id, custo_contrato_id, custo_equipamento_id, custo_visita_id, observacao, previsto, criado_por)
    values (n.tipo, n.cliente_id, n.fornecedor_id, n.descricao, n.categoria_id, n.valor_centavos, n.emissao, n.competencia, n.vencimento, n.forma, n.codigo_barras,
      n.custo_cliente_id, n.custo_contrato_id, n.custo_equipamento_id, n.custo_visita_id, n.observacao, n.previsto, (select auth.uid())) returning id into v;
    perform fin_privado.anotar('titulo_criar', jsonb_build_object('id', v, 'tipo', n.tipo, 'valor_centavos', n.valor_centavos, 'vencimento', n.vencimento));
    return v;
  end if;
  select * into atual from public.fin_titulos where id = p_id for update;
  if not found then raise exception 'Título não encontrado'; end if;
  if atual.versao is distinct from p_versao or atual.cancelado_em is not null then raise exception 'O título mudou. Atualize e confira de novo'; end if;
  select coalesce(sum(b.abatido_centavos), 0) into abatido from public.fin_baixas b where b.titulo_id = p_id and b.estornado_em is null;
  if abatido > 0 and (n.tipo, n.cliente_id, n.fornecedor_id) is distinct from (atual.tipo, atual.cliente_id, atual.fornecedor_id) then raise exception 'O título já tem baixa: estorne antes de trocar o tipo ou a pessoa'; end if;
  if n.valor_centavos < abatido then raise exception 'O valor não pode ficar menor que o já baixado'; end if;
  update public.fin_titulos set tipo = n.tipo, cliente_id = n.cliente_id, fornecedor_id = n.fornecedor_id, descricao = n.descricao, categoria_id = n.categoria_id, valor_centavos = n.valor_centavos,
    emissao = n.emissao, competencia = n.competencia, vencimento = n.vencimento, forma = n.forma, codigo_barras = n.codigo_barras, custo_cliente_id = n.custo_cliente_id, custo_contrato_id = n.custo_contrato_id,
    custo_equipamento_id = n.custo_equipamento_id, custo_visita_id = n.custo_visita_id, observacao = n.observacao, previsto = n.previsto and abatido = 0, versao = versao + 1, alterado_em = now() where id = p_id;
  perform fin_privado.anotar('titulo_alterar', jsonb_build_object('id', p_id, 'antes', to_jsonb(atual)));
  return p_id;
end $$;

create function public.fin_titulo_cancelar(p_id bigint, p_versao integer, p_motivo text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform fin_privado.exigir();
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo'; end if;
  perform 1 from public.fin_titulos where id = p_id for update;
  if exists (select 1 from public.fin_baixas where titulo_id = p_id and estornado_em is null) then raise exception 'O título tem baixa: estorne antes de cancelar'; end if;
  update public.fin_titulos set cancelado_em = now(), cancelado_por = (select auth.uid()), cancelado_motivo = trim(p_motivo), versao = versao + 1, alterado_em = now()
    where id = p_id and versao = p_versao and cancelado_em is null;
  if not found then raise exception 'O título mudou. Atualize e confira de novo'; end if;
  perform fin_privado.anotar('titulo_cancelar', jsonb_build_object('id', p_id, 'motivo', trim(p_motivo)));
end $$;

-- Baixa um ou vários títulos de uma vez. p_itens: [{titulo_id, versao, valor, juros, multa, desconto, retencao}], em centavos.
-- Com p_movimentacao, a data é a do extrato e a soma do dinheiro nunca passa do valor da movimentação.
create function public.fin_baixar(p_itens jsonb, p_data date, p_movimentacao uuid default null, p_observacao text default '') returns uuid language plpgsql security definer set search_path = '' as $$
declare i record; t public.fin_titulos; m public.fin_movimentacoes; g uuid := gen_random_uuid(); dia date := p_data; saldo bigint; usado bigint; total bigint := 0; abate bigint;
begin
  perform fin_privado.exigir();
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Escolha pelo menos um título'; end if;
  if p_movimentacao is not null then
    select * into m from public.fin_movimentacoes where id = p_movimentacao for update;
    if not found then raise exception 'Movimentação não encontrada'; end if;
    if p_data is not null and p_data <> m.data then raise exception 'A data da baixa deve ser a do extrato'; end if;
    dia := m.data;
  end if;
  if dia is null or dia > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'Informe a data da baixa, até hoje'; end if;
  for i in select x.titulo_id, x.versao, coalesce(x.valor, 0) valor, coalesce(x.juros, 0) juros, coalesce(x.multa, 0) multa, coalesce(x.desconto, 0) desconto, coalesce(x.retencao, 0) retencao
    from jsonb_to_recordset(p_itens) x(titulo_id bigint, versao integer, valor bigint, juros bigint, multa bigint, desconto bigint, retencao bigint) order by x.titulo_id
  loop
    select * into t from public.fin_titulos where id = i.titulo_id for update;
    -- O mesmo título repetido no pedido cai aqui, porque a versão já subiu.
    if not found or t.versao is distinct from i.versao or t.cancelado_em is not null then raise exception 'O título mudou. Atualize e confira de novo'; end if;
    if least(i.valor, i.juros, i.multa, i.desconto, i.retencao) < 0 or i.valor < i.juros + i.multa then raise exception 'Confira os valores da baixa'; end if;
    abate := i.valor - i.juros - i.multa + i.desconto + i.retencao;
    if abate <= 0 then raise exception 'Informe o valor da baixa'; end if;
    select t.valor_centavos - coalesce(sum(b.abatido_centavos), 0) into saldo from public.fin_baixas b where b.titulo_id = t.id and b.estornado_em is null;
    if abate > saldo then raise exception 'A baixa passa do saldo do título. Separe juros e multa'; end if;
    if p_movimentacao is not null and (t.tipo = 'receber') <> (m.valor_centavos > 0) then raise exception 'Entrada baixa título a receber; saída baixa título a pagar'; end if;
    insert into public.fin_baixas (grupo, titulo_id, data, valor_centavos, juros_centavos, multa_centavos, desconto_centavos, retencao_centavos, movimentacao_id, observacao, criado_por)
      values (g, t.id, dia, i.valor, i.juros, i.multa, i.desconto, i.retencao, p_movimentacao, trim(coalesce(p_observacao, '')), (select auth.uid()));
    update public.fin_titulos set previsto = false, versao = versao + 1, alterado_em = now() where id = t.id;
    total := total + i.valor;
  end loop;
  if p_movimentacao is not null then
    select coalesce(sum(valor_centavos), 0) into usado from public.fin_baixas where movimentacao_id = p_movimentacao and estornado_em is null;
    if usado > abs(m.valor_centavos) then raise exception 'As baixas passam do valor da movimentação do extrato'; end if;
  end if;
  perform fin_privado.anotar('titulo_baixar', jsonb_build_object('grupo', g, 'data', dia, 'total_centavos', total, 'movimentacao', p_movimentacao, 'itens', p_itens));
  return g;
end $$;

create function public.fin_baixa_estornar(p_ids bigint[], p_motivo text) returns void language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform fin_privado.exigir();
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo'; end if;
  if coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Escolha a baixa'; end if;
  -- Mesma ordem de trava da baixa: primeiro os títulos.
  perform 1 from public.fin_titulos where id in (select titulo_id from public.fin_baixas where id = any(p_ids)) order by id for update;
  update public.fin_baixas set estornado_em = now(), estornado_por = (select auth.uid()), estornado_motivo = trim(p_motivo) where id = any(p_ids) and estornado_em is null;
  get diagnostics n = row_count;
  if n <> (select count(distinct x) from unnest(p_ids) x) then raise exception 'A baixa mudou. Atualize e confira de novo'; end if;
  update public.fin_titulos set versao = versao + 1, alterado_em = now() where id in (select titulo_id from public.fin_baixas where id = any(p_ids));
  perform fin_privado.anotar('baixa_estornar', jsonb_build_object('ids', p_ids, 'motivo', trim(p_motivo)));
end $$;

revoke all on function public.fin_fornecedor_guardar(uuid, jsonb), public.fin_titulo_guardar(bigint, integer, jsonb), public.fin_titulo_cancelar(bigint, integer, text), public.fin_baixar(jsonb, date, uuid, text), public.fin_baixa_estornar(bigint[], text) from public, anon;
grant execute on function public.fin_fornecedor_guardar(uuid, jsonb), public.fin_titulo_guardar(bigint, integer, jsonb), public.fin_titulo_cancelar(bigint, integer, text), public.fin_baixar(jsonb, date, uuid, text), public.fin_baixa_estornar(bigint[], text) to authenticated;
--@ 115
-- 1b-3c: anexo (PDF ou foto) no título do livro de contas.
-- Aditiva: uma tabela, um bucket privado (PDF ou JPEG, até 5 MB), duas políticas e uma função. Anexo não se apaga.
-- Retorno: 062-anexo-titulo-retorno.sql. Ensaiada em tests/anexo-titulo-banco.test.mjs.
create table public.fin_anexos (
  id bigint generated always as identity primary key,
  titulo_id bigint not null references public.fin_titulos(id),
  path text not null unique,
  criado_por uuid not null references public.profiles(id),
  criado_em timestamptz not null default now()
);
create index fin_anexos_titulo on public.fin_anexos (titulo_id);
create trigger fin_anexos_imutaveis before update or delete on public.fin_anexos for each row execute function fin_privado.so_acrescenta();
create trigger fin_anexos_sem_limpeza before truncate on public.fin_anexos for each statement execute function fin_privado.so_acrescenta();

alter table public.fin_anexos enable row level security;
revoke all on public.fin_anexos from anon, authenticated;
grant select on public.fin_anexos to authenticated;
grant select, insert on public.fin_anexos to service_role;
create policy leitura on public.fin_anexos for select to authenticated using ((select fin_privado.autorizado()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('pcm-finance','pcm-finance',false,5242880,array['application/pdf','image/jpeg']) on conflict (id) do nothing;
create policy pcm_finance_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'pcm-finance' and (select fin_privado.autorizado()) and name ~ '^[0-9]{1,18}/[0-9a-f-]{36}[.](pdf|jpg)$');
create policy pcm_finance_read on storage.objects for select to authenticated using (
  bucket_id = 'pcm-finance' and (select fin_privado.autorizado()));

create function public.fin_anexar(p_titulo bigint, p_path text) returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  perform fin_privado.exigir();
  if p_path is null or p_path not like p_titulo::text || '/%'
     or not exists (select 1 from storage.objects where bucket_id = 'pcm-finance' and name = p_path) then raise exception 'O arquivo não foi recebido'; end if;
  -- A trava impede que o título seja cancelado no meio do caminho.
  perform 1 from public.fin_titulos where id = p_titulo and cancelado_em is null for share;
  if not found then raise exception 'Título cancelado ou inexistente'; end if;
  insert into public.fin_anexos (titulo_id, path, criado_por) values (p_titulo, p_path, (select auth.uid())) returning id into v;
  perform fin_privado.anotar('titulo_anexar', jsonb_build_object('id', p_titulo, 'anexo', v));
  return v;
end $$;
revoke all on function public.fin_anexar(bigint, text) from public, anon;
grant execute on function public.fin_anexar(bigint, text) to authenticated;

--@ 64
-- 064: Solicitações e recibos de EPI, sem alterar registros históricos.
create table public.epi_requests (
 id bigint generated always as identity primary key,
 profile_id uuid not null references public.profiles(id),
 item text not null check(item in ('Óculos','Capacete','Luva','Protetor auricular','Bota','Cinto paraquedista')),
 status text not null default 'requested' check(status in ('requested','waiting_stock','delivered','received')),
 requested_at timestamptz not null default now(),
 ca text check(ca ~ '^[0-9]{1,10}$' and ca !~ '^0+$'),
 delivered_by uuid references public.profiles(id),
 delivered_at timestamptz,
 received_at timestamptz,
 signature_png text,
 safety_record_id bigint unique references public.safety_records(id),
 constraint epi_state_valid check (
  (status in ('requested','waiting_stock') and ca is null and delivered_at is null and delivered_by is null and received_at is null and signature_png is null and safety_record_id is null)
  or (status='delivered' and ca is not null and delivered_at is not null and delivered_by is not null and received_at is null and signature_png is null and safety_record_id is null)
  or (status='received' and ca is not null and delivered_at is not null and delivered_by is not null and received_at is not null and received_at>=delivered_at and signature_png is not null and safety_record_id is not null)
 )
);
create unique index epi_one_open_per_item on public.epi_requests(profile_id,item) where status<>'received';
create index epi_requests_status on public.epi_requests(status,requested_at);
alter table public.epi_requests enable row level security;
revoke all on public.epi_requests from public,anon,authenticated,service_role;
grant select on public.epi_requests to authenticated;
grant select on public.epi_requests to service_role;
create policy epi_read on public.epi_requests for select to authenticated using (
 (select pcm_private.is_admin()) or (profile_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active))
);

create function pcm_private.epi_request(p_items text[]) returns integer language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); n integer;
begin
 if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito à equipe ativa'; end if;
 if coalesce(cardinality(p_items),0) not between 1 and 6 or exists(select 1 from unnest(p_items) x where x is null or x not in ('Óculos','Capacete','Luva','Protetor auricular','Bota','Cinto paraquedista')) then raise exception 'Selecione EPIs da lista'; end if;
 insert into public.epi_requests(profile_id,item) select a,x from (select distinct unnest(p_items) x) d
 on conflict(profile_id,item) where status<>'received' do nothing;
 get diagnostics n=row_count;
 if n=0 then raise exception 'Os EPIs selecionados já têm solicitações em andamento'; end if;
 return n;
end $$;
create function pcm_private.epi_stock(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(pcm_private.is_admin(),false) then raise exception 'Acesso restrito à gestão'; end if;
 update public.epi_requests set status='waiting_stock' where id=p_id and status='requested';
 if not found then raise exception 'Solicitação não está aguardando entrega'; end if;
end $$;
create function pcm_private.epi_deliver(p_id bigint,p_ca text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); c text:=trim(p_ca);
begin
 if not coalesce(pcm_private.is_admin(),false) then raise exception 'Acesso restrito à gestão'; end if;
 if c is null or c !~ '^[0-9]{1,10}$' or c ~ '^0+$' then raise exception 'Informe o número do CA do EPI'; end if;
 update public.epi_requests r set status='delivered',ca=c,delivered_by=a,delivered_at=now()
 where r.id=p_id and r.status in ('requested','waiting_stock') and exists(select 1 from public.profiles p where p.id=r.profile_id and p.active);
 if not found then raise exception 'Solicitação não está disponível para entrega'; end if;
end $$;
create function pcm_private.epi_receive(p_id bigint,p_signature text) returns bigint language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); r public.epi_requests%rowtype; rec bigint; png bytea; ts timestamptz:=now();
begin
 if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito à equipe ativa'; end if;
 select * into r from public.epi_requests where id=p_id and profile_id=a and status='delivered' for update;
 if not found then raise exception 'Nenhuma entrega aguardando sua assinatura'; end if;
 if p_signature is null or length(p_signature) not between 100 and 500000 or p_signature !~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' then raise exception 'Assinatura PNG obrigatória'; end if;
 begin png:=decode(substring(p_signature from 23),'base64'); exception when others then raise exception 'Assinatura PNG inválida'; end;
 if length(png)<60 or substring(png from 1 for 8)<>decode('89504e470d0a1a0a','hex') then raise exception 'Assinatura PNG inválida'; end if;
 insert into public.safety_records (profile_id,kind,title,issued_on,reference,note,created_by,acknowledged_at)
 values(a,'epi',r.item,(r.delivered_at at time zone 'America/Sao_Paulo')::date,r.ca,'Recebimento assinado — solicitação EPI #'||r.id,r.delivered_by,ts) returning id into rec;
 update public.epi_requests set status='received',received_at=ts,signature_png=p_signature,safety_record_id=rec where id=r.id;
 return rec;
end $$;
revoke all on function pcm_private.epi_request(text[]),pcm_private.epi_stock(bigint),pcm_private.epi_deliver(bigint,text),pcm_private.epi_receive(bigint,text) from public,anon;
grant execute on function pcm_private.epi_request(text[]),pcm_private.epi_stock(bigint),pcm_private.epi_deliver(bigint,text),pcm_private.epi_receive(bigint,text) to authenticated;
create function public.pcm_epi_request(p_items text[]) returns integer language sql security invoker set search_path='' as $$select pcm_private.epi_request(p_items)$$;
create function public.pcm_epi_stock(p_id bigint) returns void language sql security invoker set search_path='' as $$select pcm_private.epi_stock(p_id)$$;
create function public.pcm_epi_deliver(p_id bigint,p_ca text) returns void language sql security invoker set search_path='' as $$select pcm_private.epi_deliver(p_id,p_ca)$$;
create function public.pcm_epi_receive(p_id bigint,p_signature text) returns bigint language sql security invoker set search_path='' as $$select pcm_private.epi_receive(p_id,p_signature)$$;
revoke all on function public.pcm_epi_request(text[]),public.pcm_epi_stock(bigint),public.pcm_epi_deliver(bigint,text),public.pcm_epi_receive(bigint,text) from public,anon;
grant execute on function public.pcm_epi_request(text[]),public.pcm_epi_stock(bigint),public.pcm_epi_deliver(bigint,text),public.pcm_epi_receive(bigint,text) to authenticated;

--@ 72
-- 072: importação repetível do financeiro do Auvo para o livro de contas (só leitura no Auvo).
-- Aditiva: duas tabelas e uma função do servidor; não altera tabela nem função existente, não paga, não emite e não grava no Auvo.
-- Retorno: 072-importacao-auvo-retorno.sql. Ensaiada em tests/importacao-auvo-banco.test.mjs.
create table public.fin_auvo_titulos (
  origem_chave text primary key check (origem_chave ~ '^(pagar|receber):[0-9]+$'),
  titulo_id bigint not null unique references public.fin_titulos(id),
  -- Versão do título logo depois da importação: se mudou, alguém mexeu no PCM e o Auvo não sobrescreve.
  versao_importada integer not null,
  dado jsonb not null,
  detalhe jsonb not null default '{}',
  importado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create table public.fin_auvo_importacoes (
  id bigint generated always as identity primary key,
  quem uuid not null references public.profiles(id),
  relatorio jsonb not null,
  criado_em timestamptz not null default now()
);
alter table public.fin_auvo_titulos enable row level security;
alter table public.fin_auvo_importacoes enable row level security;
revoke all on public.fin_auvo_titulos, public.fin_auvo_importacoes from anon, authenticated;
grant select on public.fin_auvo_titulos, public.fin_auvo_importacoes to authenticated;
grant select, insert, update on public.fin_auvo_titulos, public.fin_auvo_importacoes to service_role;
create policy leitura on public.fin_auvo_titulos for select to authenticated using ((select fin_privado.autorizado()));
create policy leitura on public.fin_auvo_importacoes for select to authenticated using ((select fin_privado.autorizado()));

-- p_itens: lista montada por dominio/importacaoAuvo.ts. p_simular não grava nada.
create function public.fin_srv_importar_auvo(p_itens jsonb, p_quem uuid, p_simular boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  i jsonb; m public.fin_auvo_titulos; t public.fin_titulos; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_cliente uuid; v_forn uuid; v_cat uuid; v_mov uuid; v_id bigint; v_doc text; v_nome text; chave text; v_tipo text;
  total bigint; pago bigint; juros bigint; desconto bigint; venc date;
  novos int := 0; iguais int := 0; atualizados int := 0; duplicidades int := 0; fornecedores_novos int := 0;
  divergencias jsonb := '[]'; ausentes jsonb; auvo jsonb; pcm jsonb; rel jsonb; mudou boolean;
begin
  if not exists (select 1 from public.profiles where id = p_quem and active and role = 'admin') then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then raise exception 'Lista inválida'; end if;
  perform pg_catalog.pg_advisory_xact_lock(740061);
  for i in select value from jsonb_array_elements(p_itens) loop
    chave := i->>'chave'; v_tipo := i->>'tipo'; total := (i->>'valor_centavos')::bigint; venc := (i->>'vencimento')::date;
    pago := coalesce((i->>'pago_centavos')::bigint, 0);
    juros := greatest(pago - total, 0);
    desconto := case when (i->>'quitado')::boolean then greatest(total - pago, 0) else 0 end;
    m := null; t := null; v_cliente := null; v_forn := null;
    select * into m from public.fin_auvo_titulos where origem_chave = chave;
    if m.origem_chave is not null then
      select * into t from public.fin_titulos where id = m.titulo_id for update;
      if m.dado = i->'dado' then
        iguais := iguais + 1;
        if not p_simular and m.detalhe is distinct from coalesce(i->'detalhe', '{}') then update public.fin_auvo_titulos set detalhe = coalesce(i->'detalhe', '{}'), atualizado_em = now() where origem_chave = chave; end if;
        continue;
      end if;
      if t.versao <> m.versao_importada or t.cancelado_em is not null then
        divergencias := divergencias || jsonb_build_object('chave', chave, 'motivo', 'Mudou no Auvo, mas o título já foi alterado no PCM: conferir', 'valor_centavos', total, 'descricao', i->>'descricao');
        continue;
      end if;
    end if;

    if v_tipo = 'receber' or coalesce(i->>'auvo_cliente', '') <> '' then
      select id into v_cliente from public.clients where auvo_id = i->>'auvo_cliente';
      if v_cliente is null then
        divergencias := divergencias || jsonb_build_object('chave', chave, 'motivo', 'Cliente do Auvo sem cadastro vinculado no PCM', 'valor_centavos', total, 'descricao', i->>'descricao');
        continue;
      end if;
    else
      v_nome := coalesce(nullif(left(trim(i->>'fornecedor_nome'), 160), ''), 'Fornecedor do Auvo');
      v_doc := regexp_replace(upper(coalesce(i->>'fornecedor_documento', '')), '[^0-9A-Z]', '', 'g');
      if v_doc <> '' and not fin_privado.documento_valido(v_doc) then v_doc := ''; end if;
      select id into v_forn from public.fin_fornecedores where (v_doc <> '' and documento = v_doc) or lower(trim(nome)) = lower(v_nome) order by (documento = v_doc) desc, criado_em limit 1;
      if v_forn is null and not p_simular then
        insert into public.fin_fornecedores (nome, documento, observacao, criado_por) values (v_nome, v_doc, 'Importado do Auvo', p_quem) returning id into v_forn;
        fornecedores_novos := fornecedores_novos + 1;
      end if;
    end if;
    select id into v_cat from public.fin_categorias where auvo_id::text = i->>'categoria_auvo' limit 1;

    if m.origem_chave is null then
      -- Lançado à mão no PCM com a mesma pessoa, valor e vencimento: não duplica, pede conferência.
      if exists (select 1 from public.fin_titulos x where x.origem <> 'auvo' and x.cancelado_em is null and x.tipo = v_tipo and x.valor_centavos = total and x.vencimento = venc
          and x.cliente_id is not distinct from v_cliente and x.fornecedor_id is not distinct from v_forn) then
        duplicidades := duplicidades + 1;
        divergencias := divergencias || jsonb_build_object('chave', chave, 'motivo', 'Possível duplicidade com título lançado no PCM: não importado', 'valor_centavos', total, 'descricao', i->>'descricao');
        continue;
      end if;
      novos := novos + 1;
      if p_simular then continue; end if;
      insert into public.fin_titulos (tipo, cliente_id, fornecedor_id, descricao, categoria_id, valor_centavos, emissao, competencia, vencimento, forma, observacao, origem, origem_chave, criado_por)
      values (v_tipo, v_cliente, v_forn, i->>'descricao', v_cat, total, (i->>'emissao')::date, date_trunc('month', (i->>'competencia')::date)::date, venc, coalesce(i->>'forma', ''), coalesce(i->>'observacao', ''), 'auvo', chave, p_quem)
      returning id into v_id;
    else
      atualizados := atualizados + 1;
      if p_simular then continue; end if;
      v_id := t.id;
      update public.fin_titulos set cliente_id = v_cliente, fornecedor_id = v_forn, descricao = i->>'descricao', categoria_id = coalesce(v_cat, categoria_id), valor_centavos = total,
        emissao = (i->>'emissao')::date, competencia = date_trunc('month', (i->>'competencia')::date)::date, vencimento = venc, forma = coalesce(i->>'forma', ''),
        observacao = coalesce(i->>'observacao', ''), versao = versao + 1, alterado_em = now() where id = v_id;
    end if;

    -- A baixa vinda do Auvo: se mudou, a anterior é estornada (nada é apagado).
    mudou := not exists (select 1 from public.fin_baixas b where b.titulo_id = v_id and b.estornado_em is null and b.data = (i->>'data_pagamento')::date
        and b.valor_centavos = pago and b.juros_centavos = juros and b.desconto_centavos = desconto);
    if pago = 0 or mudou then
      update public.fin_baixas set estornado_em = now(), estornado_por = p_quem, estornado_motivo = 'Atualização da importação do Auvo' where titulo_id = v_id and estornado_em is null;
    end if;
    if pago > 0 and mudou then
      v_mov := null;
      -- Despesa que o próprio PCM enviou: liga à saída do extrato, para contar uma vez só.
      if v_tipo = 'pagar' then
        select e.movimentacao_id into v_mov from public.fin_envios e where e.estado = 'confirmado' and e.auvo_codigo = split_part(chave, ':', 2)::bigint limit 1;
      end if;
      insert into public.fin_baixas (grupo, titulo_id, data, valor_centavos, juros_centavos, desconto_centavos, movimentacao_id, observacao, criado_por)
      values (gen_random_uuid(), v_id, (i->>'data_pagamento')::date, pago, juros, desconto, v_mov, 'Importada do Auvo', p_quem);
    end if;
    insert into public.fin_auvo_titulos (origem_chave, titulo_id, versao_importada, dado, detalhe)
    select chave, v_id, versao, i->'dado', coalesce(i->'detalhe', '{}') from public.fin_titulos where id = v_id
    on conflict (origem_chave) do update set versao_importada = excluded.versao_importada, dado = excluded.dado, detalhe = excluded.detalhe, atualizado_em = now();
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('chave', a.origem_chave, 'motivo', 'Importado antes e não veio mais do Auvo: conferir')), '[]') into ausentes
    from public.fin_auvo_titulos a where not exists (select 1 from jsonb_array_elements(p_itens) x where x->>'chave' = a.origem_chave);
  divergencias := divergencias || ausentes;

  -- Totais por situação, com a mesma regra dos dois lados.
  with a as (
    select x->>'tipo' tipo, (x->>'valor_centavos')::bigint v,
      case when (x->>'quitado')::boolean or coalesce((x->>'pago_centavos')::bigint, 0) >= (x->>'valor_centavos')::bigint then 'pago'
        when coalesce((x->>'pago_centavos')::bigint, 0) > 0 then 'pago_em_parte' when (x->>'vencimento')::date < hoje then 'vencido'
        when (x->>'vencimento')::date = hoje then 'vence_hoje' else 'em_aberto' end s
    from jsonb_array_elements(p_itens) x)
  select coalesce(jsonb_object_agg(tipo || ':' || s, jsonb_build_object('quantidade', n, 'valor_centavos', soma)), '{}') into auvo
    from (select tipo, s, count(*) n, sum(v)::bigint soma from a group by 1, 2) g;
  select coalesce(jsonb_object_agg(tipo || ':' || situacao, jsonb_build_object('quantidade', n, 'valor_centavos', soma)), '{}') into pcm
    from (select s.tipo, s.situacao, count(*) n, sum(s.valor_centavos)::bigint soma from public.fin_titulos_situacao s
      join public.fin_auvo_titulos a on a.titulo_id = s.id where s.cancelado_em is null group by 1, 2) g;

  rel := jsonb_build_object('simulacao', p_simular, 'encontrados', jsonb_array_length(p_itens), 'novos', novos, 'ja_existentes', iguais,
    'atualizados', atualizados, 'duplicidades_evitadas', duplicidades + iguais, 'fornecedores_criados', fornecedores_novos, 'divergencias', divergencias, 'auvo', auvo, 'pcm', pcm);
  if not p_simular then
    insert into public.fin_auvo_importacoes (quem, relatorio) values (p_quem, rel);
    insert into public.fin_eventos (quem, acao, detalhe) values (p_quem, 'auvo_importar', rel - 'auvo' - 'pcm' - 'divergencias');
  end if;
  return rel;
end $$;
revoke all on function public.fin_srv_importar_auvo(jsonb, uuid, boolean) from public, anon, authenticated;
grant execute on function public.fin_srv_importar_auvo(jsonb, uuid, boolean) to service_role;
