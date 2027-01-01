// Contas a pagar e a receber com dados de mentira: lista, novo título, baixa e CSV nas 7 resoluções,
// sem rolagem lateral e com alvo de toque no celular. SHOTS=<pasta> grava capturas.
import {chromium} from 'playwright';
import {abrirModulo} from './_menu.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid',uid='0000000a-0000-4000-8000-000000000003';
const cab={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const user={id:uid,aud:'authenticated',role:'authenticated',email:'admin@fixture.invalid',app_metadata:{},user_metadata:{},created_at:'2026-12-01T00:00:00Z'};
const titulo=(id,x)=>({cliente_id:null,fornecedor_id:'f1',codigo_barras:'',previsto:false,custo_cliente_id:'cli1',custo_contrato_id:null,custo_equipamento_id:null,custo_visita_id:null,id,tipo:'pagar',versao:1,pessoa:'Fornecedor de Nome Muito Comprido Comércio de Peças e Serviços Ltda',descricao:'Cabo de aço fictício para o elevador de cremalheira',categoria_id:'c1',valor_centavos:123456789,dinheiro_centavos:0,saldo_centavos:123456789,emissao:'2026-12-01',competencia:'2026-12-01',vencimento:'2026-12-10',forma:'boleto',observacao:'',situacao:'vencido',dias_atraso:10,cancelado_motivo:null,...x});
const tabelas={
 profiles:[{id:uid,name:'Gestor teste',role:'admin',active:true}],
 fin_titulos_situacao:[titulo(1,{}),titulo(2,{pessoa:'Imobiliária Modelo',descricao:'Aluguel',valor_centavos:730000,saldo_centavos:330000,dinheiro_centavos:400000,situacao:'pago_em_parte',dias_atraso:0,vencimento:'2026-12-28'}),titulo(3,{tipo:'receber',pessoa:'Condomínio Modelo',descricao:'Contrato de dezembro',valor_centavos:220000,saldo_centavos:220000,situacao:'vence_hoje',dias_atraso:0,vencimento:'2026-12-20'})],
 fin_baixas:[{id:7,titulo_id:2,data:'2026-12-18',valor_centavos:400000,juros_centavos:0,multa_centavos:0,desconto_centavos:0,retencao_centavos:0,estornado_motivo:null}],
 fin_anexos:[{id:4,titulo_id:2,path:'2/44444444-4444-4444-8444-444444444444.pdf'}],
 clients:[{id:'cli1',name:'Condomínio Modelo',active:true}],equipment:[{id:'e1',name:'Elevador de cremalheira com um nome bem comprido da torre norte',client_id:'cli1',active:true}],contracts:[],visits:[],fin_fornecedores:[{id:'f1',nome:'Imobiliária Modelo',ativo:true}],
 fin_categorias:[{id:'c1',nome:'Materiais e peças',orientacao:'',auvo_id:'71',lancavel:true,ativa:true}],fin_ajustes:[{unico:true,envio_liberado:false}],
 fin_painel:[{unico:true,saldo_centavos:0,saldo_em:'2026-12-20T12:00:00Z',historico_inicio:'2025-12-01',erro:null}],
};
const sizes=(process.env.SIZES??'360x800,390x844,430x932,768x1024,1024x768,1366x768,1920x1080').split(',').map(s=>s.split('x').map(Number));
const shots=process.env.SHOTS;if(shots)fs.mkdirSync(shots,{recursive:true});
const browser=await chromium.launch(),problemas=[];
try{
 for(const [width,height] of sizes){
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo',acceptDownloads:true}),page=await context.newPage();
  page.on('pageerror',e=>problemas.push(width+' erro na página: '+e.message));
  await page.clock.setFixedTime(new Date('2026-12-20T15:00:00Z'));
  const s=Math.floor(Date.parse('2026-12-20T15:00:00Z')/1000),b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const auth={access_token:b64({alg:'HS256'})+'.'+b64({sub:uid,exp:s+3600})+'.x',refresh_token:'x',expires_in:3600,expires_at:s+3600,token_type:'bearer',user};
  const gravacoes=[];
  await page.route(host+'/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,fim=p.split('/').at(-1);
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cab});
   if(/^fin_(titulo_guardar|baixar|baixa_estornar|titulo_cancelar|fornecedor_guardar|anexar)$/.test(fim)){
    const dados=req.postDataJSON();gravacoes.push([fim,dados]);
    // O primeiro título é recusado como repetido: a tela pergunta e envia de novo, confirmando.
    if(fim==='fin_titulo_guardar'&&dados.p_id===null&&!dados.p_dados.confirmar_repetido)return route.fulfill({status:400,headers:cab,body:JSON.stringify({message:'Já há um título igual: mesma pessoa, valor e vencimento. Confirme se é outro'})});
    return route.fulfill({status:200,headers:cab,body:'1'});
   }
   if(p.includes('/storage/v1/object/sign/pcm-finance/'))return route.fulfill({status:200,headers:cab,body:JSON.stringify({signedURL:'/object/sign/pcm-finance/x?token=fixture'})});
   if(p.includes('/storage/v1/object/pcm-finance/')){gravacoes.push(['envio',p]);return route.fulfill({status:200,headers:cab,body:JSON.stringify({Key:'x'})})}
   let v=tabelas[fim]??[];
   if(p.endsWith('/token'))v=auth;else if(p.endsWith('/auth/v1/user'))v=user;
   else if(fim==='fin_tenho_acesso')v=true;else if(fim==='vendas_tenho_acesso')v=false;
   else if(p.includes('/functions/v1/'))v={ok:true,feitos:0};
   if(Array.isArray(v)&&req.headers().accept?.includes('vnd.pgrst.object'))v=v[0]??null;
   await route.fulfill({status:200,headers:cab,body:JSON.stringify(v)});
  });
  page.on('dialog',d=>d.accept(d.type()==='prompt'?'motivo fictício':undefined));
  await page.goto(process.env.PCM_URL??'http://127.0.0.1:4173/');
  await page.addStyleTag({content:'body,.manager,.technician,button,input,select,textarea{font-family:"DejaVu Sans",sans-serif!important}'});
  await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await abrirModulo(page,'Financeiro');
  const ir=async nome=>{
   const menuFin=page.getByRole('navigation',{name:'Menu do Financeiro'});
   if(width<=720)await page.getByRole('button',{name:'Abrir menu'}).click();
   if(nome!=='A receber')await menuFin.getByRole('button',{name:nome==='Nota fiscal'?/^Cobranças/:/^A pagar/}).click();
   await menuFin.getByRole('button',{name:nome,exact:true}).click();
  };
  const conferir=async tela=>{
   const r=await page.evaluate(celular=>{
    const visivel=e=>{const b=e.getBoundingClientRect();return b.width>0&&b.height>0};
    const baixos=celular?[...document.querySelectorAll('main :is(button,select,input:not([type=checkbox]))')].filter(e=>visivel(e)&&!e.matches('.pequeno,.leve')&&e.getBoundingClientRect().height<35.5).map(e=>(e.textContent||e.tagName).slice(0,30)):[];
    return {sobra:document.documentElement.scrollWidth-innerWidth,baixos};
   },width<=720);
   if(r.sobra>1)problemas.push(tela+' '+width+' rolagem lateral +'+r.sobra);
   if(r.baixos.length)problemas.push(tela+' '+width+' alvo baixo: '+r.baixos.slice(0,4).join(' | '));
   if(shots)await page.screenshot({path:shots+'/'+width+'-'+tela+'.png',fullPage:true});
  };
  const botao=nome=>page.getByRole('button',{name:nome,exact:true});
  await ir('Contas a pagar');await page.getByText('Imobiliária Modelo').waitFor();
  assert.match(await page.locator('.totais').innerText(),/2 títulos.*Saldo.R\$.1\.237\.867,89/);
  await page.getByText('Posição por fornecedor (1)').click();
  assert.match(await page.locator('.posicao li').innerText(),/Saldo.R\$.1\.237\.867,89.*Atrasado de 8 a 30 dias: R\$.1\.234\.567,89/s);
  await conferir('lista');
  await botao('Abrir Imobiliária Modelo, Aluguel').click();
  await botao('Ver PDF').click();await page.getByRole('link',{name:'Abrir PDF'}).waitFor();
  await page.getByLabel('Anexar PDF ou foto').setInputFiles({name:'nota.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 ficticio')});
  await page.getByText('Anexo guardado.').waitFor();
  const [rota,vinculo]=gravacoes.slice(-2);
  assert.equal(vinculo[0],'fin_anexar');assert.equal(vinculo[1].p_titulo,2);assert.match(vinculo[1].p_path,/^2\/[0-9a-f-]{36}\.pdf$/);assert.ok(rota[1].endsWith(vinculo[1].p_path));
  const baixa=page.getByRole('form',{name:'Dar baixa'});
  await baixa.getByLabel('Valor pago').fill('9999');await baixa.getByText(/Passa do saldo/).waitFor();assert.ok(await botao('Dar baixa').isDisabled());
  await baixa.getByLabel('Valor pago').fill('3.000,00');await conferir('baixa');
  await botao('Dar baixa').click();await page.getByText('Baixa registrada.').waitFor();
  assert.deepEqual(gravacoes.at(-1),['fin_baixar',{p_itens:[{titulo_id:2,versao:1,valor:300000,juros:0,multa:0,desconto:0,retencao:0}],p_data:'2026-12-20',p_observacao:''}]);
  await botao('Estornar').click();await page.getByText('Baixa estornada.').waitFor();
  assert.deepEqual(gravacoes.at(-1),['fin_baixa_estornar',{p_ids:[7],p_motivo:'motivo fictício'}]);
  // Edição: título com baixa não troca de pessoa, e o que a tela não mostra é devolvido como veio.
  await botao('Editar título').click();
  const edicao=page.getByRole('form',{name:'Editar título'});
  assert.ok(await edicao.getByRole('combobox',{name:/^Fornecedor/}).isDisabled());
  await edicao.getByLabel('Descrição').fill('Aluguel corrigido');
  assert.equal(await edicao.getByLabel('Qual cliente').inputValue(),'cli1');await conferir('editar');
  await botao('Gravar alterações').click();await page.getByText('Título alterado.').waitFor();
  const [,alterado]=gravacoes.at(-1);
  assert.equal(alterado.p_id,2);assert.equal(alterado.p_versao,1);assert.equal(alterado.p_dados.descricao,'Aluguel corrigido');
  assert.equal(alterado.p_dados.fornecedor_id,'f1');assert.equal(alterado.p_dados.custo_cliente_id,'cli1');assert.equal(alterado.p_dados.valor_centavos,730000);
  await page.getByLabel('Marcar todos com saldo').check();
  const junta=page.getByRole('form',{name:'Baixar marcados'});
  await junta.getByRole('heading',{name:/^2 títulos/}).waitFor();await conferir('junta');
  await botao('Baixar marcados').click();await page.getByText('Baixas registradas.').waitFor();
  assert.deepEqual(gravacoes.at(-1)[1].p_itens.map(i=>[i.titulo_id,i.valor]),[[1,123456789],[2,330000]]);
  await botao('Novo título').click();
  const novo=page.getByRole('form',{name:'Novo título'});
  await novo.getByRole('combobox',{name:/^Fornecedor/}).selectOption('f1');await novo.getByLabel('Descrição').fill('Aluguel de janeiro');
  await novo.getByLabel('Centro de custo').selectOption('equipamento');await novo.getByLabel('Qual equipamento').selectOption('e1');
  await novo.getByLabel('Valor (R$)').fill('7.300,00');await novo.getByLabel('Vencimento').fill('2027-01-10');await conferir('novo');
  await botao('Gravar título').click();await page.getByText('Título gravado.').waitFor();
  const gravado=gravacoes.at(-1)[1].p_dados;
  assert.equal(gravado.fornecedor_id,'f1');assert.equal(gravado.valor_centavos,730000);assert.equal(gravado.competencia,'2026-12-01');assert.equal(gravado.confirmar_repetido,true);
  assert.equal(gravado.custo_equipamento_id,'e1');assert.equal(gravado.custo_cliente_id,null);
  const [arquivo]=await Promise.all([page.waitForEvent('download'),botao('Baixar CSV').click()]);
  assert.equal(arquivo.suggestedFilename(),'contas-a-pagar-2026-12-20.csv');
  await ir('A receber');await page.locator('.titulos').getByText('Condomínio Modelo').waitFor();await conferir('receber');
  if(width===360){
   await botao('Novo título').click();
   await novo.getByRole('combobox',{name:/^Cliente/}).selectOption('cli1');
   await novo.getByLabel('Descrição').fill('Recebível fictício');
   await novo.getByLabel('Valor (R$)').fill('123,45');
   await novo.getByLabel('Vencimento').fill('2027-01-10');
   await botao('Gravar título').click();await page.getByText('Título gravado.').waitFor();
   const dados=gravacoes.at(-1)[1].p_dados;
   assert.deepEqual([dados.tipo,dados.cliente_id,dados.valor_centavos],['receber','cli1',12345]);
  }
  await ir('Nota fiscal');await page.locator('.titulos').getByRole('button',{name:/^Abrir/}).first().click();
  await page.getByLabel('Anexar PDF ou foto').waitFor();
  console.log(width+'×'+height+' percorrido');await context.close();
 }
}finally{await browser.close()}
assert.deepEqual(problemas,[],'\n'+problemas.join('\n'));
console.log('PASS: contas');
