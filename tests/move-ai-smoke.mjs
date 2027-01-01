// Percorre o Administrador no navegador com um banco de mentira: acesso, dados, vazio, erro e celular.
import {chromium} from 'playwright';
import {abrirMenu} from './_menu.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid',pasta='browser-results/';fs.mkdirSync(pasta,{recursive:true});
const cab={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const agora=new Date().toISOString();
const vazio={as_of:agora,clients:[],equipment:[],contracts:[],cycles:[],occurrences:[],visits:[],pending:[],downtime:[],profiles:[],outbox:[],plan_items:[]};
const cheio={...vazio,clients:[{id:'c',name:'Cliente Fictício'}],
 equipment:[{id:'a',client_id:'c',name:'Elevador 01',asset_code:'X-1',auvo_id:'1',active:true,installation_status:'installed',operational_status:'stopped'}],
 contracts:[{id:'k',equipment_id:'a',active:true,ends_on:'2020-01-01'}],cycles:[{id:'y',equipment_id:'a',ended_at:null}],
 occurrences:[{id:'o',cycle_id:'y',competence:'2020-01-01',due_on:'2020-01-31',status:'open'}],
 visits:[{id:'v',equipment_id:'a',technician_id:'t',status:'finalized',ended_at:'2026-12-01T12:00:00Z'}],
 pending:[{id:'p',equipment_id:'a',origin_visit_id:'v',status:'open',safety_blocking:null,description:'Porta com folga',opened_at:'2026-12-01T12:00:00Z'}]};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||undefined});
async function entrar({papel='admin',snapshot=cheio,falha,viewport={width:1440,height:900},modulos=false,semFinanceiro=false}={}){
 const banco={falha,escritas:[]};
 const context=await browser.newContext({viewport,serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo'}),page=await context.newPage(),erros=[];page.on('pageerror',e=>erros.push(e.message));
 const user={id:'0000000a-0000-4000-8000-000000000003',aud:'authenticated',role:'authenticated',email:'x@fixture.invalid',app_metadata:{},user_metadata:{},created_at:agora},s=Math.floor(Date.now()/1000);
 const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),auth={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:user.id,exp:s+3600})+'.x',refresh_token:'x',expires_in:3600,expires_at:s+3600,token_type:'bearer',user};
 await page.route('https://api.bcb.gov.br/**',route=>route.fulfill({status:200,headers:cab,body:'[]'}));
 await page.route(host+'/**',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname,fim=p.split('/').at(-1);let v=[],status=200;
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cab});
  if(fim==='pcm_contract_prices')return route.fulfill({status:200,headers:cab,body:JSON.stringify([{client_id:'c',client_name:'Cliente do reajuste',monthly_cents:100000,base_date:'2020-01-10',last_index:null,last_pct:null,last_date:null}])});
  if(req.method()!=='GET'&&!p.includes('/auth/')&&!p.includes('/rpc/'))banco.escritas.push(req.method()+' '+p);
  if(p.endsWith('/token'))v=auth;else if(p.endsWith('/auth/v1/user'))v=user;
  else if(fim==='profiles')v=[{id:user.id,name:'Gestor teste',role:papel,active:true}];
  else if(fim==='fin_tenho_acesso'||fim==='vendas_tenho_acesso')v=modulos;
  else if(fim.startsWith('fin_')&&semFinanceiro){status=500;v={message:'falha simulada'}}
  else if(fim==='fin_a_pagar')v=url.searchParams.get('offset')>'0'?[]:[{id:1,codigo:'',beneficiario:'Fornecedor fictício',valor_centavos:900000,vencimento:'2020-01-02',observacao:'',pago_em:null,removido_em:null}];
  else if(fim==='fin_movimentacoes')v=url.searchParams.get('origem_categoria')||url.searchParams.get('offset')>'0'?[]:[{id:'m1',data:'2026-12-03',descricao:'PIX RECEBIDO - Cp :13370835-CONDOMINIO FICTICIO',valor_centavos:123456,categoria_id:null,origem_categoria:null,observacao:'',auvo_codigo:null}];
  else if(fim==='fin_painel')v=url.searchParams.get('offset')>'0'?[]:[{unico:true,saldo_centavos:500000,saldo_em:agora,historico_inicio:'2025-12-01',erro:null}];
  else if(fim==='vendas_negocios')v=[{id:'n',cliente:'Cliente de Venda',servico:'SPDA',valor:1000,etapa:'novo',proximo_contato:'2020-01-01',licitacao_id:null}];
  else if(fim==='vendas_ajustes')v=[{raio_km:null,servicos_ocultos:[]}];
  else if(fim==='pcm_management_snapshot'){if(banco.falha==='negado'){status=400;v={code:'P0001',message:'Acesso restrito ao administrador'}}else if(banco.falha==='rede'){status=500;v={message:'falha simulada'}}else v=snapshot}
  else if(fim==='pcm_case_snapshot')v={cases:[]};
  else if(fim==='laudos'){if(banco.falha==='laudos'){status=500;v={message:'falha simulada'}}else v=snapshot===cheio?[{id:'l',hotel:true,client_name:'Hotel Fictício',service:'SPDA',due_on:'2020-01-01'}]:[]}
  if(Array.isArray(v)&&req.headers().accept?.includes('vnd.pgrst.object'))v=v[0]??null;
  await route.fulfill({status,headers:cab,body:JSON.stringify(v)});
 });
 await page.goto(process.env.PCM_URL??'http://127.0.0.1:4173/');
 await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
 // O gestor já abre no Administrador; o técnico, na área operacional.
 await (papel==='admin'?page.getByRole('heading',{level:1,name:'Administrador'}):page.getByText('Área operacional',{exact:true})).waitFor();
 return {page,context,erros,banco};
}
const abrir=page=>page.getByRole('heading',{level:1,name:'Administrador'}).waitFor();
const foto=async(page,nome)=>{const [w,v]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(w<=v+1,nome+' passou da largura: '+w);await page.screenshot({path:pasta+nome+'.png',fullPage:true})};
const cartao=(page,nome)=>page.getByRole('region',{name:nome,exact:true});

