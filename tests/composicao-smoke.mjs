// Composição do valor do serviço no navegador, com dados inventados: Agenda, itens, desconto, salvar,
// recarregar, editar, celular de 360px e OS nas três opções. O "banco" é imitado com a mesma conta da tela.
import {chromium} from 'playwright';
import {abrirMenu,abrirModulo,abrirGrupo} from './_menu.mjs';
import {calcular,totalLinha} from '../src/domain/composicao.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid',pasta='browser-results/';fs.mkdirSync(pasta,{recursive:true});
const cab={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const HOJE='2026-12-23T15:00:00Z',VISITA='5d90f773-d78b-4e38-b776-ed3b7eb17c5b';
const categorias=['Serviço principal','Mão de obra','Peças','Deslocamento'].map((name,i)=>({id:'cat'+i,name,active:true}));
const visita={id:VISITA,client_id:'c',equipment_id:'e',technician_id:'u',status:'finalized',service_status:'completed',final_state:'running',description:'Troca de contator',started_at:'2026-12-23T11:00:00Z',ended_at:'2026-12-23T13:00:00Z',clients:{name:'Condomínio Fictício'},equipment:{name:'Elevador 01',asset_code:'X-1'},service_types:{name:'Manutenção Corretiva'},profiles:{name:'Técnico Fictício'}};
// Segundo atendimento do mesmo cliente, para a OS consolidada.
const outra={...visita,id:'6d90f773-d78b-4e38-b776-ed3b7eb17c5c',description:'Ajuste de porta',started_at:'2026-12-24T11:00:00Z',ended_at:'2026-12-24T12:00:00Z'};
const tabelas={visits:[visita,outra],clients:[{id:'c',name:'Condomínio Fictício'}],equipment:[{id:'e',client_id:'c',name:'Elevador 01',asset_code:'X-1',active:true}],
 profiles:[{id:'u',name:'Técnico Fictício',role:'technician',active:true}],service_types:[{id:'t',name:'Manutenção Corretiva'}],
 plan_day_items:[{id:'e-7',day:'2026-12-28',note:'09:00 · Condomínio Fictício',technician_id:'u',appointment_time:'09:00:00',appointment_client:'c',appointment_equipment:'e'}]};
const ordem={visit:{...visita,revision:1,initial_state:'running'},client:{name:'Condomínio Fictício'},equipment:{name:'Elevador 01',category:'Elevador',asset_code:'X-1',manufacturer_model:'Fictício / F1'},service:'Manutenção Corretiva',technician:'Técnico Fictício',auvo_task_id:'123',homologation:false,review:null,plan:null,items:[],pending_opened:[],pending_resolved:[],attachments:[]};
const banco={composicoes:{},gravacoes:[],cobrancas:[],consultas:[]};
const estado=ref=>{const c=banco.composicoes[ref];return {ref,version:0,discount_kind:'reais',discount_value:0,items:[],updated_at:null,updated_by:null,locked:null,charge:banco.cobrancas.find(x=>'visit:'+x.visit_id===ref)??null,categories:categorias,...c}};
function gravar(a){
 const atual=estado(a.p_ref);if(atual.version!==a.p_version)return {erro:'Esta composição foi alterada por outra pessoa. Recarregue antes de salvar.'};
 const d=a.p_data,r=calcular(d.items,d.discount_kind,d.discount_value);
 banco.gravacoes.push(a);
 banco.composicoes[a.p_ref]={version:a.p_version+1,discount_kind:d.discount_kind,discount_value:d.discount_value,subtotal_cents:r.subtotal,discount_cents:r.desconto,total_cents:r.total,
  items:d.items.map((i,n)=>({...i,id:i.id??'i'+banco.gravacoes.length+'-'+n,quantity:Number(i.quantity),category_name:categorias.find(c=>c.id===i.category_id).name,total_cents:totalLinha(i.quantity,i.unit_cents)}))};
 return {valor:estado(a.p_ref)};
}
// Como o servidor: só descrição, quantidade, unidade, unitário e total.
const documento=({p_refs,p_mode})=>p_refs.map(ref=>{const c=banco.composicoes[ref];return {ref,subtotal_cents:c?.subtotal_cents??null,discount_cents:c?.discount_cents??0,total_cents:c?.total_cents??null,items:p_mode==='total'||!c?[]:c.items.map(({description,quantity,unit,unit_cents,total_cents})=>({description,quantity,unit,unit_cents,total_cents}))}});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||undefined});
async function entrar(viewport){
 const context=await browser.newContext({viewport,serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo',acceptDownloads:true}),page=await context.newPage(),erros=[];page.setDefaultTimeout(10000);page.on('pageerror',e=>erros.push(e.message));
 await page.clock.setFixedTime(new Date(HOJE));
 const user={id:'0000000a-0000-4000-8000-000000000003',aud:'authenticated',role:'authenticated',email:'x@fixture.invalid',app_metadata:{},user_metadata:{},created_at:HOJE},s=Math.floor(Date.parse(HOJE)/1000);
 const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),auth={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:user.id,exp:s+3600})+'.x',refresh_token:'x',expires_in:3600,expires_at:s+3600,token_type:'bearer',user};
 await page.route(host+'/**',async route=>{
  const req=route.request(),url=new URL(req.url()),fim=url.pathname.split('/').at(-1);let v=[],status=200;
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cab});
  if(fim==='token')v=auth;else if(url.pathname.endsWith('/auth/v1/user'))v=user;
  else if(fim==='profiles'&&url.searchParams.get('id'))v=[{id:user.id,name:'Gestor teste',role:'admin',active:true}];
  else if(fim==='fin_tenho_acesso')v=true;else if(fim==='vendas_tenho_acesso')v=false;
  else if(fim==='pcm_composition')v=estado(req.postDataJSON().p_ref);
  else if(fim==='pcm_save_composition'){const r=gravar(req.postDataJSON());if(r.erro){status=400;v={code:'P0001',message:r.erro}}else v=r.valor}
  else if(fim==='pcm_composition_document')v=documento(req.postDataJSON());
  else if(fim==='pcm_price'){const a=req.postDataJSON();banco.cobrancas.push({visit_id:a.v,cents:a.amount,description:a.detail,batch:null,title_id:null});v=null}
  else if(fim==='pcm_os_data')v={...ordem,visit:{...ordem.visit,...tabelas.visits.find(x=>x.id===req.postDataJSON().p_visit)}};
  else if(fim==='pcm_document_sends')v=[];
  else if(fim==='pcm_management_snapshot'){status=500;v={message:'fora deste teste'}}
  else if(url.pathname.includes('/rpc/')||url.pathname.includes('/functions/'))v={};
  else if(tabelas[fim]){if(fim==='plan_day_items'&&url.searchParams.get('appointment_equipment'))banco.consultas.push([url.searchParams.get('appointment_equipment'),url.searchParams.get('day')]);v=tabelas[fim].slice(Number(url.searchParams.get('offset')??0));const id=url.searchParams.get('id');if(id?.startsWith('eq.'))v=v.filter(x=>'eq.'+x.id===id)}
  if(Array.isArray(v)&&req.headers().accept?.includes('vnd.pgrst.object'))v=v[0]??null;
  await route.fulfill({status,headers:cab,body:JSON.stringify(v)});
 });
 await page.goto(process.env.PCM_URL??'http://127.0.0.1:4173/');
 await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await abrirModulo(page,'Manutenção');await abrirMenu(page);await abrirGrupo(page,'Agenda');await page.getByRole('button',{name:'Ver agenda',exact:true}).click();
 return {page,context,erros};
}
const semRolagem=async(page,nome)=>{const medidas=await page.evaluate(()=>[[document.documentElement.scrollWidth,innerWidth],...[...document.querySelectorAll('.servico-corpo,.pcm-os-layer')].map(e=>[e.scrollWidth,e.clientWidth])]);for(const [w,v] of medidas)assert.ok(w<=v+1,nome+' passou da largura: '+w+'/'+v);await page.screenshot({path:pasta+nome+'.png'})};
const botao=(raiz,name)=>raiz.getByRole('button',{name,exact:true});
async function abrirServico(page){
 const cal=page.locator('.calendario');await cal.locator('.cal-dia .cal-item').first().click();
 const janela=page.getByRole('dialog',{name:/^Serviço: /});await janela.getByRole('heading',{name:'Composição do valor do serviço'}).waitFor();return janela;
}
async function item(janela,{categoria,descricao,quantidade,unidade,valor,custo,obs}){
 await botao(janela,'+ Adicionar item').click();const li=janela.locator('[data-item]').last();
 await li.getByLabel('Categoria').selectOption({label:categoria});await li.getByLabel('Descrição').fill(descricao);await li.getByLabel('Quantidade').fill(quantidade);
 await li.getByLabel('Unidade').selectOption(unidade);await li.getByLabel('Valor unitário de cobrança (R$)').fill(valor);
 if(custo)await li.getByLabel('Custo interno unitário (R$, opcional)').fill(custo);if(obs)await li.getByLabel('Observação (opcional)').fill(obs);
 await li.getByRole('button',{name:/^Concluir item/}).click();
}
const resumo=async(janela,termo)=>(await janela.locator('.comp-resumo div').filter({has:janela.page().getByText(termo,{exact:true})}).first().locator('dd').innerText()).replace(/\u00a0/g,' ');

