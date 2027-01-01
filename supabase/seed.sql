-- DADOS 100% FICTÍCIOS para rodar o sistema localmente. Nunca aplicar em produção: as senhas são públicas.
-- Logins: gestor@example.com e tecnico@example.com, senha demo1234
-- Aplicado por `npx supabase start` (primeira vez) ou `npx supabase db reset`.

-- Usuários
insert into auth.users (instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change,email_change_token_new)
select '00000000-0000-0000-0000-000000000000',id,'authenticated','authenticated',email,extensions.crypt('demo1234',extensions.gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}','{}',now(),now(),'','','',''
from (values ('11111111-1111-4111-8111-111111111111'::uuid,'gestor@example.com'),('22222222-2222-4222-8222-222222222222','tecnico@example.com')) u(id,email);
insert into auth.identities (provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
select id::text,id,jsonb_build_object('sub',id::text,'email',email,'email_verified',true),'email',now(),now(),now() from auth.users;
insert into public.profiles (id,name,role,job_title) values
 ('11111111-1111-4111-8111-111111111111','Gabriela Gestora','admin','Gestor'),
 ('22222222-2222-4222-8222-222222222222','Tiago Técnico','technician','Técnico');

-- Linhas únicas de configuração
insert into public.auvo_delivery_settings (singleton) values (true) on conflict do nothing;
insert into public.move_settings (id) values (1) on conflict do nothing;
insert into public.fin_ajustes default values;
insert into public.fin_painel default values;
insert into public.fin_sincronizacoes (fonte) values ('inter'),('auvo') on conflict do nothing;
insert into public.vendas_ajustes (raio_km) values (300);
insert into public.fin_categorias (nome, orientacao, lancavel) values
 ('Administrativo','Despesas de funcionamento da empresa: aluguel, água, energia, internet, serviços administrativos e materiais de limpeza.',true),
 ('Alimentação','Café, almoço e jantar das equipes; alimentos e estoque da despensa do escritório.',true),
 ('Benefícios / saúde','Plano de saúde, assistência médica e benefícios concedidos à equipe.',true),
 ('Combustível','Gasolina, etanol, diesel e outros abastecimentos da frota.',true),
 ('Impostos e tributos','DAS do Simples Nacional, DARF, tributos e recolhimentos fiscais.',true),
 ('Materiais e peças','Peças de reposição, materiais elétricos e mecânicos e consumíveis de serviços.',true),
 ('Outros','Despesas eventuais sem categoria específica; revisar a natureza antes de lançar.',true),
 ('Pedágio / mobilidade','Pedágios, tags de pedágio e despesas de mobilidade ligadas ao trabalho.',true),
 ('Tarifas bancárias','Tarifas e despesas cobradas pelas instituições financeiras.',true),
 ('Taxas profissionais','CREA, anuidades e taxas de conselhos ou registros profissionais.',true),
 ('Treinamento e capacitação','Cursos, treinamentos, certificações e materiais de capacitação.',true),
 ('Veículos','Locação, financiamento, parcelas e despesas de veículos, exceto abastecimento e pedágios.',true),
 ('Cartão de Credito','',true),
 ('Equipamentos e ferramentas','',true),
 ('Folha de Pagamento','',true),
 ('Investimentos/Fundos','',true),
 ('Retirada Sócios','',true),
 ('Serviços Terceirizados','',true),
 ('Empréstimo concedido','Não é despesa operacional. Não vai para o Contas a Pagar.',false)
on conflict do nothing;

-- Serviços (os dois primeiros identificadores são usados pela tela)
insert into public.service_types (id,name,kind) values
 ('0000000b-0000-4000-8000-000000000001','Corretiva','corrective'),
 ('0000000b-0000-4000-8000-000000000002','Ascensão','other'),
 ('0000000b-0000-4000-8000-000000000003','Preventiva','preventive'),
 ('0000000b-0000-4000-8000-000000000004','Montagem','installation'),
 ('0000000b-0000-4000-8000-000000000005','Desmontagem','dismantling'),
 ('0000000b-0000-4000-8000-000000000006','Engenharia / laudo','other');

-- Clientes
insert into public.clients (id,name,tax_document,address,city,state,postal_code,phone,email) values
 ('c0000000-0000-4000-8000-000000000001','Condomínio Edifício Aurora (fictício)','11222333000181','Rua das Flores, 10, Centro','Cidade Exemplo','MG','30000-000','(31) 90000-0001','sindico@example.com'),
 ('c0000000-0000-4000-8000-000000000002','Construtora Horizonte Ltda (fictícia)','99888777000166','Avenida Modelo, 500','Cidade Exemplo','MG','30000-000','(31) 90000-0002','obras@example.com'),
 ('c0000000-0000-4000-8000-000000000003','Hotel Panorama (fictício)',null,'Praça Central, 1','Cidade Exemplo','MG','30000-000','(31) 90000-0003','contato@example.com');

-- Equipamentos, contratos e plano preventivo
insert into public.equipment_types (id,name,mobile) values
 ('e1000000-0000-4000-8000-000000000001','Elevador de passageiros',false),
 ('e1000000-0000-4000-8000-000000000002','Elevador cremalheira',true);
insert into public.equipment (id,client_id,type_id,name,asset_code,manufacturer_model,installation_status,operational_status) values
 ('e0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000001','Elevador social A','DEMO-001','Acme / MRL 600','installed','running'),
 ('e0000000-0000-4000-8000-000000000002','c0000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000001','Elevador de serviço B','DEMO-002','Acme / MRL 450','installed','running_pending'),
 ('e0000000-0000-4000-8000-000000000003','c0000000-0000-4000-8000-000000000002','e1000000-0000-4000-8000-000000000002','Cremalheira obra 1','DEMO-003','Acme / Cargo 2000','installed','running'),
 ('e0000000-0000-4000-8000-000000000004','c0000000-0000-4000-8000-000000000003','e1000000-0000-4000-8000-000000000001','Elevador do hotel','DEMO-004','Acme / Home 300','installed','stopped');
insert into public.contracts (id,equipment_id,client_id,starts_on)
select ('f0000000-0000-4000-8000-00000000000'||right(id::text,1))::uuid,id,client_id,(current_date - interval '6 months')::date from public.equipment;
insert into public.plan_versions (id,type_id,version,title,status,source_reference) values
 ('a1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000001',1,'Plano de demonstração — sem validade técnica','published','Fictício');
insert into public.plan_items (plan_version_id,code,subsystem,description,interval_months,acceptance_criteria,sort_order) values
 ('a1000000-0000-4000-8000-000000000001','1.1','Portas','Conferir abertura e fechamento das portas',1,'Movimento suave, sem ruído',1),
 ('a1000000-0000-4000-8000-000000000001','2.1','Segurança','Testar botão de alarme e iluminação de emergência',1,'Acionam imediatamente',2),
 ('a1000000-0000-4000-8000-000000000001','3.1','Mecânico','Inspecionar cabos de tração',3,'Sem fios rompidos',3),
 ('a1000000-0000-4000-8000-000000000001','4.1','Elétrico','Reapertar conexões do quadro de comando',6,'Sem aquecimento',4);

-- Atendimento finalizado (gera a pendência do elevador B). O banco só aceita se quem grava for o próprio técnico.
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',false),set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}',false);
insert into public.visits (equipment_id,client_id,technician_id,service_type_id,status,started_at,ended_at,initial_state,final_state,fault_description,description,pending_description)
values ('e0000000-0000-4000-8000-000000000002','c0000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','0000000b-0000-4000-8000-000000000001','finalized',
 now()-interval '2 days',now()-interval '2 days'+interval '90 minutes','stopped','running_pending','Porta não fechava','Ajuste do operador de porta.','Substituir roldana da porta no próximo atendimento');

