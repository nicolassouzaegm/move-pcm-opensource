// Serviços executados e OS: lista enxuta, detalhes, nome do arquivo e PDF baixado. Tudo com dados fictícios.
import {chromium} from 'playwright';
import {abrirMenu,abrirModulo} from './_menu.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid',pasta='browser-results/';fs.mkdirSync(pasta,{recursive:true});
const browser=await chromium.launch({headless:true});
const headers={'access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*','access-control-expose-headers':'content-range'};
const ids=['5d90f773-d78b-4e38-b776-ed3b7eb17c5b','6d90f773-d78b-4e38-b776-ed3b7eb17c5c','7d90f773-d78b-4e38-b776-ed3b7eb17c5d'];
const clients=[{id:'c1',name:'RST 01 EMPREENDIMENTOS IMOBILIARIOS SPE LTDA'},{id:'c2',name:'Maria Exemplo'}];
const long='Ajuste do freio de emergência, com medição do entreferro e teste em vazio. '.repeat(12);
const visit=(i,c,service,equipment)=>({id:ids[i],client_id:c.id,started_at:'2026-12-23T11:30:00Z',ended_at:'2026-12-23T15:00:00Z',status:'finalized',service_status:'completed',final_state:'running',description:long,fault_description:null,pending_description:null,parts_used:null,parts_required:null,clients:{name:c.name},equipment,service_types:{name:service},profiles:{name:'Técnico Um'}});
const elevator={name:'Elevador Cremalheira',asset_code:'602/22'};
const visits=[visit(0,clients[0],'Ascensão',elevator),visit(1,clients[0],'Manutenção Preventiva mensal',elevator),visit(2,clients[1],'Desmontagem',{name:'Plataforma',asset_code:'77'})];
const order=id=>{const v=visits.find(x=>x.id===id),c=clients.find(x=>x.id===v.client_id);return {
 visit:{...v,revision:1,equipment_id:'e1',initial_state:'running',parts_used:'Lona de freio',pending_description:'Trocar o cabo de comando na próxima visita.'},client:{...c,tax_document:'11222333000181',address:'Rua Um, 10',city:'Ipatinga',state:'MG',postal_code:'35160000'},equipment:{...v.equipment,category:'Elevador Cremalheira',auvo_id:'7004451',manufacturer_model:'C3 equipamentos / EC3 2515'},service:v.service_types.name,technician:'Técnico Um',auvo_task_id:id===ids[1]?null:'8584168'+ids.indexOf(id),homologation:false,review:null,plan:id===ids[1]?{title:'Plano mensal',version:1,source_reference:'Manual'}:null,
 items:id===ids[1]?Array.from({length:45},(_,i)=>({id:'i'+i,code:String(i+1),description:'Verificar item simulado do elevador',criteria:'Sem folga nem ruído',competence:'2026-12-01',result:i%9?'done':'not_done',reason:i%9?null:'Peça em falta'})):[],
 pending_opened:[],pending_resolved:[],attachments:[{id:'s'+id,kind:'signature',path:'assinatura.png'},...Array.from({length:3},(_,i)=>({id:'f'+i+id,kind:'photo',path:'foto'+i+'.png'}))]}};
