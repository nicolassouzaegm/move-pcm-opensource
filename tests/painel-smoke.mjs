// Percorre o Painel do Financeiro no navegador com um ano de dados inventados.
import {chromium} from 'playwright';
import {abrirModulo} from './_menu.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid',pasta='browser-results/';
const cab={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const HOJE='2026-12-23T15:00:00Z';
const nomes=['Administrativo','Alimentação','Benefícios / saúde','Combustível','Impostos e tributos','Materiais e peças','Veículos','Folha de Pagamento','Retirada Sócios','Serviços Terceirizados','Cartão de Credito','Investimentos/Fundos'];
const categorias=nomes.map((nome,i)=>({id:'c'+i,nome,orientacao:'',auvo_id:null,lancavel:true,ativa:true}));
const regra=(padrao,nome)=>({id:padrao,modo:'contem',padrao,valor_centavos:null,categoria_id:'c'+nomes.indexOf(nome)});
const regras=[['imobiliaria modelo','Administrativo'],['energia exemplo','Administrativo'],['restaurante','Alimentação'],['plano saude','Benefícios / saúde'],['posto','Combustível'],['simples nacional','Impostos e tributos'],['pecas','Materiais e peças'],['locadora','Veículos'],['tecnico','Folha de Pagamento'],['socio exemplo','Retirada Sócios'],['parceiro','Serviços Terceirizados'],['fatura banco','Cartão de Credito']].map(x=>regra(...x));
// Variação fixa por mês, para o teste dar sempre o mesmo resultado.
const linhas=[];for(let i=0;i<13;i++){
 const mes=new Date(Date.UTC(2025,11+i,1)).toISOString().slice(0,7),f=[.8,.85,.9,.82,.95,1,.93,1.05,1.1,1,1.15,1.08,1.12][i];
 const add=(dia,descricao,reais)=>{const data=mes+'-'+String(dia).padStart(2,'0');if(data<='2026-12-23')linhas.push({data,descricao,valor_centavos:Math.round(reais*100)})};
 [['CONDOMINIO MODELO',22000,4],['CONSTRUTORA EXEMPLO LTDA',14000,10],['HOTEL SIMULADO',8200,12],['RESIDENCIAL FICTICIO',6100,15],['EDIFICIO TESTE',4300,18],['LOJA AMOSTRA',1900,22]].forEach(([n,v,d])=>add(d,'PIX RECEBIDO - Cp :13370835-'+n,v*f));
 add(11,'RECEBIMENTO TITULO - 112/9096'+i,9000*f);add(20,'RECEBIMENTO TITULO - 112/9097'+i,5200*f);
 add(5,'PAGAMENTO DE TITULO - IMOBILIARIA MODELO',-7300);add(8,'PAGAMENTO DE TITULO - ENERGIA EXEMPLO',-900-i*35);add(6,'PAGAMENTO DE TITULO - PLANO SAUDE FICTICIO',-2900);add(28,'PAGAMENTO DE TITULO - LOCADORA SIMULADA',-4600);
 add(4,'PIX ENVIADO - Cp :18236120-Tecnico Um',-6200);add(4,'PIX ENVIADO - Cp :18236120-Tecnico Dois',-5400);add(20,'PAGAMENTO SIMPLES NACIONAL - SIMPLES NACIONAL',-7100*f);add(7,'PIX ENVIADO - Cp :18236120-FATURA BANCO',-5100*f);
 for(let d=2;d<24;d+=2){add(d,'COMPRA CARTAO - No estabelecimento Restaurante Centro',-28-d);add(d+1,'COMPRA CARTAO - No estabelecimento Posto Avenida',-190*f)}
 add(9,'PIX ENVIADO - Cp :00360305-Casa das Pecas',-(i===12?6900:3600)*f);add(13,'PIX ENVIADO - Cp :00360305-Parceiro Guindaste',-3200*f);add(14,'PIX ENVIADO - Cp :00360305-Fulano de Tal',-640);
 add(3,'PIX ENVIADO INTERNO - 00019 30491231 SOCIO EXEMPLO',-15000);
 add(17,'PIX DEVOLUCAO RECEBIDA - 00019 30491231 FORNECEDOR DE NOME MUITO COMPRIDO COMERCIO DE PECAS E SERVICOS LTDA',310);add(19,'PIX RECEBIDO - Cp :13370835-ASSOCIACAO DOS MORADORES E PROPRIETARIOS DO CONDOMINIO RESIDENCIAL DE NOME MUITO COMPRIDO',700);if(i===12)add(16,'PIX RECEBIDO INTERNO - 00019 30491231 SOCIO EXEMPLO',3000);
}
const historico=linhas.filter(l=>l.data<'2026-12-01').map((l,i)=>({id:i,...l}));
const movimentacoes=linhas.filter(l=>l.data>='2026-12-01').map((l,i)=>({id:'m'+i,id_inter:null,categoria_id:null,origem_categoria:null,observacao:'',auvo_codigo:null,...l}));
// Os filtros ficam recolhidos atrás de um botão: abre antes de usar.
const abrirFiltros=async alvo=>{const b=alvo.getByRole('button',{name:/^Filtros/});await b.waitFor();if(await b.getAttribute('aria-expanded')==='false')await b.click()};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||undefined});
async function entrar({viewport={width:1440,height:900},vazio=false,recusar=false}={}){
 const banco={historico:vazio?[]:historico,nomes:[],atualizacoes:0,estado:{unico:true,saldo_centavos:vazio?null:4215000,saldo_em:vazio?null:'2026-12-23T14:50:00Z',historico_inicio:vazio?null:'2025-12-01',erro:null}};
 const context=await browser.newContext({viewport,serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo'}),page=await context.newPage(),erros=[];page.on('pageerror',e=>erros.push(e.message));
 await page.clock.setFixedTime(new Date(HOJE));
 const user={id:'0000000a-0000-4000-8000-000000000003',aud:'authenticated',role:'authenticated',email:'x@fixture.invalid',app_metadata:{},user_metadata:{},created_at:HOJE},s=Math.floor(Date.parse(HOJE)/1000);
 const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),auth={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:user.id,exp:s+3600})+'.x',refresh_token:'x',expires_in:3600,expires_at:s+3600,token_type:'bearer',user};
 await page.route(host+'/**',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname,fim=p.split('/').at(-1);let v=[],status=200;
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cab});
  if(p.endsWith('/token'))v=auth;else if(p.endsWith('/auth/v1/user'))v=user;
  else if(fim==='profiles')v=[{id:user.id,name:'Alex',role:'admin',active:true}];
  else if(fim==='fin_tenho_acesso')v=true;else if(fim==='vendas_tenho_acesso')v=false;
  else if(fim==='fin_ajustes')v=[{envio_liberado:false}];else if(fim==='fin_categorias')v=categorias;else if(fim==='fin_regras')v=regras;
  else if(fim==='fin_movimentacoes')v=url.searchParams.get('origem_categoria')?[]:movimentacoes;
  else if(fim==='fin_historico')v=banco.historico.slice(Number(url.searchParams.get('offset')??0)).slice(0,1000);
  else if(fim==='fin_painel')v=[banco.estado];else if(fim==='fin_painel_nomes')v=banco.nomes;
  else if(fim==='fin_painel_ensinar'){const x=req.postDataJSON();banco.nomes=banco.nomes.filter(n=>n.chave!==x.p_chave||n.lado!==x.p_lado).concat({lado:x.p_lado,chave:x.p_chave,categoria_id:x.p_categoria,cliente:x.p_cliente,justificativa:x.p_justificativa??null});v=null}
  else if(fim==='financeiro'){v={ok:true};if(req.postDataJSON().acao==='painel'){banco.atualizacoes++;
   if(recusar)banco.estado={...banco.estado,erro:'O Inter recusou a consulta do extrato (HTTP 400).'};else{banco.historico=historico;banco.estado={...banco.estado,saldo_centavos:4215000,saldo_em:HOJE,historico_inicio:'2025-12-01'}}}}
  if(Array.isArray(v)&&req.headers().accept?.includes('vnd.pgrst.object'))v=v[0]??null;
  await route.fulfill({status,headers:cab,body:JSON.stringify(v)});
 });
 await page.goto(process.env.PCM_URL??'http://127.0.0.1:4173/');
 await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await abrirModulo(page,'Financeiro');
 // O Painel é a primeira tela: não precisa abrir o menu.
 await page.locator('.painel[aria-busy=false]').waitFor();
 return {page,context,erros,banco};
}
const foto=async(page,nome)=>{const w=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(w[0]<=w[1]+1,nome+' passou da largura: '+w);await page.screenshot({path:pasta+nome+'.png',fullPage:true})};
fs.mkdirSync(pasta,{recursive:true});
{
 const {page,context,erros,banco}=await entrar();const cartao=n=>page.locator('.mv-stat').filter({has:page.getByRole('heading',{name:n})});
 assert.equal(banco.atualizacoes,0,'dados de dez minutos atrás não precisam de nova consulta');
 await foto(page,'painel-computador');
 // Cada indicador abre os lançamentos que o formam, e voltar não perde a posição.
 const centavos=t=>Number(t.replace(/\u2212/g,'-').replace(/[^\d-]/g,''));
 for(const nome of ['Entrou de clientes','Custos da empresa','Sobra da operação','Dinheiro no banco','Mínimo para não ter prejuízo','Retirada dos sócios','Peso da equipe','Peso dos impostos','Maior cliente','Gastos pequenos']){
  const botao=cartao(nome).locator('.mv-stat-abrir');await botao.scrollIntoViewIfNeeded();const y=await page.evaluate(()=>scrollY),indicador=await botao.innerText();
  await botao.click();const d=page.getByRole('dialog',{name:nome});await d.waitFor();
  for(const g of await d.locator('section').all()){const valores=await g.locator('li > .numero').allInnerTexts();assert.equal(valores.reduce((s,t)=>s+centavos(t),0),centavos(await g.locator('.total').innerText()),nome+': a lista soma o total')}
  if(nome==='Entrou de clientes'){
   assert.equal(Math.round(centavos(await d.locator('.total').innerText())/100),centavos(indicador));
   await abrirFiltros(d);await d.getByLabel('Filtrar lançamentos').fill('hotel');await d.getByText(/No filtro: \d+ lançamentos?,/).waitFor();await d.getByLabel('Filtrar lançamentos').fill('');
   await page.screenshot({path:pasta+'painel-lancamentos.png'});
  }
  await d.getByRole('button',{name:'Voltar'}).click();await d.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>scrollY),y,nome+': mesma posição');
 }
 // Hierarquia: Sobra e Dinheiro no banco em destaque; a faixa de alertas recolhe sem perder a contagem.
 assert.deepEqual(await page.locator('.mv-stat[data-variante=hero] h3').allInnerTexts(),['Sobra da operação','Dinheiro no banco']);
 await cartao('Dinheiro no banco').getByText(/^\d+ dias? de cobertura$/).waitFor();
 const faixa=page.locator('.mv-alertas'),avisos=await faixa.locator('li').count();assert.ok(avisos>0);
 const contagem=(await faixa.locator('summary .mv-selo').allInnerTexts()).reduce((n,t)=>n+Number(t.match(/\d+/)[0]),0);assert.equal(contagem,avisos,'a faixa conta todos os alertas');
 await faixa.locator('summary').click();await faixa.locator('li').first().waitFor({state:'hidden'});assert.ok(await faixa.locator('summary .mv-selo').first().isVisible());await faixa.locator('summary').click();
 // As movimentações do período somam o mesmo que o extrato.
 const mov=page.locator('.movimentacoes');assert.equal(await mov.locator('tbody tr').count(),5);await mov.getByRole('button',{name:/^Mostrar todas/}).click();
 const doMes=movimentacoes.filter(m=>m.data.startsWith('2026-12')),valoresMov=await mov.locator('tbody td[data-tipo=numero]').allInnerTexts();
 assert.equal(valoresMov.length,doMes.length);assert.equal(valoresMov.reduce((t,x)=>t+centavos(x),0),doMes.reduce((t,m)=>t+m.valor_centavos,0),'movimentações somam o extrato');
 await mov.getByRole('button',{name:'Mostrar só as recentes'}).click();
 // No computador, período e atualizar ficam na barra do topo.
 assert.equal(await page.locator('.mv-topbar').getByLabel('Período').count(),1);
 // Resultado mês a mês: cada valor abre lançamentos que somam o mesmo.
 const tabela=page.locator('.resultado-mensal');assert.ok(await tabela.locator('tbody tr').count()>=2);
 for(const coluna of ['Entrou de clientes','Serviços','Impostos','Equipe','Fixos','Sobra','Sócios']){
  assert.equal(await tabela.locator('tbody button').first().evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)','valor da tabela não é botão cheio');
  const celula=tabela.locator('tbody tr').nth(1).locator('td[data-nome="'+coluna+'"] button'),valorCelula=centavos(await celula.innerText());await celula.click();
  const d=page.getByRole('dialog');await d.waitFor();const totais=await d.locator('.total').allInnerTexts();
  const soma=totais.reduce((t,x)=>t+centavos(x),0);assert.equal(soma,valorCelula,coluna);
  await d.getByRole('button',{name:'Voltar'}).click();await d.waitFor({state:'detached'});
 }
 await cartao('Entrou de clientes').locator('.mv-stat-abrir').click();await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});
 await page.getByRole('button',{name:'O que é Mínimo para não ter prejuízo'}).click();await page.getByText('ponto de equilíbrio').waitFor();
 const antes=await cartao('Entrou de clientes').locator('.mv-stat-valor').innerText();
 const linha=n=>page.locator('.entrada').filter({hasText:n}),valor=()=>cartao('Entrou de clientes').locator('.mv-stat-valor').innerText();
 await linha('FORNECEDOR DE NOME').getByRole('button',{name:'Não é pagamento de cliente'}).click();await page.getByText('confirmou que não são venda (1)').click();
 await linha('FORNECEDOR DE NOME').getByRole('button',{name:'Justificar',exact:true}).click();await page.getByLabel('O que é esta entrada?').fill('Devolução de peça com defeito');await page.getByRole('button',{name:'Salvar'}).click();
 await linha('FORNECEDOR DE NOME').getByText('Devolução de peça com defeito').waitFor();assert.equal(await valor(),antes,'negar não muda as vendas');await foto(page,'painel-justificado');
 await linha('SOCIO EXEMPLO').getByRole('button',{name:'É pagamento de cliente',exact:true}).click();await page.waitForFunction(v=>[...document.querySelectorAll('.mv-stat')].find(e=>e.getAttribute('aria-label')==='Entrou de clientes').querySelector('.mv-stat-valor').innerText!==v,antes);
 await page.getByLabel('Categoria de Fulano de Tal').selectOption({label:'Serviços Terceirizados'});await page.getByLabel('Categoria de Fulano de Tal').waitFor({state:'detached'});
 await page.getByRole('button',{name:/^▸ Materiais/}).click();await page.locator('.quem').getByText('Casa das Pecas').waitFor();
 await page.locator('.quem').getByRole('button',{name:'Ver lançamentos'}).click();await page.getByRole('dialog',{name:'Gastos da categoria'}).getByText('Casa das Pecas').first().waitFor();await page.getByRole('button',{name:'Voltar',exact:true}).click();
 await page.locator('.clientes').getByRole('button',{name:'CONDOMINIO MODELO'}).click();await page.getByRole('dialog',{name:'Pagamentos do cliente'}).locator('li').first().waitFor();await page.getByRole('button',{name:'Voltar',exact:true}).click();
 await page.locator('.custos').getByRole('button',{name:/^Categoria/}).click();assert.match(await page.locator('.custos tbody tr').first().innerText(),/Administrativo/);
 await page.getByRole('button',{name:/^novembro de 2026:/}).click();assert.equal(await page.getByLabel('Período').inputValue(),'2026-11');
 for(const op of ['ultimos-3','ultimos-12','2025-12'])await page.getByLabel('Período').selectOption(op);
 await page.getByText('Ainda sem meses anteriores').first().waitFor();
 assert.deepEqual(erros,[]);await context.close();
}
{
 const {page,context,erros,banco}=await entrar({vazio:true});assert.equal(banco.atualizacoes,1,'a primeira abertura busca tudo sozinha');
 assert.equal(await page.getByLabel('Período').locator('option').count(),15);assert.deepEqual(erros,[]);await context.close();
}
{
 const {page,context,erros}=await entrar({vazio:true,recusar:true});await page.getByText('Meses anteriores incompletos').waitFor();await foto(page,'painel-so-um-mes');assert.deepEqual(erros,[]);await context.close();
}
{const {page,context,erros}=await entrar({viewport:{width:390,height:844}});await foto(page,'painel-celular');
 await page.getByRole('button',{name:'Justificar',exact:true}).first().click();await foto(page,'painel-celular-justificar');
 await page.locator('.mv-stat-abrir').first().click();await page.getByRole('dialog').waitFor();await page.screenshot({path:pasta+'painel-celular-lancamentos.png'});
 assert.ok(await page.getByRole('dialog').evaluate(d=>d.scrollWidth-d.clientWidth)<=1,'o detalhe passou da largura');
 await page.getByRole('button',{name:'Voltar',exact:true}).click();assert.deepEqual(erros,[]);await context.close()}
await browser.close();console.log('Painel: ok');