{const {page,context}=await entrar({papel:'technician'});await page.waitForTimeout(500);assert.equal(await page.getByRole('button',{name:'Administrador'}).count(),0);await context.close()}
for(const [nome,viewport] of [['computador',{width:1440,height:900}],['celular',{width:360,height:780}]]){
 const {page,context,erros,banco}=await entrar({viewport});await abrir(page);
 for(const [c,n] of [['Equipamentos ativos','1'],['Preventivas vencidas','1'],['Preventivas nos próximos 7 dias','0'],['Pendências técnicas abertas','1'],['Pendências bloqueantes','0'],['Equipamentos parados','1'],['Contratos vencidos','1'],['Laudos vencidos','1']])
  {await cartao(page,c).locator('.mv-stat-valor').waitFor();assert.equal(await cartao(page,c).locator('.mv-stat-valor').innerText(),n,c)}
 await cartao(page,'Pendências bloqueantes').getByText('1 aberta(s) sem classificação').waitFor();
 await page.getByText('não são liberação técnica').waitFor();await foto(page,'move-ai-'+nome);
 // Cada número abre os registros que o formam.
 for(const [c,n] of [['Equipamentos ativos',1],['Preventivas vencidas',1],['Pendências técnicas abertas',1],['Pendências bloqueantes',0],['Equipamentos parados',1],['Contratos vencidos',1],['Laudos vencidos',1]]){
  await cartao(page,c).getByRole('button').click();const d=page.getByRole('dialog',{name:c});await d.waitFor();assert.equal(await d.locator('section').first().locator('tbody tr').count(),n,'lista de '+c);
  if(c==='Preventivas vencidas')await page.screenshot({path:pasta+'move-ai-lista-'+nome+'.png'});
  await d.getByRole('button',{name:'Voltar'}).click();await d.waitFor({state:'detached'});
 }
 await page.getByRole('heading',{name:'Reajuste neste mês (1)'}).waitFor();
 const menu=async t=>{await abrirMenu(page);await page.getByRole('navigation',{name:'Menu do Administrador'}).getByRole('button',{name:t}).click()};
 await menu('Agentes');assert.equal(await page.locator('.move-ai-links a[target=_blank][rel="noopener noreferrer"]').count(),7);await foto(page,'move-ai-agentes-'+nome);
 await menu('Áreas');await page.getByText('não tem acesso ao módulo Financeiro').waitFor();await page.getByText('não tem acesso ao módulo Vendas').waitFor();
 await page.getByRole('button',{name:'Planos de manutenção'}).click();await page.getByRole('heading',{level:1,name:'Planos de manutenção'}).waitFor();
 assert.deepEqual(banco.escritas,[],'o Administrador não grava nada');assert.deepEqual(erros,[]);await context.close();
}
{const {page,context}=await entrar({snapshot:vazio});await abrir(page);await cartao(page,'Laudos vencidos').getByText('Nenhum laudo cadastrado.').waitFor();assert.equal(await cartao(page,'Preventivas vencidas').locator('.mv-stat-valor').innerText(),'0');await context.close()}
{const {page,context,banco}=await entrar({falha:'rede'});await abrir(page);const b=page.getByRole('button',{name:'Tentar novamente'});await b.waitFor();assert.equal(await page.locator('.mv-stat').count(),0,'erro não vira zero');banco.falha=undefined;await b.click();await cartao(page,'Preventivas vencidas').waitFor();await context.close()}
{const {page,context}=await entrar({falha:'laudos'});await abrir(page);await cartao(page,'Laudos').getByText('Não foi possível consultar os laudos.').waitFor();await context.close()}
{const {page,context}=await entrar({falha:'negado'});await abrir(page);await page.getByRole('heading',{name:'Sem acesso'}).waitFor();assert.equal(await page.locator('.mv-stat').count(),0);await context.close()}
for(const [nome,viewport] of [['computador',{width:1440,height:900}],['celular',{width:360,height:780}]]){
 const {page,context,erros,banco}=await entrar({modulos:true,viewport});await abrir(page);
 await cartao(page,'Entrou de clientes').getByRole('button').click();const d=page.getByRole('dialog',{name:'Entrou de clientes'});await d.getByText('CONDOMINIO FICTICIO').waitFor();
 assert.match(await d.locator('.total').innerText(),/1\.234,56/);await d.getByRole('button',{name:'Voltar'}).click();await d.waitFor({state:'detached'});
 await cartao(page,'Negócios para hoje').getByRole('button').click();await page.getByRole('dialog',{name:'Negócios para hoje'}).getByText('Cliente de Venda').waitFor();await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});
 await page.getByText('Contas a pagar no radar: 1 vencida(s)',{exact:false}).click();await page.getByText('Fornecedor fictício',{exact:false}).waitFor();await page.getByText('Caixa previsto negativo',{exact:false}).waitFor();
 await foto(page,'move-ai-modulos-'+nome);
 assert.deepEqual(banco.escritas,[],'o Administrador não grava nada nem consulta o banco Inter');assert.deepEqual(erros,[]);await context.close();
}
{const {page,context}=await entrar({modulos:true,semFinanceiro:true});await abrir(page);const f=page.getByRole('region',{name:'Financeiro'});await f.getByText('Não foi possível consultar o financeiro.').waitFor();assert.equal(await f.locator('.mv-stat').count(),0,'erro não vira zero');await context.close()}
await browser.close();console.log('PASS: Administrador');
