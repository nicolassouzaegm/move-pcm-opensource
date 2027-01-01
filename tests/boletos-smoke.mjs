// Percorre a tela Boletos no navegador com banco e Inter de mentira. Nenhum boleto real é emitido.
import {chromium} from 'playwright';
import {abrirModulo} from './_menu.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid',pasta='browser-results/';
const em=n=>new Date(Date.now()+n*86400000).toISOString(),dia=n=>em(n).slice(0,10);
const cab={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const pagador=(nome,documento)=>({nome,documento,endereco:'Rua das Flores',numero:'10',complemento:'',bairro:'Centro',cidade:'Ipatinga',uf:'MG',cep:'35160000'});
const boleto=(n,x)=>({id:'b'+n,numero:'MOVE-00000'+n,pagador:pagador('Condomínio Exemplo','11222333000181'),valor_centavos:125000,vencimento:dia(12),dias_apos_vencimento:30,multa_percentual:2,juros_mensal:1,mensagem:'',estado:'emitido',codigo_inter:'c'+n,situacao:'A_RECEBER',situacao_em:null,recebido_centavos:null,linha_digitavel:'07790001',pix_copia_cola:null,cancelar_motivo:null,erro:null,criado_em:em(0),iniciado_em:em(0),consultado_em:em(0),...x});
// Os filtros ficam recolhidos atrás de um botão: abre antes de usar.
const abrirFiltros=async alvo=>{const b=alvo.getByRole('button',{name:/^Filtros/});await b.waitFor();if(await b.getAttribute('aria-expanded')==='false')await b.click()};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||undefined});
async function entrar({creditos=[],boletos=[],viewport={width:1440,height:900},segurarExtrato}={}){
 const banco={creditos,boletos,emissoes:0,negar:false};
 const context=await browser.newContext({viewport,serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo'}),page=await context.newPage(),erros=[];page.on('pageerror',e=>erros.push(e.message));
 const user={id:'0000000a-0000-4000-8000-000000000003',aud:'authenticated',role:'authenticated',email:'x@fixture.invalid',app_metadata:{},user_metadata:{},created_at:em(0)},s=Math.floor(Date.now()/1000);
 const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),auth={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:user.id,exp:s+3600})+'.x',refresh_token:'x',expires_in:3600,expires_at:s+3600,token_type:'bearer',user};
 await page.route(host+'/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname,fim=p.split('/').at(-1);let v=[],status=200;
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cab});
  if(p.endsWith('/token'))v=auth;else if(p.endsWith('/auth/v1/user'))v=user;
  else if(fim==='profiles')v=[{id:user.id,name:'Alex',role:'admin',active:true}];
  else if(fim==='fin_tenho_acesso')v=true;else if(fim==='vendas_tenho_acesso')v=false;
  else if(fim==='fin_eventos')v=banco.eventos??[];
  else if(fim==='fin_boleto_anotar_envio'){const a=req.postDataJSON();banco.eventos??=[];banco.eventos.push({id:banco.eventos.length+1,quando:em(0),acao:'boleto_envio',detalhe:{boleto:a.p_id,tipo:a.p_tipo}});v=null}
  else if(fim==='fin_painel')v=[{saldo_centavos:100000,saldo_em:em(0),historico_inicio:null,erro:null}];
  else if(fim==='fin_a_pagar')v=banco.aPagar??[];
  else if(fim==='fin_a_pagar_guardar'){const a=req.postDataJSON();banco.aPagar??=[];banco.aPagar.push({id:banco.aPagar.length+1,codigo:a.p_codigo,beneficiario:a.p_beneficiario,valor_centavos:a.p_valor,vencimento:a.p_vencimento,observacao:a.p_observacao,pago_em:null,removido_em:null});v=banco.aPagar.length}
  else if(fim==='fin_a_pagar_marcar'){const a=req.postDataJSON(),c=banco.aPagar.find(x=>x.id===a.p_id);if(a.p_acao==='pago')c.pago_em=a.p_pago_em;else if(a.p_acao==='reabrir')c.pago_em=null;else c.removido_em='2026-01-01';v=null}
  else if(fim==='fin_ajustes')v=[{envio_liberado:false}];
  else if(fim==='clients')v=[{id:'1',name:'Hotel Simulado',tax_document:'11.222.333/0001-81',address:'Av Brasil, 500, Sala 1, Centro, Governador Valadares, MG, 35.010-000',active:true}];
  else if(fim==='fin_boletos')v=banco.boletos;
  else if(fim==='fin_movimentacoes'){await segurarExtrato;v=banco.creditos}
  else if(fim==='fin_criar_boleto'){const {p_id,p_dados}=req.postDataJSON();banco.boletos.push(boleto(banco.boletos.length+1,{...p_dados,id:p_id,estado:'preparado',codigo_inter:null,situacao:null,linha_digitavel:null}));v=p_id}
  else if(fim==='fin_pedir_cancelamento_boleto'){const {p_id,p_motivo}=req.postDataJSON();banco.boletos.find(b=>b.id===p_id).cancelar_motivo=p_motivo;v=null}
  else if(fim==='financeiro'){const {acao,id}=req.postDataJSON(),b=banco.boletos.find(x=>x.id===id);v={falhas:0};
   if(banco.negar){status=400;v={erro:'O Inter recusou o acesso (HTTP 403). Confira o certificado e a permissão de cobrança (boletos).'}}
   else if(acao==='boleto_emitir'){banco.emissoes++;Object.assign(b,{estado:'emitido',situacao:'A_RECEBER',codigo_inter:'c',linha_digitavel:'0779'});v={estado:'emitido',erro_inter:null}}
   else if(acao==='boleto_pdf')v={pdf:Buffer.from('%PDF-1.4 teste').toString('base64')};
   else if(acao==='boleto_cancelar')b.situacao='CANCELADO'}
  if(Array.isArray(v)&&req.headers().accept?.includes('vnd.pgrst.object'))v=v[0]??null;
  await route.fulfill({status,headers:cab,body:JSON.stringify(v)});
 });
 await page.goto(process.env.PCM_URL??'http://127.0.0.1:4173/');
 await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await abrirModulo(page,'Financeiro');
 const abrirMenu=page.getByRole('button',{name:'Abrir menu'});if(await abrirMenu.isVisible())await abrirMenu.click();
 await page.getByRole('navigation',{name:'Menu do Financeiro'}).getByRole('button',{name:/^Cobranças/}).click();await page.getByRole('button',{name:'Boletos',exact:true}).click();await page.getByRole('heading',{name:'Boletos'}).waitFor();
 return {page,context,erros,banco};
}
const foto=async(page,nome)=>{const w=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(w[0]<=w[1]+1,nome+' passou da largura: '+w);await page.screenshot({path:pasta+nome+'.png'})};
const botao=(onde,name)=>onde.getByRole('button',{name,exact:true});
fs.mkdirSync(pasta,{recursive:true});
{
 const {page,context,erros,banco}=await entrar();
 banco.negar=true;await botao(page,'Testar acesso ao Inter').click();await page.getByRole('alert').filter({hasText:'permissão de cobrança'}).waitFor();
 banco.negar=false;await botao(page,'Novo boleto').click();
 await page.getByLabel('Cliente',{exact:true}).fill('Hotel Simulado (11.222.333/0001-81)');
 assert.equal(await page.getByLabel('CNPJ ou CPF').inputValue(),'11.222.333/0001-81');assert.equal(await page.getByLabel('Cidade').inputValue(),'Governador Valadares');
 for(const [campo,valor] of Object.entries({CEP:'35010000',Bairro:'Centro',Estado:'MG',Complemento:'Sala 1',Número:'500'}))assert.equal(await page.getByLabel(campo,{exact:true}).inputValue(),valor);await page.getByLabel('Valor (R$)').fill('1.250,00');await page.getByLabel('Vencimento',{exact:true}).fill(dia(15));await page.getByLabel('Multa por atraso (%)').fill('2');
 await foto(page,'boletos-novo');
 await botao(page,'Conferir').click();await page.getByText('R$ 1.250,00',{exact:true}).waitFor();assert.equal(banco.emissoes,0);await foto(page,'boletos-conferir');
 await botao(page,'Emitir boleto').click();await page.getByText('Solicitação enviada. Confira a situação no Inter antes de baixar o PDF.').waitFor();assert.equal(banco.emissoes,1);
 assert.deepEqual([banco.boletos[0].valor_centavos,banco.boletos[0].pagador.cep,banco.boletos[0].multa_percentual],[125000,'35010000',2]);
 const [arquivo]=await Promise.all([page.waitForEvent('download'),botao(page,'Baixar PDF').click()]);
 assert.equal(arquivo.suggestedFilename(),'Boleto MOVE-000001 Hotel Simulado.pdf');assert.match(fs.readFileSync(await arquivo.path(),'latin1'),/^%PDF/);
 await botao(page,'Usar de novo').click();await botao(page,'Conferir').click();await page.getByText('Já existe o boleto MOVE-000001').waitFor();await botao(page,'Voltar e corrigir').click();await botao(page,'Fechar').click();
 await botao(page,'Cancelar').click();await page.getByLabel('Por que cancelar').fill('Valor errado');await botao(page,'Cancelar no Inter').click();await page.getByText('Cancelado',{exact:true}).waitFor();
 assert.deepEqual(erros,[]);await context.close();
}
const lista=()=>[boleto(1,{situacao:'RECEBIDO',recebido_centavos:127500,situacao_em:dia(-2),vencimento:dia(-1)}),boleto(2,{pagador:pagador('Residencial Modelo','11222333000181'),situacao:'ATRASADO',valor_centavos:89000,vencimento:dia(-4)}),boleto(3,{pagador:pagador('Hotel Simulado','11222333000181'),valor_centavos:240000}),boleto(4,{estado:'recusado',codigo_inter:null,situacao:null,linha_digitavel:null,erro:'O Inter recusou (HTTP 400). pagador.cep: inválido'})];
for(const [nome,viewport] of [['boletos-computador',{width:1440,height:900}],['boletos-tablet',{width:768,height:1024}],['boletos-celular',{width:390,height:844}]]){
 const {page,context,erros}=await entrar({boletos:lista(),viewport,creditos:[{id:'m1',data:dia(0),valor_centavos:240000,descricao:'PIX RECEBIDO - Cp :13370835-HOTEL SIMULADO'},{id:'m2',data:dia(0),valor_centavos:89000,descricao:'PIX RECEBIDO - Cp :13370835-OUTRA PESSOA'}]});
 // Só o crédito que identifica o pagador aparece.
 await page.getByText('Confira antes de cobrar (1)').waitFor();await context.grantPermissions(['clipboard-read','clipboard-write']);await botao(page,'Copiar lembrete').click();await page.getByText(/Lembrete copiado em \d{2}\/\d{2}/).waitFor();await page.getByText('O valor confere.').waitFor();
 await page.locator('.boletos').getByText('Residencial Modelo').waitFor();await foto(page,nome);
 await page.getByRole('button',{name:/^Valor/}).click();assert.match(await page.locator('.boletos tbody tr').first().innerText(),/890,00/);
 // Cada prazo filtra a tabela pelos mesmos boletos que somou.
 const atrasado=page.getByRole('button',{name:/^Atrasado até 7 dias/});assert.match(await atrasado.innerText(),/890,00[\s\S]*1 boleto/);
 await atrasado.click();assert.equal(await page.locator('.boletos tbody tr').count(),1);await atrasado.click();assert.equal(await page.locator('.boletos tbody tr').count(),4);
 await page.getByText('Clientes em atraso (1)').click();await page.getByText('Previsto e recebido por mês de vencimento').click();await foto(page,nome+'-posicao');
 await page.getByText('Recebimentos a conferir (1)').click();await page.getByText('a mais.',{exact:false}).waitFor();
 await botao(page,'Residencial Modelo').click();await abrirFiltros(page);assert.equal(await page.getByLabel('Buscar boleto').inputValue(),'11222333000181');await page.getByLabel('Buscar boleto').fill('');
 await botao(page,'Novo boleto').click();await foto(page,nome+'-novo');
 assert.deepEqual(erros,[]);await context.close();
}
// Antes de o extrato chegar, o lembrete copiado avisa que ainda falta conferir.
{
 let soltar;const segurarExtrato=new Promise(r=>{soltar=r});
 const {page,context,erros}=await entrar({boletos:lista(),segurarExtrato});
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 await botao(page,'Copiar lembrete').click();await page.getByText('o extrato não foi conferido').waitFor();
 soltar();assert.deepEqual(erros,[]);await context.close();
}
// Envio assistido, com o compartilhamento do aparelho simulado.
{
 await browser.contexts()[0]?.close();
 const novo=browser.newContext.bind(browser);
 browser.newContext=async o=>{const c=await novo(o);await c.addInitScript(()=>{window.__envios=[];navigator.canShare=()=>true;navigator.share=async d=>{window.__envios.push(d.files[0].name)}});return c};
 const {page,context,erros}=await entrar({boletos:lista(),viewport:{width:360,height:800}});
 await page.locator('.boletos').getByText('Residencial Modelo').waitFor();await page.locator('.boletos tbody tr').filter({hasText:'Residencial Modelo'}).getByRole('button',{name:'Enviar PDF',exact:true}).click();
 await page.waitForFunction(()=>window.__envios.length===1);assert.deepEqual(await page.evaluate(()=>window.__envios),['Boleto MOVE-000002 Residencial Modelo.pdf']);
 await foto(page,'boletos-enviar-celular');assert.deepEqual(erros,[]);await context.close();
}
// Conferência de códigos a pagar: nada é enviado ao servidor.
{
 const {page,context,erros,banco}=await entrar({viewport:{width:390,height:844}});
 await page.getByRole('button',{name:'Abrir menu'}).click();await page.getByRole('navigation',{name:'Menu do Financeiro'}).getByRole('button',{name:/^A pagar/}).click();await botao(page,'Contas a pagar').click();await page.locator('main summary').filter({hasText:'Conferir a pagar'}).click();
 await page.getByText('Nenhuma conta em aberto no radar.').waitFor();
 const pedidos=[];page.on('request',r=>pedidos.push(r.url()));
 const exemplo='00190.50095 40144.816069 06809.350314 3 37370000000100';
 // PDF fictício montado aqui: o código é achado no aparelho, sem enviar o arquivo.
 const pdf=await context.newPage();await pdf.setContent('<p>Ficha de compensação</p><p>'+exemplo+'</p><p>'+exemplo+'</p>');const bytes=await pdf.pdf();await pdf.close();
 await page.locator('input[type=file]').setInputFiles({name:'boleto.pdf',mimeType:'application/pdf',buffer:bytes});
 await page.getByText('1 título conferido, total R$ 1,00').waitFor();
 await page.locator('input[type=file]').setInputFiles({name:'quebrado.pdf',mimeType:'application/pdf',buffer:Buffer.from('nada')});
 await page.getByText('quebrado.pdf: não foi possível ler').waitFor();
 assert.deepEqual(pedidos.filter(u=>!u.startsWith(new URL(page.url()).origin)&&!u.startsWith('blob:')),[]);
 await page.getByLabel('Códigos a conferir').fill(exemplo+'\n'+exemplo+'\n123');
 await page.getByText('1 título conferido, total R$ 1,00').waitFor();await page.getByText('mesmo código da linha 1').waitFor();await page.getByText('São 3 números').waitFor();
 await foto(page,'a-pagar-celular');assert.deepEqual(pedidos.filter(u=>u.startsWith(host)),[],'conferir não envia nada');
 banco.creditos=[...(banco.creditos??[]),{id:'s1',data:'2030-01-09',valor_centavos:-150050,descricao:'PIX ENVIADO - ALUGUEL FICTICIO'}];
 await botao(page,'Guardar no radar').click();await page.getByLabel('Quem recebe').fill('Fornecedor fictício de nome bem comprido para o celular');await botao(page,'Guardar').click();
 await page.getByText('Guardada no radar.').waitFor();await page.getByText('Já está no radar').waitFor();
 assert.equal(banco.aPagar[0].codigo.length,44);assert.equal(banco.aPagar[0].valor_centavos,100);
 await botao(page,'+ Anotar conta sem código').click();await page.getByLabel('Quem recebe').fill('Aluguel fictício');await page.getByLabel('Valor (R$)').fill('abc');await page.getByLabel('Vencimento').fill('2030-01-10');await botao(page,'Guardar').click();await page.getByText('Informe o valor como 1234,56.').waitFor();
 await page.getByLabel('Valor (R$)').fill('1.500,50');await botao(page,'Guardar').click();await page.getByRole('listitem',{name:'Aluguel fictício'}).waitFor();assert.equal(banco.aPagar[1].valor_centavos,150050);
 const conta=page.getByRole('listitem',{name:'Aluguel fictício'});await botao(conta,'Marcar como paga').click();await page.getByText('Marcada como paga.').waitFor();
 await page.getByLabel(/Ver as marcadas como pagas/).check();await conta.getByText('paga em',{exact:false}).waitFor();await botao(conta,'Reabrir').click();await page.getByText('Conta reaberta.').waitFor();
 await page.getByLabel(/Ver as marcadas como pagas/).uncheck();await botao(conta,'Marcar como paga em 09/01/2030').click();await page.getByText('Marcada como paga.').waitFor();assert.equal(banco.aPagar[1].pago_em,'2030-01-09');
 await page.getByText('Previsto e pago por mês de vencimento').click();await page.getByRole('row',{name:/01\/2030/}).getByText('R$ 1.500,50').first().waitFor();
 await page.getByText('Caixa previsto para os próximos 30 dias').click();await page.getByText('Saldo no banco: R$ 1.000,00',{exact:false}).waitFor();await page.getByText('Até 7 dias',{exact:false}).first().waitFor();
 await foto(page,'a-pagar-radar-celular');assert.deepEqual(erros,[]);await context.close();
}
await browser.close();console.log('Boletos: ok');