for(const [nome,viewport] of [['computador',{width:1440,height:900}],['celular',{width:360,height:780}]]){
 banco.composicoes={};banco.gravacoes=[];banco.cobrancas=[];
 const {page,context,erros}=await entrar(viewport);
 let janela=await abrirServico(page);
 await janela.getByText('Valor do serviço: não informado').waitFor();
 await item(janela,{categoria:'Peças',descricao:'Contator fictício',quantidade:'1',unidade:'Unidade',valor:'85,00',custo:'50,00',obs:'fornecedor interno'});
 assert.equal(await resumo(janela,'Resultado bruto'),'R$ 35,00');assert.equal(await resumo(janela,'Margem'),'41,2%');
 await item(janela,{categoria:'Mão de obra',descricao:'Hora técnica fictícia',quantidade:'2,5',unidade:'Hora',valor:'100'});
 await item(janela,{categoria:'Deslocamento',descricao:'Ida e volta',quantidade:'30',unidade:'Quilômetro',valor:'1,50'});
 await janela.getByLabel('Desconto em').selectOption('percent');await janela.getByLabel('Desconto',{exact:true}).fill('10');
 assert.equal(await resumo(janela,'Subtotal'),'R$ 380,00');assert.equal(await resumo(janela,'Desconto'),'R$ 38,00');assert.equal(await resumo(janela,'Total'),'R$ 342,00');
 // Sem salvar, fechar pergunta e não envia para cobrança.
 assert.equal(await botao(janela,'Enviar para cobrança').count(),0);
 page.once('dialog',d=>d.dismiss());await botao(janela,'Fechar').click();await janela.waitFor();
 await semRolagem(page,'composicao-edicao-'+nome);
 await botao(janela,'Salvar composição').click();await janela.getByText('Composição salva.').waitFor();
 assert.equal(banco.gravacoes.length,1);assert.equal(banco.cobrancas.length,0,'salvar não cria cobrança');
 assert.equal(await janela.getByRole('dialog').count(),0);assert.match(page.url(),/127\.0\.0\.1/);
 await botao(janela,'Fechar').click();await janela.waitFor({state:'detached'});
 // Recarregar e conferir que ficou gravado.
 await page.reload();janela=await abrirServico(page);await janela.locator('[data-item]').nth(2).waitFor();
 assert.equal(await janela.locator('[data-item]').count(),3);assert.equal(await resumo(janela,'Total'),'R$ 342,00');
 // Editar e excluir um item, trocar o desconto para reais.
 await botao(janela,'Editar item: Hora técnica fictícia').click();await janela.getByLabel('Quantidade').fill('3');
 await botao(janela,'Excluir item: Ida e volta').click();
 await janela.getByLabel('Desconto em').selectOption('reais');await janela.getByLabel('Desconto',{exact:true}).fill('5,00');
 assert.equal(await resumo(janela,'Total'),'R$ 380,00');
 await botao(janela,'Salvar composição').click();await janela.getByText('Composição salva.').waitFor();
 assert.equal(banco.gravacoes[1].p_version,1);assert.equal(banco.gravacoes[1].p_data.items.length,2);
 // Enviar para cobrança usa o total da composição, sem digitar outro valor.
 assert.equal(await janela.getByLabel('Preço em reais').inputValue(),'380,00');assert.equal(await janela.getByLabel('Preço em reais').getAttribute('readonly'),'');
 await janela.locator('.composicao').scrollIntoViewIfNeeded();await semRolagem(page,'composicao-salva-'+nome);
 // Categoria nova pelo gestor.
 await botao(janela,'Categorias').click();await janela.getByRole('group',{name:'Categorias de cobrança'}).waitFor();await semRolagem(page,'composicao-categorias-'+nome);await botao(janela,'Categorias').click();
 // OS: sem valores (padrão), só o total e discriminado.
 await botao(janela,'Emitir OS').click();const os=page.locator('.pcm-os-layer');await os.getByRole('heading',{level:1}).waitFor();
 const opcao=os.getByLabel('Valores');await opcao.waitFor();assert.equal(await opcao.inputValue(),'sem');
 const folha=os.locator('.os-proposal'),textoFolha=async()=>(await folha.innerText()).replace(/\u00a0/g,' ');
 assert.equal(await os.locator('.os-valores').count(),0);assert.ok(!(await textoFolha()).includes('R$'));
 await opcao.selectOption('total');await os.locator('.os-valores').waitFor();let t=await textoFolha();
 assert.match(t,/Valor total do serviço\s+R\$ 380,00/);assert.ok(!t.includes('Contator fictício'));
 await opcao.selectOption('discriminado');await os.locator('.os-valores').getByText('Contator fictício').waitFor();t=await textoFolha();
 assert.match(t,/1 Unidade × R\$ 85,00/);assert.match(t,/Desconto\s+- R\$ 5,00/);assert.match(t,/R\$ 380,00/);
 for(const proibido of [/custo/i,/margem/i,/resultado bruto/i,/R\$ 50,00/,/fornecedor interno/])assert.doesNotMatch(t,proibido);
 await semRolagem(page,'composicao-os-'+nome);
 const [arquivo]=await Promise.all([page.waitForEvent('download'),botao(os,'Salvar PDF').click()]);
 assert.equal(fs.readFileSync(await arquivo.path()).subarray(0,5).toString(),'%PDF-');await arquivo.saveAs(pasta+'composicao-os-'+nome+'.pdf');
 await botao(os,'Fechar OS').click();await botao(janela,'Fechar').click();await janela.waitFor({state:'detached'});
 // Agendamento: a mesma composição, sem sair da Agenda; a visita do mesmo equipamento pode copiar.
 await page.locator('.calendario').getByRole('button',{name:/^Seg, 28\/12\/2026/}).click();janela=await abrirServico(page);
 await item(janela,{categoria:'Serviço principal',descricao:'Previsto no agendamento',quantidade:'1',unidade:'Serviço',valor:'200'});
 await botao(janela,'Salvar composição').click();await janela.getByText('Composição salva.').waitFor();assert.ok(banco.composicoes['plan:e-7']);
 await semRolagem(page,'composicao-agendamento-'+nome);
 // Serviços executados: a composição aparece nos detalhes, e a OS única soma os dois atendimentos.
 await botao(janela,'Fechar').click();await janela.waitFor({state:'detached'});
 await abrirMenu(page);await abrirGrupo(page,'Agenda');await page.getByRole('navigation',{name:/^Menu /}).getByRole('button',{name:'Serviços executados',exact:true}).click();
 const linhas=page.locator('.history article.history-entry');await linhas.nth(1).waitFor();
 const feita=linhas.filter({hasText:'23/12/2026'});await botao(feita,'Ver detalhes').click();await feita.getByText('Contator fictício').waitFor();
 await semRolagem(page,'composicao-executados-'+nome);
 await botao(feita,'Editar').click();await feita.getByRole('heading',{name:'Editar atendimento'}).waitFor();assert.equal(await feita.locator('[data-composicao]').count(),1,'uma só composição na edição');
 // Sem composição, o atendimento pode copiar a do agendamento do mesmo equipamento e dia (só grava se salvar).
 await botao(feita,'Cancelar').click();const semValor=linhas.filter({hasText:'24/12/2026'});await botao(semValor,'Ver detalhes').click();
 await botao(semValor,'Copiar composição do agendamento').click();await semValor.getByText('Previsto no agendamento').waitFor();
 assert.ok(banco.consultas.some(([e,d])=>e==='eq.e'&&d==='eq.2026-12-24'));await botao(semValor,'Descartar alterações').click();
 const marcar=page.getByLabel('Selecionar para OS única');await marcar.nth(0).check();await marcar.nth(1).check();await botao(page,'Gerar OS única').click();
 await os.getByRole('heading',{level:1}).waitFor();assert.equal(await os.locator('.os-valores').count(),0);
 await os.getByLabel('Valores').selectOption('discriminado');await os.locator('.os-valores').getByText('Contator fictício').waitFor();t=await textoFolha();
 assert.match(t,/Total geral \(somente serviços com valor informado\)\s+R\$ 380,00/);assert.match(t,/não informado/);assert.doesNotMatch(t,/custo|margem/i);
 await os.getByLabel('Valores').selectOption('total');await os.locator('.os-valores').getByText('Total geral',{exact:false}).waitFor();assert.ok(!(await os.locator('.os-valores').innerText()).includes('Contator'));
 await semRolagem(page,'composicao-os-unica-'+nome);
 assert.deepEqual(erros,[]);await context.close();
}
await browser.close();console.log('Composição do valor: ok');
