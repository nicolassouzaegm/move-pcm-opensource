// Percorre o módulo Vendas no navegador com um banco de mentira. VENDAS_LICITACOES aponta um JSON opcional com outras licitações.
import {chromium} from 'playwright';
import {abrirMenu,abrirModulo} from './_menu.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid',pasta='browser-results/';
const em=n=>new Date(Date.now()+n*86400000).toISOString();
const lic=(id,x)=>({id,objeto:'Manutenção preventiva e corretiva de elevador',orgao:'Prefeitura Exemplo',municipio:'Ipatinga',km:84,modalidade:'Pregão - Eletrônico',valor:12000,encerra:em(3),link:'https://pncp.gov.br/app/editais/1/2026/1',servicos:['Elevadores'],aberta:true,situacao:'nova',encontrada_em:em(0),...x});
const ficticias=[lic('a',{}),lic('b',{orgao:'Câmara Exemplo',objeto:'Laudo de SPDA',servicos:['SPDA / para-raios'],valor:null,encerra:em(12)}),lic('longe',{orgao:'Prefeitura Distante',km:700})];
const browser=await chromium.launch({headless:true});
const cab={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const vencido=em(-20).slice(0,10);
async function entrar({papel='admin',modulo=true,viewport={width:1440,height:900},escala=1}={}){
 const banco={licitacoes:structuredClone(process.env.VENDAS_LICITACOES?JSON.parse(fs.readFileSync(process.env.VENDAS_LICITACOES,'utf8')):ficticias),negocios:[],ajustes:{raio_km:300,servicos_ocultos:[]},buscas:[{iniciada_em:em(0),concluida_em:em(0),lidas:4836,novas:3,falhas:0}],falhar:false,avisos:[],gravados:[],laudos:[{id:'l1',client_name:'Cliente Aviso',service:'Opacidade - HILUX ABC1D23',review_note:null},{id:'l2',client_name:'Cliente Dúvida',service:'SPDA',review_note:'Cliente repetido'}].map(x=>({executed_on:'2025-12-01',due_on:vencido,has_contract:false,notes:null,report_number:9001,estimated:true,...x}))};
 banco.laudos.push({...banco.laudos[0],id:'l3',client_name:'Cliente Vencendo',service:'PMOC',due_on:em(10).slice(0,10)},{...banco.laudos[0],id:'l4',client_name:'Cliente Antigo',due_on:em(-100).slice(0,10)},{...banco.laudos[0],id:'l5',client_name:'Cliente Futuro',service:'PMOC',due_on:em(200).slice(0,10)});
 const prop=(id,status,number_seq,x)=>({id,status,number_seq,data:em(0).slice(0,10),validade:30,servicos:[{type:'avulso',price:1000,qty:2}],...x});
 banco.propostas=[prop('p1','rascunho',null),prop('p2','enviada',1),prop('p3','emitida',2,{servicos:[{type:'mensal',price:'500',qty:1}]}),prop('p4','enviada',3,{data:'2020-01-01'}),prop('p5','aceita',4),prop('p6','recusada',5)];
 banco.envios=[{proposal_id:'p2',created_at:em(-8)},{proposal_id:'p5',created_at:em(-20)}];
 const context=await browser.newContext({viewport,deviceScaleFactor:escala,serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo'}),page=await context.newPage(),erros=[];page.on('pageerror',e=>erros.push(e.message));
 const user={id:'0000000a-0000-4000-8000-000000000003',aud:'authenticated',role:'authenticated',email:'x@fixture.invalid',app_metadata:{},user_metadata:{},created_at:em(0)},s=Math.floor(Date.now()/1000);
 const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),auth={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:user.id,exp:s+3600})+'.x',refresh_token:'x',expires_in:3600,expires_at:s+3600,token_type:'bearer',user};
 await page.route(host+'/**',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method(),fim=p.split('/').at(-1),id=u.searchParams.get('id')?.slice(3);let v=[],status=200;
  if(m==='OPTIONS')return route.fulfill({status:204,headers:cab});
  if(p.endsWith('/token'))v=auth;else if(p.endsWith('/auth/v1/user'))v=user;
  else if(fim==='profiles')v=[{id:user.id,name:'Alex',role:papel,active:true}];
  else if(fim==='vendas_tenho_acesso'){if(modulo)v=papel==='admin';else{status=404;v={message:'função inexistente'}}}
  else if(fim==='fin_tenho_acesso')v=papel==='admin';
  else if(banco.falhar&&fim.startsWith('vendas_')&&m!=='GET'){status=400;v={message:'Falha simulada'}}
  else if(fim==='vendas_ter_interesse'){const l=banco.licitacoes.find(x=>x.id===req.postDataJSON().p_licitacao);l.situacao='interesse';v='n'+(banco.negocios.length+1);banco.negocios.push({id:v,cliente:l.orgao,servico:l.servicos.join(', '),contato:'',telefone:'',email:'',origem:'Licitação',valor:l.valor,etapa:'novo',proximo_contato:null,observacoes:'',licitacao_id:l.id,criado_em:em(0),atualizado_em:em(0),fechado_em:null})}
  else if(fim==='vendas_buscar_agora'){banco.buscas.unshift({iniciada_em:em(0),concluida_em:null,lidas:0,novas:0,falhas:0});v=2}
  else if(fim==='vendas_licitacoes'){if(m==='PATCH'){const l=banco.licitacoes.find(x=>x.id===id);Object.assign(l,req.postDataJSON());v=[l]}else v=banco.licitacoes}
  else if(fim==='vendas_negocios'){if(m==='POST'){v=[{...req.postDataJSON(),id:'n'+(banco.negocios.length+1),licitacao_id:null,criado_em:em(0),atualizado_em:em(0),fechado_em:null}];banco.negocios.push(...v)}else if(m==='PATCH'){const n=banco.negocios.find(x=>x.id===id);Object.assign(n,req.postDataJSON());if(n.etapa==='ganho')n.fechado_em=em(0);v=[n]}else if(m==='DELETE'){v=banco.negocios.filter(x=>x.id===id);banco.negocios=banco.negocios.filter(x=>x.id!==id)}else v=banco.negocios}
  else if(fim==='vendas_ajustes'){if(m==='PATCH')Object.assign(banco.ajustes,req.postDataJSON());v=[banco.ajustes]}
  else if(fim==='vendas_buscas')v=banco.buscas;
  else if(fim==='laudos'){if(m==='GET')v=u.searchParams.get('hotel')==='eq.false'?banco.laudos:[...banco.laudos,{...banco.laudos[0],id:'h1',client_name:'Hotel Exemplo'}];else{banco.gravados.push(req.postDataJSON());v=[{id:'novo'}]}}
  else if(fim==='move_proposals')v=banco.propostas;
  else if(fim==='move_status_events')v=banco.envios??[];
  else if(fim==='laudo_contatos')v=[{client_name:'Cliente Aviso',phone:'(31) 8000-0001',email:null,notes:null}];
  else if(fim==='laudo_avisos'){if(m==='POST')banco.avisos.push(...req.postDataJSON().map(x=>({...x,created_at:em(0)})));v=banco.avisos}
  if(Array.isArray(v)&&req.headers().accept?.includes('vnd.pgrst.object'))v=v[0]??null;
  await route.fulfill({status,headers:cab,body:JSON.stringify(v)});
 });
 await page.goto(process.env.PCM_URL??'http://127.0.0.1:4173/');
 await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
 if(papel==='admin')await abrirModulo(page,'Manutenção');await (papel==='admin'?page.getByRole('heading',{level:1,name:'Iniciar'}):page.getByText('Área operacional',{exact:true})).waitFor();
 return {page,context,erros,banco};
}
const foto=async(page,nome)=>{const w=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(w[0]<=w[1]+1,nome+' passou da largura: '+w);await page.screenshot({path:pasta+nome+'.png'})};
// "+ Nova proposta" é destaque pedido: pode ser maior que os botões compactos.
const TAMANHOS=[[360,800],[390,844],[430,932],[768,1024],[1024,768],[1366,768],[1920,1080]];
/** Em cada resolução: sem rolagem lateral, toque de 40px ou mais no celular e botões compactos no computador. */
async function medir(page,nome){const antes=page.viewportSize();for(const [width,height] of TAMANHOS){await page.setViewportSize({width,height});await page.waitForTimeout(150);
  const r=await page.evaluate(cel=>{const docs=[document,...[...document.querySelectorAll('iframe')].filter(f=>f.offsetParent).map(f=>f.contentDocument)];const largura=docs.map(d=>d.documentElement.scrollWidth-d.documentElement.clientWidth),ruins=[];
   for(const e of docs.at(-1).querySelectorAll('.vnd button:not(.texto), .vnd a.botao, .vnd input:not([type=checkbox]), .vnd select')){const b=e.getBoundingClientRect();if(!b.width||!b.height||e.closest('.mv-stat,[hidden]'))continue;if(cel?b.height<40:b.height>(e.textContent.trim()==='+ Nova proposta'?48:34))ruins.push((e.textContent||e.name||e.tagName).trim().slice(0,30)+' '+Math.round(b.height))}
   return {largura,ruins}},width<=720);
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+nome+'-'+width+'.png'});
  assert.ok(r.largura.every(x=>x<=1),nome+' '+width+' passou da largura: '+r.largura);assert.deepEqual(r.ruins,[],nome+' '+width)}
 await page.setViewportSize(antes)}