const art=await browser.newPage();
const draw=(w,h,sign)=>art.evaluate(([w,h,sign])=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');if(sign){x.lineWidth=5;x.beginPath();x.moveTo(20,h*.7);x.bezierCurveTo(w*.3,-h*.3,w*.5,h*1.4,w-20,h*.3);x.stroke()}else{const g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,'#345');g.addColorStop(1,'#cb8');x.fillStyle=g;x.fillRect(0,0,w,h)}return c.toDataURL('image/png').split(',')[1]},[w,h,sign]).then(b=>Buffer.from(b,'base64'));
const images={signature:await draw(600,200,true),tall:await draw(900,1200,false),wide:await draw(1200,900,false)};
const anotados=[];
async function enter(role,viewport){
 const context=await browser.newContext({viewport,serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo',acceptDownloads:true});const page=await context.newPage(),errors=[];page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
 const now=Math.floor(Date.now()/1000),b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),user={id:'89e4456f-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:role+'@fixture.invalid',app_metadata:{},user_metadata:{},created_at:'2026-12-01T00:00:00Z'};
 const auth={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:user.id,role:'authenticated',exp:now+3600,iat:now})+'.fixture',refresh_token:'x',expires_in:3600,expires_at:now+3600,token_type:'bearer',user};
 await page.route(host+'/**',async route=>{const req=route.request(),p=new URL(req.url()).pathname;let value=[];
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(p.includes('/storage/'))return route.fulfill({status:200,headers,contentType:'image/png',body:p.endsWith('assinatura.png')?images.signature:p.endsWith('foto1.png')?images.wide:images.tall});
  if(p.endsWith('/auth/v1/token'))value=auth;else if(p.endsWith('/auth/v1/user'))value=user;
  else if(p.endsWith('/rpc/pcm_os_data'))value=order(req.postDataJSON().p_visit);
  else if(p.endsWith('/rpc/pcm_management_snapshot'))value={as_of:'2026-12-23T12:00:00Z',equipment:[],clients:[],visits:[],profiles:[],downtime:[],contracts:[],cycles:[],plan_items:[],occurrences:[],pending:[],outbox:[]};
  else if(p.endsWith('/rpc/pcm_case_snapshot'))value={cases:[]};
  else if(p.endsWith('/rpc/pcm_log_document_send')){anotados.push(req.postDataJSON());value=null}
  else if(p.endsWith('/rpc/pcm_document_sends'))value=anotados.length?[{sent_at:'2026-12-27T13:00:00Z',sent_by:'Gestor fictício'}]:[];
  else if(p.endsWith('/rpc/pcm_contract_prices'))value=[];
  else if(p.includes('/rpc/')||p.includes('/functions/'))value={};
  else if(p.endsWith('/profiles'))value=[{id:user.id,name:role,role,active:true}];
  else if(p.endsWith('/clients'))value=clients;else if(p.endsWith('/visits'))value=visits;
  else if(p.endsWith('/service_types'))value=[{id:'t1',name:'Ascensão'}];
  if(Array.isArray(value)&&req.headers().accept?.includes('vnd.pgrst.object'))value=value[0]??null;
  await route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(value)})});
 await page.goto('http://127.0.0.1:4173/');await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
 return {page,context,errors};
}
const shot=async(page,name)=>{await page.waitForTimeout(150);const [w,v]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(w<=v+1,name+' passou da largura: '+w+'/'+v);await page.screenshot({path:pasta+name+'.png'})};
const button=(root,name)=>root.getByRole('button',{name,exact:true});
// Cada sessão salva na própria pasta: elas rodam juntas e baixam arquivos de mesmo nome.
async function savePdf(page,label,expected){const layer=page.locator('.pcm-os-layer');const [file]=await Promise.all([page.waitForEvent('download'),button(layer,'Salvar PDF').click()]);assert.equal(file.suggestedFilename(),expected+'.pdf');assert.equal(await page.title(),expected,'o nome vale também ao imprimir');assert.equal(fs.readFileSync(await file.path()).subarray(0,5).toString(),'%PDF-');await file.saveAs(pasta+label+'/'+expected+'.pdf')}
async function manager(viewport,label){
 const {page,context,errors}=await enter('admin',viewport);const mobile=viewport.width<721;
 await abrirModulo(page,'Manutenção');await page.getByRole('heading',{level:1,name:'Iniciar'}).waitFor();const search=page.getByPlaceholder('Buscar no menu');
 await page.waitForLoadState('networkidle');await abrirMenu(page);
 await search.fill('serviços executados');await button(page,'Serviços executados').first().click();
 const rows=page.locator('.history-entry');await rows.nth(2).waitFor();
 await rows.first().scrollIntoViewIfNeeded();await shot(page,'os-lista-'+label);
 if(!mobile)for(const r of await rows.all())assert.ok((await r.boundingBox()).height<80,'cada atendimento cabe em uma linha');
 for(const name of ['Ver detalhes','Emitir OS','Editar','Excluir','Pedir assinatura'])assert.equal(await button(rows.first(),name).count(),1,name);
 await button(rows.first(),'Emitir OS').click();const layer=page.locator('.pcm-os-layer');await layer.getByRole('heading',{level:1}).waitFor();
 await page.waitForFunction(()=>![...document.querySelectorAll('.pcm-os-toolbar button')].some(b=>b.disabled));
 assert.equal(await layer.getByText('REGISTRO DE ATENDIMENTO').count(),1);assert.equal(await layer.getByText(/minuta|revisão pendente/i).count(),0);assert.deepEqual(await layer.locator('.pcm-os-toolbar button').allInnerTexts(),['Fechar OS','Salvar PDF','Imprimir']);await shot(page,'os-aberta-'+label);
 await savePdf(page,label,'OS - RST Empreendimentos - 85841680');await button(layer,'Fechar OS').click();assert.equal(await page.title(),'Move Gestão');
 if(!mobile){
  // Os detalhes mostram só o atendimento, sem dados complementares nem retificações.
  await button(rows.nth(1),'Ver detalhes').click();await rows.nth(1).getByText('Serviços executados:',{exact:false}).waitFor();for(const text of ['Dados complementares da OS','Retificações documentais'])assert.equal(await page.getByText(text).count(),0,text);await shot(page,'os-detalhes');
  await button(rows.nth(1),'Emitir OS').click();await layer.getByRole('heading',{level:1}).waitFor();await savePdf(page,label,'OS - RST Empreendimentos - 6D90F773');await button(layer,'Fechar OS').click();
  // OS única, com dois atendimentos do mesmo cliente.
  const picks=page.getByLabel('Selecionar para OS única');await picks.nth(0).check();assert.equal(await picks.nth(2).isDisabled(),true);await picks.nth(1).check();await button(page,'Gerar OS única').click();await layer.getByRole('heading',{level:1}).waitFor();assert.equal(await layer.getByText(/minuta|revisão pendente/i).count(),0);await savePdf(page,label,'OS - RST Empreendimentos - 85841680 e mais 1');
 }
 assert.deepEqual(errors,[]);await context.close();
}
async function technician(){
 const {page,context,errors}=await enter('technician',{width:390,height:844});await page.getByText('Área operacional',{exact:true}).waitFor();
 await page.getByRole('button',{name:/hist[óo]rico|atendimentos/i}).first().click();const row=page.locator('.history-entry').first();await row.waitFor();await row.scrollIntoViewIfNeeded();
 assert.equal(await button(row,'Emitir OS').count(),0);assert.equal(await button(row,'Editar').count(),1);await shot(page,'os-lista-tecnico');
 await button(row,'Ver detalhes').click();assert.equal(await page.getByText('Dados complementares da OS').count(),0);assert.deepEqual(errors,[]);await context.close();
}
// Envio assistido com o compartilhamento do aparelho simulado: primeiro o navegador pede um novo toque, depois abre.
async function envio(){
 const {page,context,errors}=await enter('admin',{width:360,height:800});
 await page.evaluate(()=>{window.__envios=[];navigator.canShare=()=>true;navigator.share=async d=>{const f=d.files[0];window.__envios.push({nome:f.name,tipo:f.type,inicio:await f.slice(0,5).text()});if(window.__envios.length===1)throw new DOMException('toque','NotAllowedError')}});
 await abrirModulo(page,'Manutenção');await page.getByRole('heading',{level:1,name:'Iniciar'}).waitFor();await page.waitForLoadState('networkidle');
 await abrirMenu(page);await page.getByPlaceholder('Buscar no menu').fill('serviços executados');await button(page,'Serviços executados').first().click();
 await button(page.locator('.history-entry').first(),'Emitir OS').click();const layer=page.locator('.pcm-os-layer');await layer.getByRole('heading',{level:1}).waitFor();
 await button(layer,'Enviar PDF').click();await button(layer,'Enviar agora').waitFor();await shot(page,'os-enviar-celular');
 await button(layer,'Enviar agora').click();await button(layer,'Enviar PDF').waitFor();
 const envios=await page.evaluate(()=>window.__envios);assert.equal(envios.length,2);assert.deepEqual(envios[1],{nome:'OS - RST Empreendimentos - 85841680.pdf',tipo:'application/pdf',inicio:'%PDF-'});
 // Só o compartilhamento que abriu é anotado, não o toque que ainda preparava o arquivo.
 await layer.getByText('por Gestor fictício. A entrega não é confirmada.',{exact:false}).waitFor();assert.equal(anotados.length,1);assert.equal(anotados[0].p_kind,'os');
 assert.deepEqual(errors,[]);await context.close();
}
try{await Promise.all([envio(),manager({width:1600,height:900},'computador'),manager({width:390,height:844},'celular'),technician()]);console.log('OS: ok')}finally{await browser.close()}