select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','',false);

-- Laudos, ferramentas, vendas e propostas
insert into public.laudos (client_name,service,executed_on,due_on,hotel,report_number) values
 ('Hotel Panorama (fictício)','SPDA',current_date-335,current_date+30,true,1),
 ('Hotel Panorama (fictício)','PMOC',current_date-400,current_date-35,true,2);
insert into public.tools (code,name,manufacturer,condition) values
 ('FER-001','Multímetro digital','Acme','boa'),('FER-002','Torquímetro','Acme','boa'),('FER-003','Alicate amperímetro','Acme','desgastada');
insert into public.vendas_negocios (cliente,servico,contato,telefone,origem,valor,etapa,proximo_contato) values
 ('Residencial Girassol (fictício)','Manutenção preventiva','Marina','(31) 90000-0004','Indicação',1800,'novo',current_date+3),
 ('Shopping Modelo (fictício)','Modernização de cabine','Rafael','(31) 90000-0005','Site ou Google',45000,'negociando',current_date+1);
insert into public.move_clients (legal_name,trade_name,cnpj,email) values ('Condomínio Edifício Aurora (fictício)','Edifício Aurora','11222333000181','sindico@example.com');
insert into public.move_service_catalog (name,description,unit_price,billing_type) values
 ('Manutenção preventiva mensal','Visita mensal com checklist.',600,'mensal'),
 ('Atendimento corretivo','Hora técnica.',180,'hora');

-- Financeiro
insert into public.fin_fornecedores (id,nome,documento,criado_por) values ('d0000000-0000-4000-8000-000000000001','Distribuidora de Peças Exemplo','99888777000166','11111111-1111-4111-8111-111111111111');
insert into public.fin_titulos (tipo,fornecedor_id,descricao,valor_centavos,emissao,competencia,vencimento,criado_por) values
 ('pagar','d0000000-0000-4000-8000-000000000001','Roldanas e cabos',128000,current_date-10,date_trunc('month',current_date)::date,current_date+7,'11111111-1111-4111-8111-111111111111');
insert into public.fin_titulos (tipo,cliente_id,descricao,valor_centavos,emissao,competencia,vencimento,criado_por) values
 ('receber','c0000000-0000-4000-8000-000000000001','Mensalidade de manutenção',120000,current_date-20,date_trunc('month',current_date)::date,current_date-5,'11111111-1111-4111-8111-111111111111'),
 ('receber','c0000000-0000-4000-8000-000000000003','Laudo SPDA',90000,current_date-2,date_trunc('month',current_date)::date,current_date+15,'11111111-1111-4111-8111-111111111111');
