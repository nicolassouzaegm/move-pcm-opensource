// Ferramentas com dados inventados: cadastro, entrega, recusa do banco, etiqueta e o aceite pelo técnico.
import {chromium} from 'playwright';
import {abrirTela} from './_menu.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid',pasta='browser-results/';fs.mkdirSync(pasta,{recursive:true});
const cab={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const HOJE='2026-12-23T15:00:00Z',gestor='0000000a-0000-4000-8000-000000000003',nomeLongo='Técnico fictício com nome bastante comprido da Silva';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||undefined});
async function entrar(viewport,papel){
 const banco={pedidos:[],envios:[],equipes:[],membros:[],recebidos:[],avisos:[],ferramentas:[],movimentos:[],chamadas:[],escritas:[],recusar:false,falha:false};
 const context=await browser.newContext({viewport,serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo'}),page=await context.newPage(),erros=[];page.on('pageerror',e=>erros.push(e.message));
 page.setDefaultTimeout(8000);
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
  else if(p.includes('/storage/v1/object/sign/pcm-tools/'))v={signedURL:'/object/pcm-tools/foto.jpg?token=x'};
  else if(p.includes('/storage/v1/object/pcm-tools/')){if(req.method()==='GET')return route.fulfill({status:200,headers:{...cab,'content-type':'image/svg+xml'},body:'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"/>'});banco.envios.push(p);v={Key:'ok'}}
  else if(fim==='pcm_set_tool_photo'){banco.ferramentas[0].photo_path=a.p_path;v=null}
  else if(banco.recusar&&fim==='pcm_move_tool'){status=400;v={code:'P0001',message:'O responsável mudou. Atualize e confira de novo'}}
  else if(fim==='pcm_tool_register'){banco.ferramentas.push({id:'f1',code:'FER-001',name:a.p_manufacturer+' '+a.p_model,manufacturer:a.p_manufacturer,model:a.p_model,serial_number:a.p_serial,calibration_due:null,condition:'boa',holder_id:null,team_id:null,lost:false,active:true});v='f1'}
  else if(fim==='pcm_save_tool_team'){const id=banco.equipes.length+1;banco.equipes.push({id,name:a.p_name,active:true});banco.membros.push(...a.p_members.map(profile_id=>({team_id:id,profile_id})));v=id}
  else if(fim==='pcm_move_tool'){const f=banco.ferramentas[0];banco.movimentos.push({id:banco.movimentos.length+1,tool_id:f.id,kind:a.p_kind,from_id:f.holder_id,to_id:a.p_to,from_team:f.team_id,to_team:a.p_to_team,condition:a.p_condition,note:a.p_note,created_at:HOJE,accepted_at:null});f.holder_id=a.p_to;f.team_id=a.p_to_team;v=1}
  else if(fim==='pcm_accept_tool'){banco.recebidos.push({movement_id:a.p_movement,profile_id:gestor,received_at:HOJE,receiver_name:"Pessoa teste"});v=null}
  else if(fim==='pcm_report_tool'){banco.avisos.push({id:1,tool_id:a.p_tool,profile_id:gestor,kind:a.p_kind,note:a.p_note,created_at:HOJE});v=null}
  else if(fim==='tool_requests')v=banco.pedidos;
  else if(fim==='pcm_decide_tool'){banco.pedidos[0].status='entregue';v=null}
  else if(fim==='tool_teams')v=banco.equipes;
  else if(fim==='tool_team_members')v=banco.membros;
  else if(fim==='tool_receipts')v=banco.recebidos;
  else if(fim==='tool_reports')v=banco.avisos;
  else if(fim==='tools'){if(banco.falha){status=500;v={message:'falha simulada'}}else{const h=url.searchParams.get('holder_id'),e=url.searchParams.get('team_id');v=banco.ferramentas.filter(f=>(!h||h==='eq.'+f.holder_id)&&(!e||e.includes(String(f.team_id)))).slice(Number(url.searchParams.get('offset')??0))}}
  else if(fim==='tool_movements')v=banco.movimentos.slice(Number(url.searchParams.get('offset')??0));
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
 await abrirTela(page,'Ferramentas','Segurança e patrimônio');
 const tela=page.locator('.ferramentas');await tela.getByText('Nenhuma ferramenta cadastrada.').waitFor();
 await tela.getByText(/^Equipes \(/).click();await tela.getByText('+ Nova equipe').click();
 const nova=tela.getByRole('form',{name:'Nova equipe'});await nova.getByLabel('Nome da equipe').fill('Equipe 1');await nova.getByLabel(nomeLongo).check();await nova.getByRole('button',{name:'Cadastrar equipe'}).click();await tela.getByText('Equipe cadastrada.').waitFor();
 await tela.getByText('Cadastrar ferramenta').click();
 await tela.getByLabel('Fabricante').fill('Fabricante fictício');await tela.getByLabel('Modelo').fill('Multímetro de nome comprido para medição em painel');await tela.getByLabel('Número de série').fill('S1');await tela.getByRole('button',{name:'Cadastrar',exact:true}).click();
 const item=tela.getByRole('region',{name:'FER-001'});await item.getByText('No estoque').waitFor();
 await item.getByRole('button',{name:'Entregar e ver histórico'}).click();
 await item.getByRole('combobox',{name:/^Para/}).selectOption('e:1');banco.recusar=true;await item.getByRole('button',{name:'Registrar entrega'}).click();await tela.getByText('O responsável mudou. Atualize e confira de novo.').waitFor();assert.equal(banco.movimentos.length,0);banco.recusar=false;
 await item.getByRole('combobox',{name:/^Para/}).selectOption('e:1');await item.getByRole('button',{name:'Registrar entrega'}).click();await tela.getByText('Entrega registrada.').waitFor();
 await item.getByText('Falta marcar recebimento').waitFor();
 assert.deepEqual(banco.chamadas.at(-1)[1],{p_tool:'f1',p_kind:'entrega',p_expected_holder:null,p_to:null,p_condition:'boa',p_note:'',p_to_team:1,p_expected_team:null});
 await item.getByRole('button',{name:'Gerar etiqueta QR'}).click();await item.getByAltText('QR do código FER-001').waitFor();
 const png=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=900;c.height=600;c.getContext('2d').fillRect(0,0,900,600);return c.toDataURL('image/png').split(',')[1]}),'base64');
 await item.getByLabel('Adicionar foto').setInputFiles({name:'f.png',mimeType:'image/png',buffer:png});await tela.getByText('Foto guardada.').waitFor();
 assert.match(banco.envios[0],/\/pcm-tools\/f1\/[0-9a-f-]{36}\.jpg$/);
 await item.getByRole('button',{name:'Ver foto'}).click();await item.getByAltText(/^Foto de /).waitFor();
 await foto(page,'ferramentas-'+nome);
 await tela.getByRole('button',{name:/Falta marcar recebimento/}).click();await item.waitFor();await tela.getByRole('button',{name:/No estoque/}).click();await tela.getByText('Nenhuma ferramenta com este filtro.').waitFor();
 await tela.getByRole('button',{name:/Ativas/}).click();await item.getByRole('button',{name:'Fechar',exact:true}).waitFor();
 banco.falha=true;await item.getByRole('button',{name:'Registrar devolução'}).click();await page.getByText('Não foi possível consultar as ferramentas.').waitFor();banco.falha=false;await page.getByRole('button',{name:'Tentar novamente'}).click();await item.getByText('No estoque').waitFor();
 banco.pedidos.push({id:1,profile_id:'t',item:'Multímetro',created_at:HOJE,status:'pendente'});
 await tela.getByRole('group',{name:'Áreas de ferramentas'}).getByText('Solicitações').click();
 await tela.getByLabel('Item em estoque').selectOption('f1');
 await tela.getByText('Confirmar entrega').click();
 await tela.getByText('Nenhuma solicitação em aberto.').waitFor();
 assert.deepEqual(banco.chamadas.at(-1),['pcm_decide_tool',{p_id:1,p_tool:'f1',p_reply:''}]);
 await abrirTela(page,'Realizar serviço');
 await page.locator('.tech-home > .epi-panel:nth-last-child(2) + [aria-label="Minhas ferramentas"]:last-child').waitFor();
 assert.deepEqual(banco.escritas,[],'só grava pelas funções');assert.deepEqual(erros,[]);await context.close();
}
for(const [nome,viewport] of [['computador',{width:1440,height:900}],['celular',{width:360,height:780}]]){
 const {page,context,erros,banco}=await entrar(viewport,'technician');
 await page.getByRole('heading',{name:'Início'}).waitFor();
 banco.membros.push({team_id:1,profile_id:gestor});
 banco.ferramentas.push({id:'f1',code:'FER-001',name:'Multímetro fictício',serial_number:'',calibration_due:null,condition:'boa',holder_id:null,team_id:1,lost:false,active:true});
 banco.movimentos.push({id:1,tool_id:'f1',kind:'entrega',from_id:null,to_id:null,to_team:1,condition:'boa',note:'',created_at:HOJE,accepted_at:null});
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 const minhas=page.getByRole('region',{name:'Minhas ferramentas'});
 await page.locator('.tech-home > .epi-panel:nth-last-child(2) + [aria-label="Minhas ferramentas"]:last-child').waitFor();
 await minhas.getByRole('button',{name:/Solicitar item/}).click();
 await minhas.getByLabel('Ferramenta ou equipamento').fill('Alicate');
 await minhas.getByText('Enviar solicitação').click();
 await minhas.getByText('Solicitação enviada à gestão.').waitFor();
 await minhas.getByRole('button',{name:/Confirmar recebimento/}).click();
 await minhas.getByText('Confirmar que recebi').click();
 await minhas.getByText(/Recebido por Pessoa teste · 23.12.2026/).waitFor();
 for(const [botao,estado] of [['Informar defeito','Defeito informado'],['Solicitar devolução','Devolução solicitada'],['Informar perda','Perda informada']]){
  await minhas.getByText(botao,{exact:true}).click();
  await minhas.getByText('Enviar à gestão').click();
  await minhas.getByText(new RegExp(estado)).waitFor();
 }
 await foto(page,'minhas-ferramentas-'+nome);
 assert.deepEqual(banco.chamadas.filter(([n])=>n==='pcm_report_tool').map(([,a])=>a.p_kind),['defeito','devolucao','perda']);
 assert.deepEqual(banco.escritas,[]);assert.deepEqual(erros,[]);await context.close();
}
await browser.close();console.log('PASS: ferramentas');
