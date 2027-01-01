// Falhas do servidor, respostas atrasadas, corrida das pendências e técnico sem rede. Dados de mentira.
import {chromium} from 'playwright';
import {abrirMenu,abrirModulo,abrirGrupo} from './_menu.mjs';
import assert from 'node:assert/strict';
const host='https://pcm-browser-test.invalid',url=process.env.PCM_URL??'http://127.0.0.1:4173/';
const admin='0000000a-0000-4000-8000-000000000003',tech='0000000a-0000-4000-8000-000000000001';
const headers={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const client={id:'00000000-0000-4000-8000-000000000001',name:'Condomínio Fictício',auvo_id:'PCM-TEST-1',active:true};
const equipment={id:'00000000-0000-4000-8000-000000000011',name:'Elevador 01',asset_code:'PAT-1',client_id:client.id,installation_status:'installed',active:true,clients:{name:client.name,active:true},equipment_types:{name:'Cremalheira',mobile:true}};
const movimento={id:'m1',id_inter:'i1',data:'2026-12-18',descricao:'PAGAMENTO DE TITULO - FORNECEDOR FICTICIO',valor_centavos:-45000,categoria_id:'c1',origem_categoria:'manual',observacao:'',auvo_codigo:null};
const categoria={id:'c1',nome:'Materiais',orientacao:'',auvo_id:'7',lancavel:true,ativa:true};
const financeiro={fin_movimentacoes:[movimento],fin_categorias:[categoria],fin_ajustes:[{unico:true,envio_liberado:false}],fin_painel:[{unico:true,saldo_centavos:100000,saldo_em:new Date().toISOString(),historico_inicio:'2025-12-01',erro:null}]};
const vendas={vendas_ajustes:[{raio_km:200,servicos_ocultos:[]}]};
// Os filtros ficam recolhidos atrás de um botão: abre antes de usar.
const abrirFiltros=async alvo=>{const b=alvo.getByRole('button',{name:/^Filtros/});await b.waitFor();if(await b.getAttribute('aria-expanded')==='false')await b.click()};
const browser=await chromium.launch();

/** `regra(req, nome)` devolve {status,body,atraso,cortar} para mudar uma resposta; sem isso, vale a resposta normal. */
async function abrir(role,{viewport={width:1366,height:768},relogio=false}={}){
 const context=await browser.newContext({viewport,serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo'}),page=await context.newPage();
 const estado={regra:null,chamadas:[],erros:[]};page.on('pageerror',e=>estado.erros.push(e.message));
 if(relogio)await page.clock.install();
 const id=role==='admin'?admin:tech,user={id,aud:'authenticated',role:'authenticated',email:role+'@fixture.invalid',app_metadata:{},user_metadata:{},created_at:'2026-12-01T00:00:00Z'};
 const now=Math.floor(Date.now()/1000),part=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
 const token=part({alg:'HS256'})+'.'+part({sub:id,role:'authenticated',exp:now+86400,iat:now})+'.fixture';
 await page.route(host+'/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname,nome=p.split('/').at(-1);
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(req.method()!=='GET'&&!p.includes('/auth/'))estado.chamadas.push(nome);
  const troca=p.includes('/auth/')?null:await estado.regra?.(req,nome);
  if(troca?.atraso)await new Promise(r=>setTimeout(r,troca.atraso));
  if(troca?.cortar)return route.abort('internetdisconnected').catch(()=>{});
  if(troca?.status||troca?.body!==undefined)return route.fulfill({status:troca.status??200,headers,body:JSON.stringify(troca.body??{message:'Falha simulada'})}).catch(()=>{});
  let v=financeiro[nome]??vendas[nome]??[];
  if(p.endsWith('/auth/v1/token'))v={access_token:token,refresh_token:'r',expires_in:86400,expires_at:now+86400,token_type:'bearer',user};
  else if(p.endsWith('/auth/v1/user'))v=user;
  else if(nome==='profiles')v=[{id,name:'Pessoa fictícia',role,active:true}];
  else if(nome.endsWith('_tenho_acesso'))v=role==='admin';
  else if(p.includes('/rpc/'))v=null;
  else if(p.includes('/functions/v1/'))v={ok:true,feitos:0,skipped:true};
  else if(nome==='clients')v=[client];
  else if(nome==='equipment')v=[equipment];
  if(Array.isArray(v)&&req.headers().accept?.includes('vnd.pgrst.object'))v=v[0]??null;
  await route.fulfill({status:200,headers,body:JSON.stringify(v)}).catch(()=>{});
 });
 await page.goto(url);
 await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
 if(role==='admin')await abrirModulo(page,'Manutenção');await (role==='admin'?page.getByRole('heading',{level:1,name:'Iniciar'}):page.getByText('Área operacional',{exact:true})).waitFor();
 return {page,context,estado};
}
const modulo=abrirModulo;
const conciliacao=async(page,tela)=>{const aside=page.getByRole('navigation',{name:'Menu do Financeiro'}),d=aside.getByRole('button',{name:/^A pagar/});if(await d.getAttribute('aria-expanded')==='false')await d.click();await aside.getByRole('button',{name:new RegExp('^'+tela)}).click()};
const tentar=page=>page.getByRole('button',{name:'Tentar de novo',exact:true}).first();
const semCarregando=async(page,onde)=>assert.equal(await page.getByText(/^(Carregando|Aguardando)/).count(),0,onde+' ficou carregando');
const falha=(tipo,filtro=()=>true)=>(req,nome)=>filtro(nome,req)?tipo:null;
const erroDoServidor={status:500,body:{code:'XX000',message:'internal error'}};

try{
 // Financeiro: 500, permissão e sem rede continuam à vista ao trocar de tela, com nova tentativa que só lê.
 for(const [caso,regra,texto] of [
  ['500',erroDoServidor,/O servidor falhou \(erro 500\)/],
  ['permissão',{status:403,body:{code:'42501',message:'permission denied for table fin_movimentacoes'}},/não tem permissão/],
  ['sem rede',{cortar:true},/verifique a conexão/],
 ]){
  const {page,context,estado}=await abrir('admin');
  estado.regra=falha(regra,n=>n.startsWith('fin_')&&n!=='fin_tenho_acesso');
  await modulo(page,'Financeiro');
  await page.getByRole('alert').filter({hasText:texto}).waitFor();await semCarregando(page,'Painel '+caso);
  for(const tela of ['Extrato conciliação','Categorias e regras','Ajustes']){
   await conciliacao(page,tela);await page.getByRole('alert').filter({hasText:texto}).waitFor();await semCarregando(page,tela+' '+caso);
   assert.equal(await page.getByText(/Tudo resolvido|Nenhuma movimentação|Nenhum lançamento/).count(),0,tela+' '+caso+' mostrou falha como vazio');
  }
  await page.getByRole('navigation',{name:'Menu do Financeiro'}).getByRole('button',{name:/^Cobranças/}).click();await page.locator('aside').getByRole('button',{name:'Boletos'}).click();await page.getByRole('alert').filter({hasText:texto}).waitFor();await semCarregando(page,'Boletos '+caso);
  await conciliacao(page,'Extrato');const antes=estado.chamadas.length;estado.regra=null;await tentar(page).click();
  await page.getByText('FORNECEDOR FICTICIO',{exact:false}).first().waitFor();assert.equal(await page.getByRole('alert').count(),0,caso+' aviso velho na tela');
  assert.ok(await page.locator('.mv-topbar').getByText('Auvo: somente leitura').isVisible(),'envio bloqueado aparece na barra');
  assert.equal(estado.chamadas.length,antes,caso+' tentar de novo gravou algo');
  assert.deepEqual(estado.erros,[]);await context.close();console.log('ok financeiro '+caso);
 }
 // Sem resposta: o prazo encerra a espera.
 {
  const {page,context,estado}=await abrir('admin',{relogio:true});
  estado.regra=falha({atraso:60_000},n=>n.startsWith('fin_')&&n!=='fin_tenho_acesso');
  await modulo(page,'Financeiro');await page.waitForTimeout(300);await page.clock.fastForward(26_000);
  await page.getByRole('alert').filter({hasText:'o tempo de espera acabou'}).waitFor();await semCarregando(page,'prazo');
  await context.close();console.log('ok prazo');
 }
 // Gravação que falha mantém o digitado e não anuncia sucesso; gravação sem releitura não pede repetição.
 {
  const {page,context,estado}=await abrir('admin',{viewport:{width:390,height:844}});
  await modulo(page,'Financeiro');await page.getByRole('button',{name:'Abrir menu'}).click();await conciliacao(page,'Categorias');
  await page.getByRole('button',{name:'Nova categoria'}).click();await page.getByLabel('Nome',{exact:true}).fill('Categoria digitada');
  estado.regra=falha(erroDoServidor,n=>n==='fin_salvar_categoria');
  await page.getByRole('button',{name:'Salvar',exact:true}).click();
  const erro=page.getByRole('alert').filter({hasText:'erro 500'});await erro.waitFor();await page.waitForTimeout(200);
  const caixa=await erro.boundingBox();assert.ok(caixa.y>=0&&caixa.y<844,'erro fora da tela '+caixa.y);
  assert.equal(await page.getByLabel('Nome',{exact:true}).inputValue(),'Categoria digitada');assert.equal(await page.getByText('Categoria salva.').count(),0);
  let gravou=false;estado.regra=(req,n)=>n==='fin_salvar_categoria'?(gravou=true,null):gravou&&n==='fin_movimentacoes'?erroDoServidor:null;
  await page.getByRole('button',{name:'Salvar',exact:true}).click();
  await page.getByRole('status').filter({hasText:'não repita a operação'}).waitFor();
  assert.equal(estado.chamadas.filter(n=>n==='fin_salvar_categoria').length,2);
  await context.close();console.log('ok gravação');
 }
 // Resposta atrasada de um período antigo não cobre a do período atual.
 {
  const {page,context,estado}=await abrir('admin');
  await modulo(page,'Financeiro');await conciliacao(page,'Extrato');await page.getByText('FORNECEDOR FICTICIO',{exact:false}).first().waitFor();
  estado.regra=(req,n)=>{if(n!=='fin_movimentacoes')return null;const u=decodeURIComponent(req.url());return u.includes('gte.2026-01-01')?{atraso:1500,body:[{...movimento,descricao:'PERIODO ANTIGO'}]}:u.includes('gte.2026-02-02')?{body:[{...movimento,descricao:'PERIODO NOVO'}]}:null};
  await page.getByRole('banner').getByRole('button',{name:/^Período/}).click();await page.getByLabel('De',{exact:true}).fill('2026-01-01');await page.getByLabel('De',{exact:true}).fill('2026-02-02');
  await page.getByText('PERIODO NOVO').first().waitFor();await page.waitForTimeout(2000);
  assert.equal(await page.getByText('PERIODO ANTIGO').count(),0);
  await context.close();console.log('ok resposta atrasada');
 }
 // Vendas: Negócios e Ajustes não ficam presos, e a ficha mantém o digitado.
 {
  const {page,context,estado}=await abrir('admin');
  estado.regra=falha(erroDoServidor,n=>n.startsWith('vendas_')&&n!=='vendas_tenho_acesso');
  await modulo(page,'Vendas');await page.getByRole('alert').filter({hasText:'erro 500'}).first().waitFor();
  for(const tela of ['Licitações','Ajustes do radar','Início']){
   await page.locator('aside').getByRole('button',{name:tela}).click();await page.getByRole('alert').filter({hasText:'dados de Vendas'}).waitFor();await semCarregando(page,'Vendas '+tela);
  }
  estado.regra=null;await tentar(page).click();await page.getByRole('button',{name:/^Negócios em aberto/}).click();
  await page.getByRole('button',{name:'Novo negócio'}).click();await page.getByLabel('Cliente',{exact:true}).fill('Cliente digitado');await page.getByLabel('Serviço',{exact:true}).fill('Laudo');
  estado.regra=falha(erroDoServidor,(n,req)=>n==='vendas_negocios'&&req.method()==='POST');
  await page.getByRole('button',{name:'Salvar',exact:true}).click();await page.getByRole('alert').filter({hasText:'erro 500'}).waitFor();
  assert.equal(await page.getByLabel('Cliente',{exact:true}).inputValue(),'Cliente digitado');assert.equal(await page.getByText('Negócio salvo.').count(),0);
  assert.equal(estado.chamadas.filter(n=>n==='vendas_negocios').length,1);
  await context.close();console.log('ok vendas');
 }
 // Manutenção com o servidor fora: nenhuma tela fica carregando para sempre.
 {
  const {page,context,estado}=await abrir('admin');
  estado.regra=falha(erroDoServidor,n=>n!=='profiles'&&!n.endsWith('_tenho_acesso'));
  const telas=['Serviços executados','Programação preventiva','Laudos Hotéis','Pendências','Indicadores','Veículos','Clientes','Equipamentos','Equipe técnica','Prontuário','Categorias','Serviços','Contratos','Central de alertas','Classificação de falhas','Avisos aos técnicos','Planos de manutenção','Preventivas','Corretivas','Pendências documentais','Segurança e backup','Integração','Auditoria','Iniciar'];
  const presas=[];
  for(const tela of telas){
   await page.getByPlaceholder('Buscar no menu').fill(tela);await page.getByRole('navigation',{name:'Menu principal'}).getByRole('button',{name:tela,exact:true}).click();
   await page.waitForTimeout(500);
   const texto=(await page.locator('main').innerText()).match(/(Carregando|Consultando|Aguardando)[^\n]*/);
   if(texto)presas.push(tela+': '+texto[0]);
  }
  assert.deepEqual(presas,[]);assert.deepEqual(estado.erros,[]);await context.close();console.log('ok manutenção 500');
 }
 // Falha ao conferir o acesso não some com os módulos sem explicação.
 {
  const s=await abrir('admin');
  s.estado.regra=falha(erroDoServidor,n=>n.endsWith('_tenho_acesso'));await s.page.reload();
  await s.page.getByRole('alert').filter({hasText:'conferir o acesso'}).waitFor();s.estado.regra=null;await tentar(s.page).click();
  await s.page.getByRole('group',{name:'Módulos'}).getByRole('button',{name:'Financeiro'}).waitFor();await s.context.close();console.log('ok acesso');
 }

 const corretiva=async page=>{
  await page.getByRole('button',{name:'Corretiva',exact:true}).click();
  await page.getByPlaceholder('Digite o nome do cliente').fill('Condom');await page.getByRole('button',{name:client.name,exact:true}).click();
  await page.locator('select[aria-label="Equipamento"] option[value="'+equipment.id+'"]').waitFor({state:'attached'});
  await page.getByLabel('Equipamento',{exact:true}).selectOption(equipment.id);
 };
 const preencher=async page=>{
  await page.getByLabel('Data de início',{exact:true}).fill('01122026');await page.getByLabel('Data de término',{exact:true}).fill('01122026');
  await page.getByLabel('Hora de início',{exact:true}).fill('0800');await page.getByLabel('Hora de término',{exact:true}).fill('0900');
  await page.getByLabel('Falha e diagnóstico').fill('Falha fictícia');await page.getByLabel('Subsistema da falha').selectOption('Não identificado');
  await page.getByLabel('Serviços executados').fill('Serviço fictício');await page.getByRole('button',{name:'Finalizado — funcionando',exact:true}).click();
 };
 // Consulta de pendências lenta: o primeiro toque válido abre o diálogo, uma única vez.
 for(const atraso of [0,250,900])for(const cpu of [1,4,6]){
  const {page,context,estado}=await abrir('technician',{viewport:{width:390,height:844}});
  const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu});
  estado.regra=falha({atraso,body:[]},n=>n==='technical_pending');
  await corretiva(page);await preencher(page);
  await page.getByRole('button',{name:'Finalizar corretiva',exact:true}).click();
  await page.getByRole('button',{name:'Sim, assinei',exact:true}).waitFor();
  assert.equal(await page.locator('dialog.book-dialog').count(),1,atraso+'/'+cpu+' diálogo');
  assert.equal(await page.getByText('Aguardando consulta de pendências').count(),0,atraso+'/'+cpu+' aviso velho');
  await context.close();console.log('ok pendências '+atraso+' ms CPU '+cpu+'x');
 }
 // Consulta de pendências que falha: não finaliza, explica e permite tentar de novo.
 {
  const {page,context,estado}=await abrir('technician',{viewport:{width:390,height:844}});
  estado.regra=falha(erroDoServidor,n=>n==='technical_pending');
  await corretiva(page);await preencher(page);
  await page.getByRole('alert').filter({hasText:'consultar as pendências'}).waitFor();
  await page.getByRole('button',{name:'Finalizar corretiva',exact:true}).click();await page.waitForTimeout(400);
  assert.equal(await page.locator('dialog.book-dialog').count(),0);
  estado.regra=null;await tentar(page).click();await page.getByText('Nenhuma pendência anterior em aberto.').waitFor();
  assert.equal(await page.getByLabel('Serviços executados').inputValue(),'Serviço fictício');
  assert.equal(await page.getByText('Não foi possível consultar pendências').count(),0);
  await context.close();console.log('ok pendências com falha');
 }
 // Sem rede: finaliza, explica a lista de equipamentos, recupera e envia uma única vez.
 {
  const {page,context,estado}=await abrir('technician',{viewport:{width:390,height:844}});
  await corretiva(page);await preencher(page);
  await page.locator('input[aria-label="Fotografias"]').evaluate(e=>e.closest('details').open=true);
  await page.getByLabel('Fotografias').setInputFiles({name:'foto.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpXNAAAAABJRU5ErkJggg==','base64')});
  await page.getByRole('button',{name:'Remover',exact:true}).waitFor();
  await context.setOffline(true);
  await page.getByRole('button',{name:'Finalizar corretiva',exact:true}).click();await page.getByRole('button',{name:'Sim, assinei',exact:true}).click();
  await page.getByRole('heading',{name:'Lançar outro serviço neste cliente'}).waitFor();
  await page.getByText('1 na fila local',{exact:false}).waitFor();
  await page.getByRole('option',{name:/Elevador 01/}).waitFor({state:'attached'});
  assert.equal(await page.getByText('Offline',{exact:true}).count(),0);
  assert.equal(estado.chamadas.filter(n=>n==='pcm_finish_documented').length,0);
  await context.setOffline(false);
  await page.getByText('Atendimento finalizado e sincronizado.',{exact:true}).or(page.getByText('Registro local não encontrado',{exact:false})).waitFor({timeout:20000});
  await page.getByText('Nenhum envio pendente',{exact:false}).waitFor();await page.waitForTimeout(1500);
  assert.equal(estado.chamadas.filter(n=>n==='pcm_finish_documented').length,1,'envio duplicado');
  await context.close();console.log('ok sem rede');
 }
 // Sem cópia no aparelho, a mensagem é clara e a lista volta com a internet.
 {
  const {page,context,estado}=await abrir('technician',{viewport:{width:390,height:844}});
  await corretiva(page);await preencher(page);
  await page.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('move-pcm-local',1);r.onsuccess=()=>{const t=r.result.transaction('cache','readwrite'),c=t.objectStore('cache').openCursor();c.onsuccess=()=>{const x=c.result;if(!x)return;if(String(x.key).includes('/equipment-next:'))x.delete();x.continue()};t.oncomplete=()=>{r.result.close();ok()}}}));
  await context.setOffline(true);
  await page.getByRole('button',{name:'Finalizar corretiva',exact:true}).click();await page.getByRole('button',{name:'Sim, assinei',exact:true}).click();
  await page.getByText('a lista de equipamentos aparece quando a internet voltar',{exact:false}).waitFor();
  await context.setOffline(false);await page.getByRole('option',{name:/Elevador 01/}).waitFor({state:'attached'});
  assert.deepEqual(estado.erros,[]);await context.close();console.log('ok sem cópia');
 }
 // Alvos de toque do técnico no celular.
 for(const width of [360,390,430]){
  const {page,context}=await abrir('technician',{viewport:{width,height:800}});
  const baixos=()=>page.evaluate(()=>[...document.querySelectorAll('.technician :is(button,summary)')].filter(e=>{const b=e.getBoundingClientRect();return b.width&&b.height&&b.height<39.5}).map(e=>e.textContent.slice(0,30)+' '+Math.round(e.getBoundingClientRect().height)));
  assert.deepEqual(await baixos(),[],width+' início');
  await corretiva(page);await page.getByLabel('Data de início',{exact:true}).waitFor();
  assert.deepEqual(await baixos(),[],width+' corretiva');
  await context.close();console.log('ok toque '+width);
 }
 // Teclado: a área que rola de lado recebe foco e anda com a seta.
 {
  const {page,context}=await abrir('admin',{viewport:{width:360,height:800}});
  await abrirMenu(page);
  const aside=page.getByRole('navigation',{name:'Menu principal'});await abrirGrupo(page,'Manutenção');
  await aside.getByRole('button',{name:'Planos de manutenção',exact:true}).click();
  const area=page.locator('[role=region][tabindex="0"]').first();await area.focus();
  assert.ok(await area.evaluate(e=>e===document.activeElement&&e.scrollWidth>e.clientWidth),'área sem foco ou sem rolagem');
  await page.keyboard.press('ArrowRight');await page.waitForTimeout(400);
  assert.ok(await area.evaluate(e=>e.scrollLeft>0),'seta não rolou');
  await context.close();console.log('ok teclado');
 }
}finally{await browser.close()}
console.log('PASS: resiliência');
