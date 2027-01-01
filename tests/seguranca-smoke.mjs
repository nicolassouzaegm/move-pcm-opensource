// Segurança e EPI com dados fictícios: gestão e recebimento assinado no modo técnico.
import {chromium} from 'playwright';
import {abrirMenu,abrirModulo,abrirGrupo} from './_menu.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid',pasta='browser-results/';fs.mkdirSync(pasta,{recursive:true});
const cab={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const HOJE='2026-12-23T15:00:00Z',gestor='0000000a-0000-4000-8000-000000000003',nomeLongo='Técnico fictício com nome bastante comprido da Silva';
// Os filtros ficam recolhidos atrás de um botão: abre antes de usar.
const abrirFiltros=async alvo=>{const b=alvo.getByRole('button',{name:/^Filtros/});await b.waitFor();if(await b.getAttribute('aria-expanded')==='false')await b.click()};
const browser=await chromium.launch({headless:true,env:{...process.env,LC_ALL:'C.UTF-8'},/* sem UTF-8 o Chromium troca nome com acento por "download" */executablePath:process.env.CHROME||undefined});
async function entrar(viewport,papel){
 const banco={aprs:[],anexos:[],envios:[],ocorrencias:[],semTabela:false,registros:[],epis:[],falhaEpi:false,chamadas:[],escritas:[],recusar:false,falha:false};
 const context=await browser.newContext({viewport,serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo'}),page=await context.newPage(),erros=[];page.on('pageerror',e=>erros.push(e.message));
 await page.clock.setFixedTime(new Date(HOJE));
 const user={id:gestor,aud:'authenticated',role:'authenticated',email:'x@fixture.invalid',app_metadata:{},user_metadata:{},created_at:HOJE},s=Math.floor(Date.parse(HOJE)/1000);
 const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),auth={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:user.id,exp:s+3600})+'.x',refresh_token:'x',expires_in:3600,expires_at:s+3600,token_type:'bearer',user};
 const pessoas=[{id:gestor,name:'Pessoa teste',role:papel,active:true},{id:'t',name:nomeLongo,role:'technician',active:true}];
 await page.route(host+'/**',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname,fim=p.split('/').at(-1);let v=[],status=200;
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cab});
  if(req.method()!=='GET'&&!p.includes('/auth/')&&!p.includes('/rpc/')&&!p.includes('/storage/'))banco.escritas.push(req.method()+' '+p);
  const a=fim.startsWith('pcm_')?req.postDataJSON():null;if(a)banco.chamadas.push([fim,a]);
  if(p.endsWith('/token'))v=auth;else if(p.endsWith('/auth/v1/user'))v=user;
  else if(fim==='profiles'&&url.searchParams.get('id'))v=[pessoas[0]];
  else if(fim==='profiles')v=pessoas;
  else if(fim.endsWith('_tenho_acesso'))v=false;
  else if(fim==='pcm_add_safety_record'){if(banco.recusar){status=400;v={code:'P0001',message:'Este registro já foi lançado'}}else{banco.registros.push({id:banco.registros.length+1,profile_id:a.p_profile,kind:a.p_kind,title:a.p_title,issued_on:a.p_issued,expires_on:a.p_expires,reference:a.p_reference,note:a.p_note,acknowledged_at:null,voided_at:null,void_reason:null});v=banco.registros.length}}
  else if(fim==='pcm_void_safety_record'){Object.assign(banco.registros.find(r=>r.id===a.p_id),{voided_at:HOJE,void_reason:a.p_reason});v=null}
  else if(fim==='pcm_acknowledge_safety_record'){banco.registros.find(r=>r.id===a.p_id).acknowledged_at=HOJE;v=null}
  else if(fim==='epi_requests')v=banco.epis.slice(Number(url.searchParams.get('offset')??0));
  else if(fim==='pcm_epi_receive'){if(banco.falhaEpi){status=400;v={code:'P0001',message:'Falha simulada ao registrar recebimento'}}else{Object.assign(banco.epis.find(r=>r.id===a.p_id),{status:'received',received_at:HOJE,signature_png:a.p_signature});v=1}}
  else if(fim==='safety_records'){if(banco.falha){status=500;v={message:'falha simulada'}}else v=banco.registros.slice(Number(url.searchParams.get('offset')??0))}
  else if(p.includes('/storage/v1/object/sign/pcm-safety/'))v={signedURL:'/object/pcm-safety/doc.pdf?token=x'};
  else if(p.includes('/storage/v1/object/pcm-safety/')){banco.envios.push(p);v={Key:'ok'}}
  else if(fim==='pcm_add_safety_file'){banco.anexos.push({id:banco.anexos.length+1,record_id:a.p_record,path:a.p_path,created_at:HOJE});v=banco.anexos.length}
  else if(fim==='safety_files')v=banco.anexos;
  else if(fim==='pcm_save_apr'){const c=a.p_content;if(banco.aprs.some(x=>JSON.stringify(x.content)===JSON.stringify(c))){status=400;v={code:'P0001',message:'Esta APR já está guardada'}}else{banco.aprs.push({id:banco.aprs.length+1,happened_on:c.apr.data,place:c.apr.local,activity:c.apr.atividade,content:c});v=banco.aprs.length}}
  else if(fim==='safety_documents')v=banco.aprs;
  else if(fim==='pcm_report_incident'){banco.ocorrencias.push({id:1,reported_by:gestor,happened_on:a.p_happened,kind:a.p_kind,place:a.p_place,description:a.p_description,immediate_action:a.p_action,closed_at:null,action_taken:null});v=1}
  else if(fim==='pcm_close_incident'){Object.assign(banco.ocorrencias[0],{closed_at:HOJE,action_taken:a.p_action});v=null}
  else if(fim==='safety_incidents'){if(banco.semTabela){status=404;v={code:'PGRST205',message:'sem a tabela'}}else v=banco.ocorrencias}
  else if(fim==='pcm_management_snapshot'){status=500;v={message:'fora deste teste'}}
  if(Array.isArray(v)&&req.headers().accept?.includes('vnd.pgrst.object'))v=v[0]??null;
  await route.fulfill({status,headers:cab,body:JSON.stringify(v)});
 });
 await page.goto(process.env.PCM_URL??'http://127.0.0.1:4173/');
 const login=async()=>{await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click()};
 await login();
 return {page,context,erros,banco,pessoas};
}
const foto=async(page,nome)=>{const [w,v]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(w<=v+1,nome+' passou da largura: '+w);await page.screenshot({path:pasta+nome+'.png',fullPage:true})};

