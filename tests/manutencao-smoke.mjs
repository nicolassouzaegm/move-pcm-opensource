// Todas as telas da Manutenção (gestor), inclusive os formulários principais abertos, com registros de mentira e textos longos: sem rolagem lateral da página,
// alvo de toque no celular, datas em pt-BR e sem identificador interno à mostra.
// SHOTS=<pasta> grava uma captura por tela; SIZES=390x844,1366x768 limita os tamanhos.
import {chromium} from 'playwright';
import {abrirGrupo,abrirMenu,abrirModulo,abrirTela} from './_menu.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid',uid='0000000a-0000-4000-8000-000000000003',tech='0000000a-0000-4000-8000-000000000001';
const headers={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS','access-control-allow-headers':'*','access-control-expose-headers':'content-range'};
const user={id:uid,aud:'authenticated',role:'authenticated',email:'admin@fixture.invalid',app_metadata:{},user_metadata:{},created_at:'2026-12-01T00:00:00Z'};
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const longName='Condomínio Residencial Jardim das Palmeiras Imperiais — Torre B';
const clients=[1,2,3].map(n=>({id:uuid(n),name:n===1?longName:'Cliente fictício '+n,auvo_id:'900'+n,active:true,tax_document:'00.000.000/0001-0'+n,address:'Rua de Teste, 100',city:'Belo Horizonte',state:'MG',phone:'(31) 90000-0000',email:'contato@fixture.invalid',postal_code:'30000-000',auvo_dirty:false,auvo_error:null}));
const equipment=[1,2,3].map(n=>({id:uuid(10+n),name:n===1?'Elevador de cremalheira para carga e passageiros — cabine dupla':'Grua torre '+n,auvo_id:'80'+n,asset_code:'PAT-000'+n,client_id:uuid(n),type_id:uuid(20),installation_status:'installed',operational_status:n===2?'stopped':'running',manufacturer_model:'Fabricante Modelo X',internal_code:'INT-'+n,technical_notes:null,auvo_dirty:false,auvo_error:null,active:true,clients:{name:clients[n-1].name,active:true,auvo_id:'900'+n},equipment_types:{name:'Elevador Cremalheira',mobile:true},category:'Elevador Cremalheira'}));
const visits=[1,2,3].map(n=>({id:uuid(30+n),status:'finalized',started_at:'2026-12-1'+n+'T11:00:00Z',ended_at:'2026-12-1'+n+'T13:30:00Z',technician_id:tech,client_id:uuid(n),equipment_id:uuid(10+n),service_type_id:'0000000b-0000-4000-8000-000000000001',service_name:'Manutenção Corretiva',description:'Troca do contator principal e testes de segurança no equipamento, com liberação para uso.',clients:clients[n-1],equipment:equipment[n-1],service_types:{name:'Manutenção Corretiva'},profiles:{name:'Técnico fictício'},visit_book_records:[],visit_amendments:[],attachments:[],signature_requests:[],integration_outbox:[],visit_item_results:[],outcome:'running',final_state:'running'}));
const profiles=[{id:uid,name:'Gestor teste',role:'admin',active:true},{id:tech,name:'Técnico fictício com nome bastante comprido da Silva',role:'technician',active:true}];
const snapshot={as_of:'2026-12-20T12:00:00Z',equipment,clients,visits,profiles,downtime:[],contracts:[],cycles:[],plan_items:[],occurrences:[],pending:[],outbox:[]};
const tables={
 clients,equipment,profiles,visits,
 equipment_types:[{id:uuid(20),name:'Elevador Cremalheira',mobile:true},{id:uuid(21),name:'Grua',mobile:false}],
 service_types:[{id:uuid(40),name:'Ascensão',kind:'other',active:true,auvo_id:'1'},{id:uuid(41),name:'Inspeção periódica de cabos de aço e dispositivos de segurança',kind:'other',active:false,auvo_id:null}],
 contracts:[{id:uuid(50),equipment_id:uuid(11),client_id:uuid(1),equipment:{name:equipment[0].name},clients:{name:longName},starts_on:'2026-01-01',ends_on:'2026-12-31',active:true}],
 plan_versions:[{id:uuid(60),type_id:uuid(20),version:1,title:'Plano preventivo de elevador cremalheira',status:'published',source_reference:'Manual',created_at:'2026-12-01T12:00:00Z'}],
 plan_items:[{id:uuid(61),plan_version_id:uuid(60),code:'1',subsystem:'Portas',description:'Verificar portas e intertravamentos',interval_months:1,acceptance_criteria:'Sem falhas',sort_order:1}],
 laudos:[{id:uuid(70),client_name:'Hotel fictício',service:'SPDA',executed_on:'2025-12-01',due_on:'2026-01-01',has_contract:true,notes:null,report_number:12},{id:uuid(71),client_name:'Hotel fictício',service:'GERADOR',executed_on:'2026-05-05',due_on:'2099-05-05',has_contract:false,notes:'Observação longa sobre o laudo anterior e o que conferir'}],
 tools:[{id:uuid(85),code:'FER-001',name:'Multímetro fictício de nome bastante comprido para painel',serial_number:'SERIE-0001',condition:'boa',calibration_due:new Date().toISOString().slice(0,10),holder_id:tech,lost:false,active:true}],
 tool_movements:[{id:1,tool_id:uuid(85),kind:'entrega',from_id:null,to_id:tech,condition:'boa',note:'',created_at:'2026-12-10T12:00:00Z',accepted_at:null}],
 safety_records:[{id:1,profile_id:tech,kind:'treinamento',title:'Treinamento fictício de trabalho em altura',issued_on:'2025-01-02',expires_on:'2026-01-02',reference:'CERT-0001',note:'',acknowledged_at:null,voided_at:null,void_reason:null}],
 company_vehicles:[{id:uuid(80),name:'Utilitário branco',plate:'ABC1D23',driver:'Motorista fictício',tracker:'Rastreador 1',last_address:'Avenida de Teste, 1000, Belo Horizonte, MG',seen_at:'2026-12-20T12:00:00Z'}],
 audit_events:[{id:uuid(90),actor_id:uid,entity_type:'equipment',entity_id:uuid(11),action:'UPDATE',old_values:{name:'Antigo',operational_status:'running',internal_code:'INT-1',technical_notes:'Texto longo de observação técnica anterior'},new_values:{name:'Novo',operational_status:'stopped',internal_code:'INT-1',technical_notes:'Texto longo de observação técnica nova'},created_at:'2026-12-20T12:00:00Z'}],
 technical_pending:[{id:uuid(91),visit_id:visits[0].id,equipment_id:uuid(11),client_id:uuid(1),description:'Substituir sapata de freio e revisar cabo de comando',status:'open',severity:'high',created_at:'2026-12-10T12:00:00Z',due_on:'2026-12-30',equipment:equipment[0],visits:visits[0]}],
 launch_requests:[{id:uuid(92),technician_id:tech,client_id:uuid(1),client_name:longName,service_date:'2026-12-18',message:'Realizar lançamento do serviço executado.',status:'pending',created_at:'2026-12-20T12:00:00Z',visit_id:null}],
 visit_book_records:[{visit_id:visits[0].id,signed:false,recorded_at:'2026-12-11T12:00:00Z',resolved_at:null,resolution:null,visits:visits[0]}],
 auvo_historical_tasks:[{auvo_task_id:1001,review_status:'pending',payload:{taskDate:'2026-12-05T10:00:00',customerDescription:longName,userFromName:'Autor fictício',userToName:'Responsável fictício',taskTypeDescription:'Corretiva',finished:true,checkInDate:'2026-12-05T10:00:00',checkOutDate:'2026-12-05T11:30:00',equipmentsId:[],orientation:'Orientação',report:'Relato'}}],
};
export const paginas=['Iniciar','Serviços executados','Programação preventiva','Laudos Hotéis','Pendências','Indicadores','Veículos','Ferramentas','Segurança do trabalho','Clientes','Equipamentos','Equipe técnica','Prontuário','Categorias','Serviços','Contratos','Central de alertas','Classificação de falhas','Avisos aos técnicos','Planos de manutenção','Preventivas','Corretivas','Pendências documentais','Segurança e backup','Integração','Auditoria'];
const grupos={Agenda:['Serviços executados'],Cadastros:['Clientes','Equipamentos','Equipe técnica','Prontuário','Categorias','Serviços','Contratos'],Manutenção:['Central de alertas','Classificação de falhas','Avisos aos técnicos','Planos de manutenção','Preventivas','Corretivas','Pendências documentais'],Administração:['Indicadores','Veículos','Ferramentas','Segurança do trabalho','Segurança e backup','Integração','Auditoria']};
const formularios={'Laudos Hotéis':'+ Novo laudo','Contratos':'Novo contrato','Clientes':'+ Novo cliente','Equipamentos':'+ Novo equipamento','Veículos':'+ Novo veículo'};
const sizes=(process.env.SIZES??'360x800,390x844,430x932,768x1024,1024x768,1366x768,1920x1080').split(',').map(s=>s.split('x').map(Number));
const shots=process.env.SHOTS;if(shots)fs.mkdirSync(shots,{recursive:true});
const browser=await chromium.launch();
const problemas=[];
try{
 for(const [width,height] of sizes){
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo'}),page=await context.newPage();
  page.on('pageerror',e=>problemas.push(width+' erro na página: '+e.message));
  const now=Math.floor(Date.now()/1000),part=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const token=part({alg:'HS256'})+'.'+part({sub:uid,role:'authenticated',exp:now+3600,iat:now})+'.fixture';
  await page.route(host+'/**',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname;
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   const nome=p.split('/').at(-1);let v=tables[nome]??[];
   if(p.endsWith('/auth/v1/token'))v={access_token:token,refresh_token:'r',expires_in:3600,expires_at:now+3600,token_type:'bearer',user};
   else if(p.endsWith('/auth/v1/user'))v=user;
   else if(p.endsWith('_tenho_acesso'))v=false;
   else if(p.includes('/rpc/'))v=nome==='pcm_management_snapshot'?snapshot:nome==='pcm_case_snapshot'?{cases:[]}:nome==='pcm_integrity_report'?{checked_at:snapshot.as_of,visits:3,attachments:0,missing_objects:0,missing_signature_links:0,mismatched_open_cycles:0,rls_disabled:[],public_bucket:false,auvo_enabled:false}:null;
   else if(p.endsWith('/functions/v1/pcm-users'))v={users:[{id:tech,name:profiles[1].name,email:'tecnico.com.endereco.bastante.comprido@fixture.invalid',role:'technician',active:true,must_change_password:false,last_sign_in_at:'2026-12-18T12:00:00Z'}]};
   else if(p.includes('/functions/v1/'))v={skipped:true};
   else if(nome==='profiles'&&u.searchParams.get('id')==='eq.'+uid)v=[profiles[0]];
   if(Array.isArray(v)&&req.headers()['accept']?.includes('vnd.pgrst.object'))v=v[0]??null;
   await route.fulfill({status:200,headers:{...headers,'content-range':Array.isArray(v)?'0-'+Math.max(v.length-1,0)+'/'+v.length:'*/0'},body:JSON.stringify(v)});
  });
  await page.goto('http://127.0.0.1:4173/');
  // Fonte de sistema larga (a do Linux do CI): se cabe com ela, cabe nas dos celulares.
  await page.addStyleTag({content:'body,.manager,.technician,button,input,select,textarea{font-family:"DejaVu Sans",sans-serif!important}'});
  await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await abrirModulo(page,'Manutenção');await page.getByRole('heading',{level:1,name:'Iniciar'}).waitFor();
  const aside=page.getByRole('navigation',{name:'Menu principal'});
  const conferir=async(label,arquivo)=>{
   const r=await page.evaluate(celular=>{
    const main=document.querySelector('main');
    const visivel=e=>{const b=e.getBoundingClientRect();return b.width>0&&b.height>0&&getComputedStyle(e).visibility!=='hidden'};
    const altura=e=>Math.round((e.matches('.mv-stat-abrir')?e.closest('.mv-stat'):e).getBoundingClientRect().height); // no cartão, o alvo é o cartão inteiro
    const baixos=celular?[...main.querySelectorAll('button,input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]),select')].filter(e=>visivel(e)&&!e.matches('.ajuda,.abrir,.observacao,.ordenar,.texto')&&altura(e)<40).map(e=>(e.textContent||e.getAttribute('aria-label')||e.tagName).slice(0,30)+' '+altura(e)):[];
    const texto=main.innerText;
    return {sobra:document.documentElement.scrollWidth-innerWidth,baixos,iso:texto.match(/\b20\d\d-\d\d-\d\d\b/g),ids:texto.match(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g)};
   },width<=720);
   if(r.sobra>1)problemas.push(label+' rolagem lateral +'+r.sobra);
   if(r.baixos.length)problemas.push(label+' alvo baixo: '+r.baixos.slice(0,4).join(' | '));
   if(r.iso)problemas.push(label+' data aaaa-mm-dd: '+r.iso[0]);
   if(r.ids)problemas.push(label+' identificador interno à mostra');
   if(shots)await page.screenshot({path:shots+'/'+width+'-'+arquivo.replaceAll(' ','_')+'.png',fullPage:true});
  };
  for(const nome of paginas){
   const label=nome+' '+width;
   await abrirMenu(page);
   const grupo=Object.keys(grupos).find(g=>grupos[g].includes(nome));
   if(grupo)await abrirGrupo(page,grupo);
   await aside.getByRole('button',{name:nome,exact:true}).click();
   await page.waitForTimeout(350);
   await conferir(label,nome);
   if(nome==='Iniciar'){await page.locator('main').getByRole('button',{name:'Calibração de ferramentas: 1'}).waitFor();await page.locator('main').getByRole('button',{name:'Segurança do trabalho: 1'}).waitFor()}
   // Primeiro registro aberto (detalhe embaixo da linha).
   const detalhe={'Clientes':'.reg-heading','Equipamentos':'.eq-heading','Serviços executados':'Ver detalhes','Equipe técnica':'Cadastrar usuários e acessos'}[nome];
   if(detalhe){
    const alvo=detalhe.startsWith('.')?page.locator('main '+detalhe).first():page.locator('main').getByText(detalhe,{exact:true}).first();
    await alvo.click();await page.waitForTimeout(350);await conferir(label+' (detalhe)',nome+'_detalhe');
    if(nome==='Equipe técnica'){const editar=page.locator('.team-users').getByRole('button',{name:/Editar|Alterar/}).first();if(await editar.count()){await editar.click();await page.waitForTimeout(250);await conferir(label+' (editar usuário)',nome+'_editar')}await alvo.click()}
    else await alvo.click().catch(()=>{});
   }
   // Formulário principal da tela aberto.
   const abrir=formularios[nome];
   if(abrir){
    await page.locator('main').getByText(abrir,{exact:true}).click();await page.waitForTimeout(250);
    await conferir(label+' (formulário)',nome+'_form');
   }
  }
  // Prioridades sempre à vista, nomes de indicador inteiros e cabeçalho de tabela fixo na rolagem.
  await abrirTela(page,'Iniciar');const faixa=page.getByRole('group',{name:'Prioridades'});await faixa.getByText('Laudos vencidos').waitFor();
  assert.deepEqual(await faixa.locator('button>span:not(.mv-escopo)').allInnerTexts(),['Laudos vencidos','Equipamentos parados','Preventivas próximas (7 dias)']);await faixa.getByText('Hotéis').waitFor();
  const cortados=await page.evaluate(()=>[...document.querySelectorAll('.mv-stat *,.mv-coleta *,.mv-prioridades *,.mv-escopo')].filter(e=>e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).display!=='inline').map(e=>e.textContent));
  if(cortados.length)problemas.push(width+' indicador cortado: '+cortados.join(' | '));
  await faixa.getByRole('button',{name:/Laudos vencidos/}).click();await page.getByRole('heading',{level:1,name:'Controle de laudos Hotéis'}).waitFor();await page.locator('.laudo-table tbody tr').first().waitFor();
  if(width>1100){
   const topo=await page.evaluate(async()=>{const linha=document.querySelector('.laudo-table tbody tr');for(let i=0;i<60;i++)linha.after(linha.cloneNode(true));scrollTo(0,900);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return [document.querySelector('.laudo-table th').getBoundingClientRect().top,document.querySelector('.mv-topbar').getBoundingClientRect().bottom]});
   if(Math.abs(topo[0]-topo[1])>1)problemas.push(width+' cabeçalho da tabela não fica fixo: '+topo);
  }
  console.log(width+'×'+height+' percorrido');await context.close();
 }
}finally{await browser.close()}
assert.deepEqual(problemas,[],'\n'+problemas.join('\n'));
console.log('PASS: manutencao');
