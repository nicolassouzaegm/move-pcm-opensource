// Conciliação com dados de mentira (extrato, a resolver, lançamentos, categorias, ajustes) nas 7 resoluções:
// sem rolagem lateral, alvo de toque no celular e formulários abertos. SHOTS=<pasta> grava capturas.
import {chromium} from 'playwright';
import {abrirModulo} from './_menu.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid',uid='0000000a-0000-4000-8000-000000000003';
const cab={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const user={id:uid,aud:'authenticated',role:'authenticated',email:'admin@fixture.invalid',app_metadata:{},user_metadata:{},created_at:'2026-12-01T00:00:00Z'};
const categorias=['Administrativo','Materiais e peças','Serviços Terceirizados e apoio operacional de campo'].map((nome,i)=>({id:'c'+i,nome,orientacao:'Orientação fictícia',auvo_id:'7'+i,lancavel:true,ativa:true}));
const mov=(id,descricao,valor,x={})=>({id,id_inter:'i'+id,data:'2026-12-18',descricao,valor_centavos:valor,categoria_id:null,origem_categoria:null,observacao:'',auvo_codigo:null,...x});
const movimentacoes=[
 mov('m1','PIX ENVIADO - Cp :00360305-Fornecedor de Nome Muito Comprido Comércio de Peças e Serviços Ltda',-123456789),
 mov('m2','PAGAMENTO DE TITULO - IMOBILIARIA MODELO',-730000,{categoria_id:'c0',origem_categoria:'manual',observacao:'Aluguel do galpão fictício'}),
 mov('m5','PIX ENVIADO - Cp :00360305-Casa das Pecas',-45000,{categoria_id:'c1',origem_categoria:'manual'}),
 mov('m3','PIX RECEBIDO - Cp :13370835-Condomínio Modelo',2200000),
 mov('m4','PIX ENVIADO - Cp :18236120-Tecnico Um',-620000,{categoria_id:'c2',origem_categoria:'manual'}),
];
const envio=(n,estado,x={})=>({id:'e'+n,lote:'l1',movimentacao_id:'m'+n,estado,auvo_codigo:null,erro:null,criado_em:'2026-12-18T12:0'+n+':00Z',...x});
const tabelas={
 profiles:[{id:uid,name:'Gestor teste',role:'admin',active:true}],fin_movimentacoes:movimentacoes,fin_categorias:categorias,
 fin_regras:[{id:'r1',modo:'contem',padrao:'imobiliaria modelo',valor_centavos:null,categoria_id:'c0'}],fin_contas_auvo:[],
 fin_envios:[envio(2,'confirmado',{auvo_codigo:1234}),envio(4,'incerto',{erro:'O Auvo não respondeu a tempo. Confira antes de lançar de novo.'})],
 fin_sincronizacoes:[{fonte:'auvo',ultimo_ok:'2026-12-20T12:00:00Z',quantidade:3,erro:null},{fonte:'inter',ultimo_ok:'2026-12-20T12:00:00Z',quantidade:4,erro:null}],
 fin_ajustes:[{unico:true,envio_liberado:true}],fin_historico:[],fin_painel_nomes:[],fin_painel:[{unico:true,saldo_centavos:4215000,saldo_em:new Date().toISOString(),historico_inicio:'2025-12-01',erro:null}],
};
const sizes=(process.env.SIZES??'360x800,390x844,430x932,768x1024,1024x768,1366x768,1920x1080').split(',').map(s=>s.split('x').map(Number));
const shots=process.env.SHOTS;if(shots)fs.mkdirSync(shots,{recursive:true});
const browser=await chromium.launch(),problemas=[];
try{
 for(const [width,height] of sizes){
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo'}),page=await context.newPage();
  page.on('pageerror',e=>problemas.push(width+' erro na página: '+e.message));
  await page.clock.setFixedTime(new Date('2026-12-20T15:00:00Z'));
  const s=Math.floor(Date.parse('2026-12-20T15:00:00Z')/1000),b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const auth={access_token:b64({alg:'HS256'})+'.'+b64({sub:uid,exp:s+3600})+'.x',refresh_token:'x',expires_in:3600,expires_at:s+3600,token_type:'bearer',user};
  await page.route(host+'/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,fim=p.split('/').at(-1);
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cab});
   let v=tabelas[fim]??[];
   if(p.endsWith('/token'))v=auth;else if(p.endsWith('/auth/v1/user'))v=user;
   else if(fim==='fin_tenho_acesso')v=true;else if(fim==='vendas_tenho_acesso')v=false;
   else if(p.includes('/functions/v1/'))v={ok:true,feitos:0};
   if(Array.isArray(v)&&req.headers().accept?.includes('vnd.pgrst.object'))v=v[0]??null;
   await route.fulfill({status:200,headers:cab,body:JSON.stringify(v)});
  });
  await page.goto(process.env.PCM_URL??'http://127.0.0.1:4173/');
  // Fonte de sistema larga (a do Linux do CI): se cabe com ela, cabe nas dos celulares.
  await page.addStyleTag({content:'body,.manager,.technician,button,input,select,textarea{font-family:"DejaVu Sans",sans-serif!important}'});
  await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await abrirModulo(page,'Financeiro');
  const aside=page.getByRole('navigation',{name:'Menu do Financeiro'});
  const ir=async nome=>{
   if(width<=720)await page.getByRole('button',{name:'Abrir menu'}).click();
   const d=aside.getByRole('button',{name:/^A pagar/});if(await d.getAttribute('aria-expanded')==='false')await d.click();
   await aside.getByRole('button',{name:new RegExp('^'+nome)}).click();await page.waitForTimeout(350);
  };
  // Fornecedores e lançamentos ficam recolhidos dentro do Extrato conciliação.
  const secao=async nome=>{await page.locator('main summary').filter({hasText:nome}).click();await page.waitForTimeout(350)};
  const conferir=async(tela)=>{
   const r=await page.evaluate(celular=>{
    const visivel=e=>{const b=e.getBoundingClientRect();return b.width>0&&b.height>0};
    const baixos=celular?[...document.querySelectorAll('main :is(button,select,input:not([type=checkbox],[type=radio],[type=file])), main label.marcar')].filter(e=>visivel(e)&&!e.matches('.pequeno,.leve,.ajuda')&&e.getBoundingClientRect().height<35.5).map(e=>(e.textContent||e.getAttribute('aria-label')||e.tagName).slice(0,30)+' '+Math.round(e.getBoundingClientRect().height)):[];
    return {sobra:document.documentElement.scrollWidth-innerWidth,baixos};
   },width<=720);
   const label=tela+' '+width;
   if(r.sobra>1)problemas.push(label+' rolagem lateral +'+r.sobra);
   if(r.baixos.length)problemas.push(label+' alvo baixo: '+r.baixos.slice(0,4).join(' | '));
   if(shots)await page.screenshot({path:shots+'/'+width+'-'+tela.replaceAll(' ','_')+'.png',fullPage:true});
  };
  await ir('Extrato');await page.getByText('Condomínio Modelo').first().waitFor();await conferir('Extrato');
  await page.getByRole('checkbox',{name:/^Marcar PIX ENVIADO|^Marcar .*Fornecedor/i}).first().check();await conferir('Extrato marcado');
  await page.getByRole('button',{name:'Desmarcar',exact:true}).click();await page.getByRole('button',{name:'Marcar as prontas',exact:true}).click();
  await page.getByRole('button',{name:/^Lançar \d+ no Auvo$/}).click();await page.getByRole('button',{name:'Confirmar lançamento',exact:true}).waitFor();await conferir('Extrato lancar');await page.getByRole('button',{name:'Voltar',exact:true}).click();
  assert.equal(await page.getByText('somente leitura').count(),0,'envio liberado não é somente leitura');await secao('Classificar por fornecedor');await conferir('Classificar por fornecedor');await secao('Classificar por fornecedor');
  await secao('Lançar e consultar movimentações');await page.locator('table.lancamentos tbody tr').first().waitFor();await conferir('Lancamentos');
  await page.getByRole('button',{name:'Resolver',exact:true}).click();await conferir('Lancamentos resolver');
  await ir('Categorias e regras');await conferir('Categorias');
  await page.getByRole('button',{name:/^Editar /}).first().click();await conferir('Categorias editar');
  await ir('Ajustes');await conferir('Ajustes');
  console.log(width+'×'+height+' percorrido');await context.close();
 }
}finally{await browser.close()}
assert.deepEqual(problemas,[],'\n'+problemas.join('\n'));
console.log('PASS: financeiro');
