// EPI ponta a ponta com dados fictícios. A rede é imitada, mas as respostas saem de um Postgres em memória (PGlite)
// com a estrutura e a migração 076: as regras, o RLS e as funções são as de verdade.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {abrirTela} from './_menu.mjs';
import {montarBanco} from '../scripts/banco-isolado.mjs';

const host='https://pcm-browser-test.invalid',pasta='browser-results/';fs.mkdirSync(pasta,{recursive:true});
const cab={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const gestor={id:'0000000a-0000-4000-8000-000000000003',nome:'Gestora Fictícia',papel:'admin',email:'gestor@fixture.invalid'};
const tecnico={id:'11111111-1111-4111-8111-111111111111',nome:'Técnico fictício com nome bastante comprido da Silva',papel:'technician',email:'tecnico@fixture.invalid'};
const TABELAS=['epi_requests','profiles','safety_records','safety_files','pcm_epi_catalog','pcm_epi_units','pcm_epi_balances','pcm_epi_returns','pcm_epi_movements'];
const nomeSeguro=s=>{assert.match(s,/^[a-z_][a-z0-9_]*$/i);return s};

async function novoBanco(){
 const db=await montarBanco();
 if(!(await db.query("select to_regclass('public.epi_requests') r")).rows[0].r)await db.exec(fs.readFileSync('docs/sql/064-epi-solicitacoes.sql','utf8'));
 await db.exec(fs.readFileSync('docs/sql/076-epi-gestao.sql','utf8'));
 await db.exec('set session_replication_role=replica');
 for(const p of [gestor,tecnico]){
  await db.query('insert into auth.users(id) values($1)',[p.id]);
  await db.query('insert into public.profiles(id,name,role,active,created_at,must_change_password) values($1,$2,$3,true,now(),false)',[p.id,p.nome,p.papel]);
 }
 await db.exec('set session_replication_role=origin');
 // Uma conexão só: as consultas entram em fila para o papel e o usuário não se misturarem.
 let fila=Promise.resolve();
 const como=(uid,sql,params=[])=>{const r=fila.then(async()=>{await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role authenticated`);try{return (await db.query(sql,params)).rows}finally{await db.exec('reset role')}});fila=r.catch(()=>{});return r};
 return {db,como};
}
function consulta(tabela,url){
 const cols=url.searchParams.get('select')??'*',onde=[],params=[];
 const lista=v=>v.slice(1,-1).split(',').map(x=>x.replace(/^"|"$/g,''));
 for(const [k,v] of url.searchParams){
  if(['select','order','offset','limit','columns'].includes(k))continue;
  const c=nomeSeguro(k);
  if(v.startsWith('eq.')){params.push(v.slice(3));onde.push(`${c}::text=$${params.length}`)}
  else if(v.startsWith('in.')){onde.push(`${c}::text in (${lista(v.slice(3)).map(x=>{params.push(x);return '$'+params.length}).join()})`)}
  else if(v.startsWith('not.in.')){onde.push(`${c}::text not in (${lista(v.slice(7)).map(x=>{params.push(x);return '$'+params.length}).join()})`)}
  else if(v==='is.null')onde.push(c+' is null');
  else throw Error('filtro não previsto: '+k+'='+v);
 }
 const ordem=(url.searchParams.get('order')??'').split(',').filter(Boolean).map(o=>{const [c,d]=o.split('.');return nomeSeguro(c)+(d==='desc'?' desc':'')}).join();
 const colunas=cols==='*'?'*':cols.split(',').map(nomeSeguro).join();
 return [`select coalesce(json_agg(t),'[]'::json) v from (select ${colunas} from public.${tabela}${onde.length?' where '+onde.join(' and '):''}${ordem?' order by '+ordem:''} limit ${Number(url.searchParams.get('limit')??1000)} offset ${Number(url.searchParams.get('offset')??0)}) t`,params];
}
async function funcao({como},uid,nome,args){
 const tipos=(await como(uid,"select proargnames n, array(select format_type(x,null) from unnest(proargtypes) x) t from pg_proc where proname=$1 and pronamespace='public'::regnamespace",[nome]))[0];
 if(!tipos)return {status:404,corpo:{code:'PGRST202',message:'sem a função'}};
 const chaves=Object.keys(args??{}),params=chaves.map(k=>tipos.t[tipos.n.indexOf(k)]==='jsonb'?JSON.stringify(args[k]):args[k]);
 const r=await como(uid,`select to_json(public.${nomeSeguro(nome)}(${chaves.map((k,i)=>nomeSeguro(k)+'=>$'+(i+1)).join()})) v`,params).catch(async e=>{if(/to_json|type void/.test(e.message)){await como(uid,`select public.${nome}(${chaves.map((k,i)=>k+'=>$'+(i+1)).join()})`,params);return [{v:null}]}throw e});
 return {status:200,corpo:r[0].v};
}

const browser=await chromium.launch({headless:true,env:{...process.env,LC_ALL:'C.UTF-8'},executablePath:process.env.CHROME||undefined});
async function entrar(banco,pessoa,viewport){
 const context=await browser.newContext({viewport,serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo',acceptDownloads:true}),page=await context.newPage(),erros=[],falhas=[];
 page.on('pageerror',e=>erros.push(e.message));
 const agora=Math.floor(Date.now()/1000),b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 const user={id:pessoa.id,aud:'authenticated',role:'authenticated',email:pessoa.email,app_metadata:{},user_metadata:{},created_at:new Date().toISOString()};
 const auth={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:user.id,exp:agora+3600})+'.x',refresh_token:'x',expires_in:3600,expires_at:agora+3600,token_type:'bearer',user};
 await page.route(host+'/**',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname,fim=p.split('/').at(-1);let v=[],status=200;
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cab});
  try{
   if(p.endsWith('/token'))v=auth;else if(p.endsWith('/auth/v1/user'))v=user;
   else if(p.includes('/rest/v1/rpc/')){
    if(fim.startsWith('pcm_epi_'))({status,corpo:v}=await funcao(banco,pessoa.id,fim,req.postDataJSON()));
    else if(fim.endsWith('_tenho_acesso'))v=false;
    else if(fim==='pcm_management_snapshot'){status=500;v={message:'fora deste teste'}}
   }else if(p.includes('/storage/v1/object/sign/pcm-epi/'))v={signedURL:'/object/pcm-epi/foto.jpg?token=x'};
   else if(p.includes('/storage/v1/object/pcm-epi/')&&req.method()==='POST'){await banco.como(pessoa.id,"insert into storage.objects(bucket_id,name) values('pcm-epi',$1)",[decodeURIComponent(p.split('/pcm-epi/')[1])]);v={Key:'ok'}}
   else if(p.startsWith('/rest/v1/')&&TABELAS.includes(fim)){
    assert.ok(['GET','HEAD'].includes(req.method()),'gravação direta: '+req.method()+' '+fim);
    v=(await banco.como(pessoa.id,...consulta(fim,url)))[0].v;
   }
  }catch(e){status=400;v={code:e.code,message:e.message};falhas.push(fim+': '+e.message)}
  if(Array.isArray(v)&&req.headers().accept?.includes('vnd.pgrst.object'))v=v[0]??null;
  await route.fulfill({status,headers:cab,body:JSON.stringify(v)});
 });
 await page.goto(process.env.PCM_URL??'http://127.0.0.1:4173/');
 await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
 return {page,context,erros,falhas};
}
const foto=async(page,nome)=>{const [w,v]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(w<=v+1,nome+' passou da largura: '+w);await page.screenshot({path:pasta+nome+'.png',fullPage:true})};
async function assinar(page){
 const d=page.getByRole('dialog',{name:'Assinatura em tela cheia'});await d.waitFor();
 const ok=d.getByRole('button',{name:'Confirmar recebimento'});assert.equal(await ok.isDisabled(),true);
 const pad=await d.getByLabel('Área de assinatura').boundingBox();assert.ok(pad);
 await page.mouse.move(pad.x+pad.width*.35,pad.y+pad.height*.3);await page.mouse.down();
 for(const [x,y] of [[.45,.6],[.55,.35],[.65,.65]])await page.mouse.move(pad.x+pad.width*x,pad.y+pad.height*y,{steps:5});
 await page.mouse.up();await ok.click();await d.waitFor({state:'detached'});
}
const baixarPdf=async(page,botao,nome)=>{const [pdf]=await Promise.all([page.waitForEvent('download'),botao.click()]);await pdf.saveAs(pasta+nome);assert.equal(fs.readFileSync(pasta+nome).subarray(0,4).toString(),'%PDF',nome)};

for(const [tamanho,viewport] of [['computador',{width:1440,height:900}],['celular',{width:360,height:780}]]){
 const banco=await novoBanco();
 const g=await entrar(banco,gestor,viewport),gp=g.page;
 await abrirTela(gp,'EPIs','Segurança e patrimônio');
 const tela=gp.getByRole('region',{name:'Gestão de EPI'}),abas=tela.getByRole('group',{name:'Áreas de EPI'});
 const aba=n=>abas.getByRole('button',{name:new RegExp('^'+n)}).click();
 await tela.getByRole('region',{name:'Solicitações em aberto'}).waitFor();
 await foto(gp,'epi-visao-'+tamanho);
 // A) Entrega direta, vários itens numa operação.
 await tela.getByRole('button',{name:'+ Nova entrega de EPI'}).click();
 const form=tela.getByRole('form',{name:'Nova entrega de EPI'});
 await form.getByLabel('Colaborador').selectOption(tecnico.id);
 const item=n=>form.getByRole('group',{name:new RegExp('^EPI '+n)});
 await item(1).getByLabel(/^EPI/).selectOption({label:'Capacete de segurança'});
 await item(1).getByLabel(/^CA/).fill('31469');await item(1).getByLabel('Observação').fill('Entrega fictícia');
 await form.getByRole('button',{name:'+ Adicionar outro EPI'}).click();
 await item(2).getByLabel(/^EPI/).selectOption({label:'Cinto paraquedista'});
 await item(2).getByLabel(/^CA/).fill('35502');await item(2).getByLabel('Identificação individual').fill('cin-001');
 // Cadastro na própria tela: o nome novo passa a aparecer na lista.
 await form.getByLabel('Cadastrar novo EPI na lista').fill('Colete fictício');await form.getByRole('button',{name:'Cadastrar EPI'}).click();
 await tela.getByText('EPI cadastrado na lista.').waitFor();
 await item(1).getByLabel(/^EPI/).locator('option',{hasText:'Colete fictício'}).waitFor({state:'attached'});
 await foto(gp,'epi-nova-entrega-'+tamanho);
 await form.getByRole('button',{name:'ENVIAR PARA CONFIRMAÇÃO DE RECEBIMENTO'}).click();
 await tela.getByText('2 entregas enviadas para confirmação de recebimento.').waitFor();
 await foto(gp,'epi-aguardando-'+tamanho);

 // Colaborador: aviso no início, assina um, informa divergência no outro (recebimento parcial).
 const t=await entrar(banco,tecnico,viewport),tp=t.page;
 await tp.getByRole('button',{name:/2 EPIs aguardam sua confirmação/}).click();
 const meu=tp.getByRole('region',{name:'Equipamentos de proteção individual'});
 await foto(tp,'epi-marcar-recebimento-'+tamanho);
 await meu.getByRole('article',{name:'Capacete de segurança'}).getByRole('button',{name:'Assinar recebimento'}).click();
 await assinar(tp);await meu.getByText('Recebimento assinado e registrado.').waitFor();
 const cinto=meu.getByRole('article',{name:'Cinto paraquedista'});
 await cinto.getByRole('button',{name:/Não recebi/}).click();
 await cinto.getByLabel('O que está errado? (obrigatório)').fill('O cinto ainda não chegou');
 await cinto.getByRole('button',{name:'Enviar divergência'}).click();await meu.getByText('Divergência enviada à gestão.').waitFor();
 // Gestor vê a justificativa e reenvia; o colaborador assina.
 await tela.getByRole('button',{name:'Atualizar'}).click();
 await tela.getByText('Divergência: O cinto ainda não chegou').waitFor();
 await tela.getByRole('button',{name:'Reenviar para confirmação'}).click();await tela.getByText('Entrega reenviada para confirmação.').waitFor();
 await tp.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await meu.getByRole('article',{name:'Cinto paraquedista'}).getByRole('button',{name:'Assinar recebimento'}).click();await assinar(tp);
 await meu.getByRole('button',{name:/Marcar recebimento/}).getByText('0 para assinar').waitFor();
 assert.equal(await meu.getByRole('button',{name:'Baixar ficha de EPI'}).count(),0);
 // C) Devolução com foto.
 await meu.getByRole('button',{name:/Meus EPIs/}).click();
 const meuCinto=meu.getByRole('article',{name:'Cinto paraquedista'});
 await meuCinto.getByRole('button',{name:'Devolver EPI'}).click();
 const dev=meu.getByRole('form',{name:'Devolver Cinto paraquedista'});
 await dev.getByLabel('Condição').selectOption('desgaste');await dev.getByLabel('Motivo').fill('Troca programada');
 await dev.getByLabel('Foto (opcional)').setInputFiles({name:'cinto.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')});
 await foto(tp,'epi-devolver-'+tamanho);
 await dev.getByRole('button',{name:'Enviar devolução'}).click();await meuCinto.locator('.epi-status').getByText('Devolução pendente').waitFor();
 assert.equal(await meuCinto.getByRole('button',{name:'Devolver EPI'}).count(),0,'sem pedido duplicado');

 // D) Gestor confirma: destino inspeção, nunca direto para disponível.
 await tela.getByRole('button',{name:'Atualizar'}).click();await aba('Visão geral');
 await tela.getByRole('button',{name:'Devoluções aguardando confirmação: 1. Abrir'}).click();
 const pend=tela.getByRole('article',{name:/^Cinto paraquedista/});
 await pend.getByRole('button',{name:'Ver foto'}).click();await pend.getByRole('link',{name:'Abrir foto'}).waitFor();
 await pend.getByRole('button',{name:'Confirmar recebimento físico'}).click();
 assert.equal(await pend.getByLabel('Destino').locator('option[value=available]').count(),0,'exige inspeção');
 await foto(gp,'epi-devolucao-'+tamanho);
 await pend.getByRole('button',{name:'Registrar recebimento físico'}).click();await tela.getByText('Devolução confirmada.').waitFor();
 // E) Estoque, unidade e liberação.
 await aba('Visão geral');await tela.getByRole('button',{name:'Aguardando inspeção: 1. Abrir'}).click();
 await tela.getByLabel('Buscar unidade').fill('cin-001');
 const unidade=tela.getByRole('article',{name:'Unidade CIN-001'});
 await unidade.getByRole('button',{name:'Histórico completo'}).click();await unidade.getByText('Devolução confirmada',{exact:false}).first().waitFor();
 await unidade.getByRole('button',{name:'Ver assinatura'}).click();await unidade.getByText('Integridade conferida',{exact:false}).waitFor();
 await foto(gp,'epi-unidade-'+tamanho);
 await tela.getByRole('article',{name:'Estoque de Cinto paraquedista'}).getByRole('button',{name:/liberar/}).click();
 const mov=tela.getByRole('form',{name:'Mudar situação'});
 await mov.getByLabel(/^De/).selectOption('inspection');await mov.getByLabel(/^Unidade/).selectOption({label:'CIN-001'});
 await mov.getByLabel(/^Para/).selectOption('available');await mov.getByLabel('Justificativa').fill('Inspeção concluída');
 await mov.getByRole('button',{name:'Registrar'}).click();await tela.getByText('Movimentação registrada.').waitFor();
 // Entrada de estoque por quantidade.
 await tela.getByLabel(/^Situação/).selectOption('');
 await tela.getByRole('button',{name:'+ Entrada no estoque'}).click();
 const entrada=tela.getByRole('form',{name:'Entrada no estoque'});
 await entrada.getByLabel('Tipo de EPI').selectOption({label:'Manguito'});await entrada.getByLabel('Quantidade').fill('4');
 await entrada.getByRole('button',{name:'Registrar'}).click();await tela.getByText('Entrada registrada.').waitFor();
 await foto(gp,'epi-estoque-'+tamanho);
 await aba('EPIs com funcionários');await tela.getByText(tecnico.nome).waitFor();await foto(gp,'epi-com-funcionarios-'+tamanho);
 await aba('Histórico');
 const [csv]=await Promise.all([gp.waitForEvent('download'),tela.getByRole('button',{name:'Baixar relatório (CSV)'}).click()]);assert.equal(csv.suggestedFilename(),'historico-epi.csv');
 await foto(gp,'epi-historico-'+tamanho);
 await aba('EPIs cadastrados');
 await tela.getByRole('button',{name:'+ Novo EPI'}).click();
 const cad=tela.getByRole('form',{name:'Cadastro de EPI'});
 await cad.getByLabel('Nome').fill('Joelheira fictícia');await cad.getByLabel('Categoria').fill('Membros inferiores');await cad.getByRole('button',{name:'Salvar'}).click();
 const joelheira=tela.getByRole('article',{name:'Joelheira fictícia'});
 gp.once('dialog',d=>d.accept());await joelheira.getByRole('button',{name:'Apagar'}).click();await joelheira.waitFor({state:'detached'});
 await tela.getByLabel('Ver apagados').check();await joelheira.getByRole('button',{name:'Restaurar'}).waitFor();await tela.getByLabel('Ver apagados').uncheck();
 await foto(gp,'epi-catalogo-'+tamanho);
 await aba('Fichas de EPI');
 const ficha=tela.getByRole('article',{name:'Ficha de '+tecnico.nome});
 await baixarPdf(gp,ficha.getByRole('button',{name:'Baixar ficha de EPI'}),'ficha-epi-gestao-'+tamanho+'.pdf');
 await baixarPdf(gp,ficha.getByRole('button',{name:'Relatório de devoluções (PDF)'}),'devolucoes-epi-'+tamanho+'.pdf');
 await foto(gp,'epi-fichas-'+tamanho);
 // Solicitação do colaborador continua valendo e é atendida pela mesma tela.
 await meu.getByRole('button',{name:/Solicitar EPI/}).click();
 await meu.getByRole('checkbox',{name:'Luva de vaqueta'}).check();
 await meu.getByRole('button',{name:'Enviar solicitação'}).click();await meu.getByText('Solicitação enviada à gestão.').waitFor();
 await foto(tp,'epi-solicitar-'+tamanho);
 await tela.getByRole('button',{name:'Atualizar'}).click();await aba('Solicitações');
 await tela.getByRole('article',{name:/^Luva de vaqueta/}).getByRole('button',{name:'Entregar'}).click();
 await item(1).getByLabel(/^CA/).fill('123');
 await form.getByRole('button',{name:'ENVIAR PARA CONFIRMAÇÃO DE RECEBIMENTO'}).click();await tela.getByText('Entrega enviada para confirmação de recebimento.').waitFor();
 const pedidos=(await banco.como(gestor.id,"select count(*)::int n from public.epi_requests where item='Luva de vaqueta'"))[0].n;
 assert.equal(pedidos,1,'a solicitação foi atendida, sem pendência duplicada');

 // Nova entrega de um EPI que a pessoa já tem: a tela pergunta se descarta o anterior.
 await tela.getByRole('button',{name:'+ Nova entrega de EPI'}).click();
 await form.getByLabel('Colaborador').selectOption(tecnico.id);
 await item(1).getByLabel(/^EPI/).selectOption({label:'Capacete de segurança'});await item(1).getByLabel(/^CA/).fill('31469');
 await item(1).getByLabel('Sim, descartar').check();await foto(gp,'epi-descarte-'+tamanho);
 await form.getByRole('button',{name:'ENVIAR PARA CONFIRMAÇÃO DE RECEBIMENTO'}).click();
 await tela.getByText('Entrega enviada e EPI anterior descartado.').waitFor();
 const [antigo]=await banco.como(gestor.id,"select returned_qty,quantity from public.epi_requests where item='Capacete de segurança' and status='received'");
 assert.equal(antigo.returned_qty,antigo.quantity,'o capacete antigo saiu');
 await tp.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await meu.getByRole('button',{name:/Marcar recebimento/}).click();
 await meu.getByRole('article',{name:'Capacete de segurança'}).getByRole('button',{name:'Assinar recebimento'}).click();await assinar(tp);
 await tela.getByRole('button',{name:'Atualizar'}).click();

 // Baixa pela gestão, sem pedido do colaborador: perda do capacete.
 await aba('EPIs com funcionários');await tela.getByText(tecnico.nome).click();
 const capacete=tela.getByRole('article',{name:/^Capacete de segurança/});
 await capacete.getByRole('button',{name:'Registrar perda'}).click();
 await capacete.getByLabel('Justificativa').fill('Perdido em obra fictícia');await foto(gp,'epi-perda-'+tamanho);
 await capacete.getByRole('button',{name:'Confirmar perda'}).click();await tela.getByText('Perda registrada.').waitFor();
 for(const x of [g,t]){assert.deepEqual(x.erros,[]);assert.deepEqual(x.falhas,[]);await x.context.close()}
 await banco.db.close();
}
await browser.close();console.log('PASS: EPI — entrega, assinatura, devolução, estoque e fichas');