const botao=(page,name)=>page.getByRole('button',{name,exact:true});
fs.mkdirSync(pasta,{recursive:true});
try{
 // Sem o banco pronto, ou para técnico, o botão não existe.
 for(const caso of [{modulo:false},{papel:'technician'}]){const x=await entrar(caso);await x.page.waitForTimeout(600);assert.equal(await botao(x.page,'Vendas').count(),0);await x.context.close()}
 const {page,context,erros,banco}=await entrar();
 const total=banco.licitacoes.length;
 await botao(page,'Vendas').waitFor();assert.deepEqual(await page.getByRole('group',{name:'Módulos'}).getByRole('button').allInnerTexts(),['Administrador','Manutenção','Financeiro','Vendas']);
 await abrirModulo(page,'Vendas');const quadro=nome=>page.getByRole('region',{name:nome}),cartoes=async nome=>quadro(nome).locator('.mv-stat').evaluateAll(l=>l.map(e=>['h3','.mv-stat-valor','.mv-stat-nota'].map(q=>e.querySelector(q).innerText)));await quadro('Propostas').getByText('Em aberto').waitFor();await quadro('Controle de laudos').getByRole('button',{name:/^Vencidos: 2\b/}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Planos de manutenção'}).count(),0,'menu da Manutenção não aparece em Vendas');
 assert.equal(await page.getByText(/Para fazer agora|Radar de licitações/).count(),0);
 assert.deepEqual((await cartoes('Controle de laudos')).map(c=>c.slice(0,2)),[['Vencidos','2'],['Vencendo','1'],['A vencer','1']]);
 assert.deepEqual((await cartoes('Propostas')).map(c=>c.map(t=>t.replace(/\u00a0/g,' '))),[['Rascunhos','1','Continuar'],['Em aberto','2','R$ 2.000,00 + R$ 500,00 por mês · mais 1 vencida'],['Aceitas','1','R$ 2.000,00']]);
 const esperando=quadro('Retornos de propostas');await esperando.getByText('2º retorno · há 8 dias').waitFor();assert.equal(await esperando.locator('li').count(),1);
 await esperando.getByText('Ajustar prazos').click();await esperando.getByLabel('1º retorno (dias)').fill('9');await esperando.getByRole('button',{name:'Salvar prazos'}).click();await esperando.getByText('do menor para o maior',{exact:false}).waitFor();
 await esperando.getByLabel('2º retorno (dias)').fill('10');await esperando.getByRole('button',{name:'Salvar prazos'}).click();await esperando.getByText('Nenhuma proposta esperando retorno.').waitFor();
 assert.deepEqual(banco.ajustes.retorno_dias,[9,10,15]);delete banco.ajustes.retorno_dias;
 await foto(page,'vendas-inicio');await medir(page,'vendas-inicio');
 const menu=page.getByRole('navigation',{name:'Menu de Vendas'});
 for(const [cartao,clientes] of [['Vencidos',['Cliente Aviso','Cliente Dúvida']],['Vencendo',['Cliente Vencendo']],['A vencer',['Cliente Futuro']]]){await quadro('Controle de laudos').getByRole('button',{name:new RegExp('^'+cartao)}).click();await page.locator('.laudo-table tbody tr').first().waitFor();assert.deepEqual((await page.locator('.laudo-table tbody tr td:first-child').allInnerTexts()).sort(),clientes);await menu.getByRole('button',{name:'Início',exact:true}).click()}
 await menu.getByRole('button',{name:/^Licitações/}).click();await page.locator('.licitacao').first().waitFor();
 if(!process.env.VENDAS_LICITACOES){assert.equal(await page.locator('.licitacao').count(),2,'fora do raio não aparece')}
 await foto(page,'vendas-licitacoes');await medir(page,'vendas-licitacoes');
 const antes=await page.locator('.licitacao').count();
 banco.falhar=true;await botao(page.locator('.licitacao').first(),'Descartar').click();await page.getByRole('alert').getByText('Falha simulada').waitFor();assert.equal(await page.locator('.licitacao').count(),antes);banco.falhar=false;
 await botao(page.locator('.licitacao').first(),'Tenho interesse').click();await page.getByText('Pronto. O negócio foi criado',{exact:false}).waitFor();
 assert.equal(banco.negocios.length,1);
 await botao(page.locator('.licitacao').first(),'Descartar').click();await page.getByRole('button',{name:'Descartadas (1)'}).click();await botao(page,'Voltar para a lista').click();await page.getByRole('button',{name:'Descartadas (0)'}).waitFor();
 await botao(menu,'Início').click();await page.getByRole('button',{name:/^Negócios em aberto/}).click();await botao(page,'Novo negócio').click();await medir(page,'vendas-negocio-novo');
 await page.getByLabel('Cliente',{exact:true}).fill('Construtora Exemplo');await page.getByLabel('Serviço',{exact:true}).fill('Montagem de cremalheira');await page.getByLabel('Valor (R$)').fill('abc');await page.getByLabel('Telefone').fill('(33) 99999-0000');
 const hoje=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());await page.getByLabel('Próximo contato').fill(hoje);
 await botao(page,'Salvar').click();await page.getByText('Confira o valor',{exact:false}).waitFor();assert.equal(banco.negocios.length,1);
 await page.getByLabel('Valor (R$)').fill('18.500,00');await botao(page,'Salvar').click();await page.getByText('Negócio salvo.').waitFor();
 assert.equal(banco.negocios[1].valor,18500);assert.equal(banco.negocios[1].proximo_contato,hoje);
 await page.getByText('Falar com o cliente hoje').waitFor();await page.getByText('Enviar a proposta: faltam 3 dias').waitFor();await foto(page,'vendas-negocios');await medir(page,'vendas-negocios');
 await page.getByText('Resultado por origem').click();await page.getByRole('button',{name:'Ver negócios'}).first().click();await page.getByText('Mostrando só a origem').waitFor();await foto(page,'vendas-origem');await medir(page,'vendas-origem');await page.locator('.aviso').getByRole('button',{name:'Ver todas'}).click();
 await page.locator('.lista li').filter({hasText:'Construtora Exemplo'}).getByRole('button',{name:'Abrir'}).click();
 assert.equal(await page.getByRole('link',{name:'Abrir WhatsApp'}).getAttribute('href'),'https://wa.me/5533999990000');await foto(page,'vendas-ficha');
 await page.getByLabel('Etapa').selectOption('perdido');await page.getByLabel('Motivo da perda').selectOption('Preço');await botao(page,'Salvar').click();await page.getByText('Negócio salvo.').waitFor();
 await page.getByText('Por que perdemos').click();await page.getByText(/^1 negócio · /).waitFor();await foto(page,'vendas-perdas');await medir(page,'vendas-perdas');
 await page.locator('details.etapa summary').filter({hasText:'Perdido (1)'}).click();await page.locator('.lista li').filter({hasText:'Construtora Exemplo'}).getByRole('button',{name:'Abrir'}).click();
 await page.getByLabel('Etapa').selectOption('ganho');await botao(page,'Salvar').click();await page.getByText('Negócio salvo.').waitFor();
 assert.equal(banco.negocios.find(n=>n.cliente==='Construtora Exemplo').motivo_perda,'','motivo some quando deixa de ser perdido');
 await menu.getByRole('button',{name:/^Licitações/}).click();await botao(menu,'Ajustes do radar').click();await page.getByLabel(/Distância/).selectOption('');await page.getByLabel('SPDA / para-raios').uncheck();await botao(page,'Salvar ajustes').click();await page.getByText('Ajustes salvos.',{exact:false}).waitFor();
 assert.deepEqual(banco.ajustes,{raio_km:null,servicos_ocultos:['SPDA / para-raios']});await foto(page,'vendas-ajustes');
 await botao(page,'Buscar agora').click();await page.getByText('Procurando agora',{exact:false}).waitFor();assert.ok(await botao(page,'Buscar agora').isDisabled());
 await menu.getByRole('button',{name:/^Laudos/}).click();await page.locator('.laudo-table').getByRole('cell',{name:'Opacidade - HILUX ABC1D23'}).waitFor();await foto(page,'vendas-laudos');
 await botao(page,'+ Novo laudo').click();const novo=page.locator('.laudo-new');await novo.getByLabel('Cliente').fill('Cliente Novo');await novo.getByLabel('Serviço').fill('SPDA');await botao(novo,'Salvar').click();await page.getByText('Laudo incluído.').waitFor();assert.equal(banco.gravados[0].hotel,false,'laudo criado em Vendas não vai para Laudos Hotéis');
 await botao(page,'Avisos aos clientes').click();const aviso=page.locator('.laudo-notice').filter({hasText:'Cliente Aviso'});await aviso.locator('summary').click();
 const zap=await aviso.getByRole('link',{name:'Abrir no WhatsApp'}).getAttribute('href');assert.ok(zap.startsWith('https://wa.me/5531980000001?text='));assert.match(decodeURIComponent(zap),new RegExp('Opacidade - HILUX ABC1D23: '+vencido.split('-').reverse().join('/')));
 assert.equal(await page.locator('.laudo-notice').filter({hasText:'Cliente Dúvida'}).count(),0);await foto(page,'vendas-laudos-avisos');
 await botao(aviso,'Já avisei').click();await aviso.waitFor({state:'detached'});assert.deepEqual(banco.avisos.map(x=>[x.laudo_id,x.stage,x.result]),[['l1','late','sent']]);
 await abrirModulo(page,'Manutenção');await page.getByRole('heading',{level:1,name:'Iniciar'}).waitFor();
 assert.equal(banco.licitacoes.length,total);assert.deepEqual(erros,[]);await context.close();
 const c=await entrar({viewport:{width:390,height:844},escala:2});
 await abrirModulo(c.page,'Vendas');await c.page.getByRole('region',{name:'Controle de laudos'}).getByRole('button',{name:/^Vencidos: 2\b/}).waitFor();await foto(c.page,'vendas-celular-inicio');
 await c.page.getByRole('button',{name:/^Licitações para olhar/}).click();await c.page.locator('.licitacao').first().waitFor();await foto(c.page,'vendas-celular-licitacoes');
 await botao(c.page.locator('.licitacao').first(),'Tenho interesse').click();await botao(c.page.locator('.licitacao').first(),'Tenho interesse').waitFor();
 {const lista=c.page.getByRole('dialog',{name:'Menu'});await abrirMenu(c.page);await lista.waitFor();await c.page.mouse.click(350,700);await lista.waitFor({state:'hidden'})}
 await abrirMenu(c.page);await c.page.getByRole('navigation',{name:'Menu de Vendas'}).getByRole('button',{name:'Início'}).click();await c.page.getByRole('button',{name:/^Negócios em aberto/}).click();await botao(c.page,'Abrir').first().click();await foto(c.page,'vendas-celular-ficha');await medir(c.page,'vendas-ficha');for(const t of ['Laudos','Licitações','Ajustes']){await abrirMenu(c.page);await c.page.getByRole('navigation',{name:'Menu de Vendas'}).getByRole('button',{name:new RegExp('^'+t)}).click();if(t==='Laudos')await c.page.locator('.laudo-table tbody tr').first().waitFor();await medir(c.page,'vendas-'+t.normalize('NFD').replace(/\p{Mn}/gu,''))}
 assert.deepEqual(c.erros,[]);await c.context.close();
 console.log('PASS: módulo Vendas');
}catch(e){for(const x of browser.contexts())for(const p of x.pages())await p.screenshot({path:pasta+'vendas-falha.png'}).catch(()=>{});throw e}
finally{await browser.close()}