for(const [nome,viewport] of [['computador',{width:1440,height:900}],['celular',{width:360,height:780}]]){
 const {page,context,erros,banco}=await entrar(viewport,'admin');
 await abrirModulo(page,'Manutenção');
 await abrirMenu(page);
 await abrirGrupo(page,'Administração');await page.getByRole('navigation',{name:'Menu principal'}).getByRole('button',{name:'Segurança do trabalho'}).click();
 const tela=page.locator('.ferramentas');await tela.getByText('Nenhum registro lançado.').waitFor();
 await tela.getByText('Lançar registro').click();
 const lancar=async()=>{
  await tela.locator('select[name=profile]').selectOption('t');assert.equal(await tela.locator('select[name=kind] option[value=epi]').count(),0,'EPI não se lança aqui: não pediria assinatura');await tela.getByRole('button',{name:'Entregar EPI para assinatura'}).waitFor();await tela.locator('select[name=kind]').selectOption('treinamento');
  await tela.getByLabel('Descrição').fill('NR-35 fictício');await tela.getByLabel('Data',{exact:true}).fill('2025-01-02');await tela.getByLabel('Validade (se houver)').fill('2026-12-01');
  await tela.getByRole('button',{name:'Lançar',exact:true}).click();
 };
 banco.recusar=true;await lancar();await tela.getByText('Este registro já foi lançado.').waitFor();banco.recusar=false;
 assert.equal(await tela.getByLabel('Descrição').inputValue(),'NR-35 fictício','recusa não apaga o que foi digitado');
 await lancar();await tela.getByText('Registro lançado.',{exact:true}).waitFor();
 const item=tela.getByRole('region',{name:'NR-35 fictício — '+nomeLongo});await item.getByText('Vencido · a pessoa ainda não confirmou').waitFor();
 await item.getByLabel('Anexar certificado ou ASO (PDF ou foto)').setInputFiles({name:'certificado.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 ficticio')});await tela.getByText('Anexo guardado.').waitFor();
 assert.match(banco.envios[0],/\/pcm-safety\/1\/[0-9a-f-]{36}\.pdf$/);
 await item.getByRole('button',{name:'Ver PDF'}).click();await item.getByRole('link',{name:'Abrir PDF'}).waitFor();
 await foto(page,'seguranca-'+nome);
 const [arquivo]=await Promise.all([page.waitForEvent('download'),tela.getByRole('button',{name:'Baixar planilha (CSV)'}).click()]);assert.equal(arquivo.suggestedFilename(),'seguranca-do-trabalho.csv');
 const botao=tela.getByRole('button',{name:'Ficha de EPI (PDF)'});assert.equal(await botao.isDisabled(),true,'a ficha é de uma pessoa');
 await abrirFiltros(tela);await tela.getByLabel('Filtrar por pessoa').selectOption('t');
 banco.registros.push({id:900,profile_id:'t',kind:'epi',title:'Capacete',issued_on:'2026-12-01',reference:'31469',voided_at:null});
 banco.epis.push({id:901,profile_id:'t',item:'Capacete',ca:'31469',status:'received',delivered_at:'2026-12-01T12:00:00Z',safety_record_id:900,
  signature_png:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWqkAAAAASUVORK5CYII='});
 const [pdf]=await Promise.all([page.waitForEvent('download'),botao.click()]);assert.ok(pdf.suggestedFilename().endsWith('.pdf'),pdf.suggestedFilename());
 await pdf.saveAs(pasta+'ficha-'+nome+'.pdf');assert.equal(fs.readFileSync(pasta+'ficha-'+nome+'.pdf').subarray(0,4).toString(),'%PDF');
 banco.registros.pop();banco.epis.pop();
 await tela.getByText('Ficha gerada',{exact:false}).waitFor();await tela.getByLabel('Filtrar por pessoa').selectOption('');
 await tela.getByRole('button',{name:/Em dia/}).click();await tela.getByText('Nenhum registro com este filtro.').waitFor();await tela.getByRole('button',{name:/Todos/}).click();
 await tela.getByText('+ APR e permissão de trabalho (PDF)').click();const apr=tela.locator('.apr');
 await apr.getByRole('button',{name:'Salvar APR em PDF'}).click();await apr.getByText('Informe quem vai executar.').waitFor();
 for(const [r,v] of [['Cliente ou local','Hotel fictício'],['Atividade','Troca de cabo fictícia'],['Responsável pela atividade','Pessoa fictícia'],['O que será feito','Acessar o poço'],['Perigo e consequência','Queda'],['Medidas de controle e EPI','Linha de vida']])await apr.getByLabel(r,{exact:true}).fill(v);
 await apr.getByRole('checkbox',{name:nomeLongo}).check();await apr.getByText('1 registro(s) vencido(s)',{exact:false}).waitFor();
 await apr.getByRole('checkbox',{name:'Incluir permissão de trabalho'}).check();await apr.getByLabel('Tipo de trabalho').fill('Altura');await apr.getByLabel('Início').fill('08:00');await apr.getByLabel('Fim').fill('17:00');await apr.getByLabel('Quem autoriza').fill('Gestor fictício');await apr.getByLabel('Condições a conferir antes de começar (uma por linha)').fill('Área isolada\nCinto inspecionado');
 await foto(page,'apr-'+nome);
 const [folha]=await Promise.all([page.waitForEvent('download'),apr.getByRole('button',{name:'Salvar APR em PDF'}).click()]);await folha.saveAs(pasta+'apr-'+nome+'.pdf');assert.equal(fs.readFileSync(pasta+'apr-'+nome+'.pdf').subarray(0,4).toString(),'%PDF');
 const guardar=apr.getByRole('button',{name:'Guardar no sistema'});
 await guardar.click();await apr.getByText('APR guardada no sistema.',{exact:false}).waitFor();
 await guardar.click();await apr.getByText('Esta APR já está guardada.').waitFor();
 assert.deepEqual(banco.aprs[0].content.pessoas.map(p=>p.id),['t'],'guarda só quem vai executar');
 await apr.getByText('APRs guardadas (1)').click();
 const [copia]=await Promise.all([page.waitForEvent('download'),apr.getByRole('button',{name:'Baixar PDF'}).click()]);assert.ok(copia.suggestedFilename().endsWith('.pdf'));
 await foto(page,'apr-guardada-'+nome);
 await page.reload();await abrirModulo(page,'Manutenção');await abrirMenu(page);await abrirGrupo(page,'Administração');await page.getByRole('navigation',{name:'Menu principal'}).getByRole('button',{name:'Segurança do trabalho'}).click();
 await tela.getByText('+ APR e permissão de trabalho (PDF)').click();assert.equal(await apr.getByLabel('Atividade',{exact:true}).inputValue(),'Troca de cabo fictícia','o rascunho volta');await tela.getByText('+ APR e permissão de trabalho (PDF)').click();
 page.once('dialog',d=>d.accept('Lançado errado'));await item.getByRole('button',{name:'Anular'}).click();await item.getByText('Anulado: Lançado errado').waitFor();
 assert.equal(await item.getByRole('button',{name:'Anular'}).count(),0);
 const oc=page.getByRole('region',{name:'Ocorrências de segurança'});await oc.getByText('+ Relatar ocorrência').click();
 await oc.getByLabel('Local').fill('Casa de máquinas fictícia');await oc.getByLabel('O que aconteceu').fill('Escada fictícia sem apoio antiderrapante');await oc.getByRole('button',{name:'Registrar'}).click();
 await oc.getByText('Em aberto',{exact:false}).first().waitFor();assert.deepEqual(banco.chamadas.at(-1),['pcm_report_incident',{p_happened:'2026-12-23',p_kind:'quase_acidente',p_place:'Casa de máquinas fictícia',p_description:'Escada fictícia sem apoio antiderrapante',p_action:''}]);
 page.once('dialog',d=>d.accept('Escada trocada'));await oc.getByRole('button',{name:'Encerrar'}).click();await oc.getByText('Encerrada: Escada trocada',{exact:false}).waitFor();
 await foto(page,'ocorrencias-'+nome);
 assert.deepEqual(banco.escritas,[],'só grava pelas funções');assert.deepEqual(erros,[]);await context.close();
}
for(const [nome,viewport] of [['computador',{width:1440,height:900}],['celular',{width:360,height:780}]]){
 const {page,context,erros,banco}=await entrar(viewport,'technician');
 await page.getByRole('heading',{name:'Início'}).waitFor();
 const epi=page.getByRole('region',{name:'Equipamentos de proteção individual'});
 await epi.waitFor();
 assert.equal(await page.getByRole('region',{name:'Minha segurança do trabalho'}).count(),0);
 assert.equal(await page.getByRole('region',{name:'Ocorrências de segurança'}).count(),0);
 banco.epis.push({id:1,profile_id:gestor,item:'Capacete',status:'delivered',ca:'12345',requested_at:HOJE,delivered_at:HOJE,received_at:null});
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 const botao=epi.getByRole('button',{name:/Marcar recebimento/});await botao.getByText('1 para assinar').waitFor();
 const pedir=await epi.getByRole('button',{name:/Solicitar EPI/}).boundingBox(),receber=await botao.boundingBox();
 assert.ok(pedir&&receber&&Math.abs(pedir.height-receber.height)<2&&receber.height<=85,'botões alinhados e compactos');
 await foto(page,'epi-'+nome);
 await botao.click();await epi.getByRole('button',{name:'Assinar recebimento'}).click();
 const dialog=page.getByRole('dialog',{name:'Assinatura em tela cheia'});await dialog.waitFor();
 const confirmar=dialog.getByRole('button',{name:'Confirmar recebimento'});assert.equal(await confirmar.isDisabled(),true);
 const pad=await dialog.getByLabel('Área de assinatura').boundingBox();assert.ok(pad);
 await page.mouse.move(pad.x+pad.width*.4,pad.y+pad.height*.3);await page.mouse.down();await page.mouse.move(pad.x+pad.width*.6,pad.y+pad.height*.5,{steps:6});await page.mouse.up();
 banco.falhaEpi=true;await confirmar.click();await dialog.getByText('Falha simulada ao registrar recebimento').waitFor();
 assert.equal(banco.epis[0].status,'delivered');assert.equal(await confirmar.isEnabled(),true);
 banco.falhaEpi=false;await confirmar.click();await dialog.waitFor({state:'detached'});await epi.getByText('Recebimento assinado e registrado.').waitFor();
 assert.equal(banco.epis[0].status,'received');assert.match(banco.epis[0].signature_png,/^data:image\/png;base64,/);
 assert.equal(banco.chamadas.filter(([fn])=>fn==='pcm_epi_receive').length,2,'uma tentativa recusada e um único recebimento');
 assert.equal(await epi.getByRole('button',{name:'Registrar recebimento',exact:true}).count(),0);
 assert.deepEqual(banco.escritas,[]);assert.deepEqual(erros,[]);await context.close();
}
await browser.close();console.log('PASS: segurança do trabalho e EPI');
