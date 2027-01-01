// Modo técnico (campo) nas 7 resoluções: todas as rotas com equipamento escolhido, depois sem rede. Sem rolagem lateral nem erro.
// SHOTS=<pasta> grava capturas. Dados de mentira.
import {chromium} from 'playwright';
import {abrirMenu} from './_menu.mjs';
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
const hoje=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());
const tables={
 clients,equipment,profiles,visits,
 plan_day_items:[{id:'e-1',day:hoje,note:'EMERGÊNCIA · '+longName+' · porta travada no térreo, morador aguardando na portaria'},{id:'t-'+uuid(91),day:hoje,note:''}],
 equipment_types:[{id:uuid(20),name:'Elevador Cremalheira',mobile:true},{id:uuid(21),name:'Grua',mobile:false}],
 service_types:[{id:uuid(40),name:'Ascensão',kind:'other',active:true,auvo_id:'1'},{id:uuid(41),name:'Inspeção periódica de cabos de aço e dispositivos de segurança',kind:'other',active:false,auvo_id:null}],
 contracts:[{id:uuid(50),equipment_id:uuid(11),client_id:uuid(1),equipment:{name:equipment[0].name},clients:{name:longName},starts_on:'2026-01-01',ends_on:'2026-12-31',active:true}],
 plan_versions:[{id:uuid(60),type_id:uuid(20),version:1,title:'Plano preventivo de elevador cremalheira',status:'published',source_reference:'Manual',created_at:'2026-12-01T12:00:00Z'}],
 plan_items:[{id:uuid(61),plan_version_id:uuid(60),code:'1',subsystem:'Portas',description:'Verificar portas e intertravamentos',interval_months:1,acceptance_criteria:'Sem falhas',sort_order:1}],
 laudos:[{id:uuid(70),client_name:'Hotel fictício',service:'SPDA',executed_on:'2025-12-01',due_on:'2026-01-01',has_contract:true,notes:null,report_number:12},{id:uuid(71),client_name:'Hotel fictício',service:'GERADOR',executed_on:'2026-05-05',due_on:'2099-05-05',has_contract:false,notes:'Observação longa sobre o laudo anterior e o que conferir'}],
 company_vehicles:[{id:uuid(80),name:'Utilitário branco',plate:'ABC1D23',driver:'Motorista fictício',tracker:'Rastreador 1',last_address:'Avenida de Teste, 1000, Belo Horizonte, MG',seen_at:'2026-12-20T12:00:00Z'}],
 audit_events:[{id:uuid(90),actor_id:uid,entity_type:'equipment',entity_id:uuid(11),action:'UPDATE',old_values:{name:'Antigo',operational_status:'running',internal_code:'INT-1',technical_notes:'Texto longo de observação técnica anterior'},new_values:{name:'Novo',operational_status:'stopped',internal_code:'INT-1',technical_notes:'Texto longo de observação técnica nova'},created_at:'2026-12-20T12:00:00Z'}],
 technical_pending:[{id:uuid(91),visit_id:visits[0].id,equipment_id:uuid(11),client_id:uuid(1),description:'Substituir sapata de freio e revisar cabo de comando',status:'open',severity:'high',created_at:'2026-12-10T12:00:00Z',due_on:'2026-12-30',equipment:equipment[0],visits:visits[0]}],
 launch_requests:[{id:uuid(92),technician_id:tech,client_id:uuid(1),client_name:longName,service_date:'2026-12-18',message:'Realizar lançamento do serviço executado.',status:'pending',created_at:'2026-12-20T12:00:00Z',visit_id:null}],
 visit_book_records:[{visit_id:visits[0].id,signed:false,recorded_at:'2026-12-11T12:00:00Z',resolved_at:null,resolution:null,visits:visits[0]}],
 auvo_historical_tasks:[{auvo_task_id:1001,review_status:'pending',payload:{taskDate:'2026-12-05T10:00:00',customerDescription:longName,userFromName:'Autor fictício',userToName:'Responsável fictício',taskTypeDescription:'Corretiva',finished:true,checkInDate:'2026-12-05T10:00:00',checkOutDate:'2026-12-05T11:30:00',equipmentsId:[],orientation:'Orientação',report:'Relato'}}],
};
const rotas=['Início','Ler QR Code','Preventiva','Corretiva','Montagem','Desmontagem','Ascensão','Outros serviços','Meus atendimentos'];
const sizes=(process.env.SIZES??'360x800,390x844,430x932,768x1024,1024x768,1366x768,1920x1080').split(',').map(s=>s.split('x').map(Number));
const shots=process.env.SHOTS;if(shots)fs.mkdirSync(shots,{recursive:true});
const browser=await chromium.launch(),problemas=[];
try{
 for(const [width,height] of sizes){
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo'}),page=await context.newPage();
  page.on('pageerror',e=>problemas.push(width+' erro na página: '+e.message));
  const quem={...user,id:tech,email:'tecnico@fixture.invalid'};
  const now=Math.floor(Date.now()/1000),part=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const token=part({alg:'HS256'})+'.'+part({sub:tech,role:'authenticated',exp:now+3600,iat:now})+'.fixture';
  await page.route(host+'/**',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname,nome=p.split('/').at(-1);
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   let v=tables[nome]??[];
   if(p.endsWith('/auth/v1/token'))v={access_token:token,refresh_token:'r',expires_in:3600,expires_at:now+3600,token_type:'bearer',user:quem};
   else if(p.endsWith('/auth/v1/user'))v=quem;
   else if(p.includes('/rpc/'))v=nome.endsWith('_tenho_acesso')?false:null;
   else if(p.includes('/functions/v1/'))v={skipped:true};
   else if(nome==='profiles')v=[profiles[1]];
   else if(nome==='launch_requests')v=tables.launch_requests;
   if(Array.isArray(v)&&req.headers()['accept']?.includes('vnd.pgrst.object'))v=v[0]??null;
   await route.fulfill({status:200,headers,body:JSON.stringify(v)});
  });
  await page.goto('http://127.0.0.1:4173/');
  // Fonte de sistema larga (a do Linux do CI): se cabe com ela, cabe nas dos celulares.
  await page.addStyleTag({content:'body,.manager,.technician,button,input,select,textarea{font-family:"DejaVu Sans",sans-serif!important}'});
  await page.getByLabel('E-mail').fill(quem.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await page.getByText('Área operacional',{exact:true}).waitFor();
  const plano=page.getByRole('region',{name:'Plano da gestão'});await plano.getByText('porta travada no térreo').waitFor();await plano.getByText('Substituir sapata de freio').waitFor();
  // Na primeira vez nada é acusado; depois, o que chegou aparece como novo até a pessoa marcar.
  assert.equal(await plano.getByText('O plano mudou.').count(),0);
  await page.evaluate(id=>localStorage.setItem('pcm-plano-visto:'+id,'{}'),quem.id);await page.reload();await page.addStyleTag({content:'body,.manager,.technician,button,input,select,textarea{font-family:"DejaVu Sans",sans-serif!important}'});
  await plano.getByText('O plano mudou.').waitFor();assert.equal(await plano.locator('em',{hasText:'Novo'}).count(),2);
  await plano.getByRole('button',{name:'Marcar como visto'}).click();await plano.getByText('O plano mudou.').waitFor({state:'detached'});
  const conferir=async(tela)=>{
   await page.waitForTimeout(250);
   const sobra=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   if(sobra>1)problemas.push(tela+' '+width+' rolagem lateral +'+sobra);
   if(shots)await page.screenshot({path:shots+'/'+width+'-'+tela.replaceAll(' ','_')+'.png',fullPage:true});
  };
  // Navega pelos botões do Início e volta pelo voltar do canto; o menu é conferido à parte, no fim.
  const ir=async rota=>{
   const voltar=page.getByRole('button',{name:'Voltar à tela anterior',exact:true});
   const b=page.locator('main').getByRole('button',{name:new RegExp('^\\W*'+(rota==='Início'?'Preventiva':rota))}).first();
   // Espera a tela terminar de abrir antes de decidir: ou o voltar aparece, ou já está no Início.
   await voltar.or(b).filter({visible:true}).first().waitFor();
   if(await voltar.first().isVisible())await voltar.first().click();
   if(rota==='Início')return;
   await b.waitFor();if(width<=720)assert.ok((await b.boundingBox()).height>=40,rota+' '+width+' botão baixo');
   await b.click();
  };
  for(const rota of rotas){
   await ir(rota);await conferir(rota);
   const cliente=page.getByPlaceholder('Digite o nome do cliente');
   if(await cliente.isVisible().catch(()=>false)){
    await cliente.fill('Residencial');await page.getByRole('button',{name:longName,exact:true}).click();
    const eq=page.locator('label').filter({hasText:/^Equipamento/}).locator('select');
    if(await eq.count()&&await eq.locator('option[value="'+equipment[0].id+'"]').count())await eq.selectOption(equipment[0].id);
    await conferir(rota+' preenchida');
   }
  }
  await ir('Início');const larguras=await page.evaluate(()=>[...document.querySelectorAll('.mv-conteudo>*')].map(e=>e.getBoundingClientRect().width).filter(Boolean));if(Math.max(...larguras)>721)problemas.push(width+' quadro largo demais: '+larguras);
  // Menu MOVE v2 do técnico: todas as telas e o Sair, sem os módulos da gestão.
  await abrirMenu(page);const menu=page.getByRole('navigation',{name:'Menu da área operacional'});
  assert.deepEqual(await menu.getByRole('button').allInnerTexts(),[rotas[0],'Meu Ponto',...rotas.slice(1)],'itens do menu do técnico');assert.equal(await page.getByRole('group',{name:'Módulos'}).count(),0);
  await page.getByRole('button',{name:'Sair do sistema',exact:true,includeHidden:true}).waitFor();if(shots)await page.screenshot({path:shots+'/'+width+'-menu-tecnico.png'});
  await menu.getByRole('button',{name:'Montagem',exact:true}).click();await page.getByRole('heading',{level:1,name:'Montagem'}).waitFor();
  await context.setOffline(true);
  for(const rota of ['Início','Corretiva','Meus atendimentos']){await ir(rota);await conferir('sem rede '+rota)}
  console.log(width+'×'+height+' percorrido');await context.close();
 }
}finally{await browser.close()}
assert.deepEqual(problemas,[],'\n'+problemas.join('\n'));
console.log('PASS: tecnico');
