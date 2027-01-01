// Percorre Vendas > Propostas no navegador contra o SQL real, em um Postgres em memória. A IA e o portal são de mentira.
import {chromium} from 'playwright';
import {abrirMenu,abrirModulo} from './_menu.mjs';
import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid',ia='https://ai.example.com',pasta='browser-results/',uid='0000000a-0000-4000-8000-000000000003';
const cab={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create schema auth;grant usage on schema auth to authenticated;create function auth.uid() returns uuid language sql stable as $$select '${uid}'::uuid$$;
 create table auth.users(id uuid primary key);insert into auth.users values('${uid}');create table public.profiles(id uuid primary key,name text,role text,active boolean);insert into public.profiles values('${uid}','Alex','admin',true);
 create schema storage;create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid,bucket_id text,name text);
 create schema cron;create function cron.schedule(a text,b text,c text) returns bigint language sql as $$select 1::bigint$$;create schema vendas_privado;grant usage on schema vendas_privado to authenticated;
 create function vendas_privado.autorizado() returns boolean language sql stable as $$select true$$;`);
await db.exec(fs.readFileSync(new URL('../docs/sql/vendas-propostas.sql',import.meta.url),'utf8'));
await db.exec(fs.readFileSync(new URL('../docs/sql/vendas-modelos.sql',import.meta.url),'utf8'));
await db.exec(fs.readFileSync(new URL('../docs/sql/vendas-clientes-cpf.sql',import.meta.url),'utf8'));
await db.exec(`insert into move_clients(legal_name,trade_name,address) values('JOSÉ TESTE DA SILVA','José Teste da Silva','{"raw":"Rua Bela, 10, Ipatinga - MG","city":"Ipatinga","uf":"MG"}')`);
await db.exec(`insert into move_clients(legal_name,trade_name,cnpj,address,contacts) values('CONSTRUTORA EXEMPLO LTDA','Construtora Exemplo','11222333000181','{"city":"Ipatinga","uf":"MG"}','[{"name":"Ana"}]');
 insert into move_service_catalog(name,description,unit_price) values('Laudo de SPDA','Medir aterramento.',1200);update move_settings set next_number=84;set role authenticated;`);
/** O pouco do PostgREST que a página usa. */
async function rest(u,m,corpo){
 const alvo=u.pathname.split('/rest/v1/')[1],p=[];
 if(alvo.startsWith('rpc/')){const nome=alvo.slice(4),args=Object.entries(corpo??{});const r=await db.query(`select to_jsonb(x) v from ${nome}(${args.map(([k],i)=>`${k}=>$${i+1}`)}) x`,args.map(([,v])=>typeof v==='object'?JSON.stringify(v):v));return r.rows[0].v}
 const onde=[...u.searchParams].filter(([k])=>!['select','order','limit','offset'].includes(k)).map(([k,v])=>{const [op,...x]=v.split('.');if(op==='is')return `${k} is null`;if(op==='in')return `${k} in (${x.join('.').slice(1,-1).split(',').map(y=>`'${y}'`)})`;return `${k}='${x.join('.').replaceAll("'","''")}'`}).join(' and ')||'true';
 if(m==='GET')return (await db.query(`select to_jsonb(t) v from ${alvo} t where ${onde} order by id limit 100 offset ${u.searchParams.get('offset')??0}`,p)).rows.map(r=>r.v);
 if(m==='DELETE')return (await db.query(`delete from ${alvo} t where ${onde} returning to_jsonb(t) v`,p)).rows.map(r=>r.v);
 const k=Object.keys(corpo),v=k.map(c=>{const x=corpo[c];p.push(x!==null&&typeof x==='object'?JSON.stringify(x):x);return '$'+p.length});
 return (await db.query(m==='POST'?`insert into ${alvo} as t (${k}) values (${v}) returning to_jsonb(t) v`:`update ${alvo} t set ${k.map((c,i)=>c+'='+v[i])} where ${onde} returning to_jsonb(t) v`,p)).rows.map(r=>r.v);
}
const browser=await chromium.launch({headless:true}),pedidosIA=[];const anotados=[];
async function entrar(viewport,escala=1){
 const context=await browser.newContext({viewport,deviceScaleFactor:escala,serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo',acceptDownloads:true}),page=await context.newPage(),erros=[];
 page.on('pageerror',e=>erros.push(e.message));page.on('dialog',d=>void d.accept());
 const user={id:uid,aud:'authenticated',role:'authenticated',email:'x@fixture.invalid',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()},s=Math.floor(Date.now()/1000),b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 const auth={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:uid,exp:s+3600})+'.x',refresh_token:'x',expires_in:3600,expires_at:s+3600,token_type:'bearer',user};
 await context.route(host+'/**',async route=>{
  const req=route.request(),u=new URL(req.url()),m=req.method(),fim=u.pathname.split('/').at(-1);let v=[],status=200;
  if(m==='OPTIONS')return route.fulfill({status:204,headers:cab});
  if(fim==='token')v=auth;else if(u.pathname.endsWith('/auth/v1/user'))v=user;else if(fim==='profiles')v={id:uid,name:'Alex',role:'admin',active:true};
  else if(fim==='vendas_tenho_acesso')v=true;else if(fim==='vendas_ajustes')v={raio_km:300,servicos_ocultos:[]};
  else if(fim==='pcm_log_document_send'){anotados.push(req.postDataJSON());v=null}else if(fim==='pcm_document_sends')v=anotados.length?[{sent_at:'2026-12-27T13:00:00Z',sent_by:'Alex'}]:[];
  else if(fim.startsWith('move_'))try{if(m==='GET'&&fim==='move_equipment_models')await new Promise(r=>setTimeout(r,300)); // resposta lenta: trocar de aba antes dela não pode deixar a lista vazia
   v=await rest(u,m,req.postDataJSON())}catch(e){status=400;v={message:e.message}}
  await route.fulfill({status,headers:cab,body:JSON.stringify(v)}).catch(()=>{});
 });
 await context.route(ia+'/**',async route=>{if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cab});const c=route.request().postDataJSON();pedidosIA.push(c);
  // Redação de mentira: "ok" no começo mostra que o texto passou pela IA; "quebra" simula um texto que o servidor recusou.
  const escrito=x=>({id:x.id,text:x.text.includes('quebra')?x.text:'Ok '+x.text}),kept=(c.fields??c.proposal.details).filter(x=>x.text.includes('quebra')).map(x=>x.id);
  await route.fulfill({headers:cab,body:JSON.stringify(c.mode==='revise_fields'?{sucesso:true,modelo:'x',fields:c.fields.map(escrito),kept}:{sucesso:true,modelo:'x',review:{title:c.proposal.title.includes('MRL')?'Fornecimento de elevador Acme MRL 450':'Laudo de SPDA do canteiro',objective:c.proposal.title.includes('MRL')?'Fornecer elevador de passageiros sem casa de máquinas.':'Avaliar o sistema de proteção.',stages:'',exclusions:'',norms:'',services:c.proposal.services.map((x,index)=>({index,name:x.name,desc:'- Medição do aterramento\n- Inspeção dos captores'})),details:c.proposal.details.map(escrito),kept,normSuggestions:[],warnings:['Confirmar exclusões.']}})})});
 await page.goto(process.env.PCM_URL??'http://127.0.0.1:4173/');
 await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await abrirModulo(page,'Vendas');
 const abrir=async nome=>{await abrirMenu(page);await page.getByRole('navigation',{name:'Menu de Vendas'}).getByRole('button',{name:nome}).click()};
 await abrir('Propostas');const q=page.frameLocator('iframe[title=Propostas]');await q.getByRole('heading',{name:'Minhas propostas'}).waitFor();
 return {context,page,q,abrir,erros};
}
const foto=async(page,nome)=>{const w=await page.evaluate(()=>[document.documentElement,document.querySelector('iframe').contentDocument.documentElement].map(e=>[e.scrollWidth,e.clientWidth]));for(const [a,b] of w)assert.ok(a<=b+1,nome+' passou da largura: '+w);await page.screenshot({path:pasta+nome+'.png'})};
// "+ Nova proposta" é destaque pedido: pode ser maior que os botões compactos.
const TAMANHOS=[[360,800],[390,844],[430,932],[768,1024],[1024,768],[1366,768],[1920,1080]];
/** Em cada resolução: sem rolagem lateral, toque de 40px ou mais no celular e botões compactos no computador. */
async function medir(page,nome){const antes=page.viewportSize();
  // Fonte de sistema larga (a do Linux do CI): se cabe com ela, cabe nas dos celulares.
  for(const f of page.frames())await f.addStyleTag({content:'body,button,input,select,textarea{font-family:"DejaVu Sans",sans-serif!important}'}).catch(()=>{});
 for(const [width,height] of TAMANHOS){await page.setViewportSize({width,height});await page.waitForTimeout(150);
  const r=await page.evaluate(cel=>{const docs=[document,...[...document.querySelectorAll('iframe')].filter(f=>f.offsetParent).map(f=>f.contentDocument)];const largura=docs.map(d=>d.documentElement.scrollWidth-d.documentElement.clientWidth),ruins=[];
   for(const e of docs.at(-1).querySelectorAll('button')){const b=e.getBoundingClientRect();if(!b.width||!b.height||e.closest('.cartoes,[hidden]')||e.querySelector('div,span+b,b'))continue;if(docs.at(-1).documentElement.clientWidth<=720&&docs.length>1||cel?b.height<40:b.height>(e.textContent.trim()==='+ Nova proposta'?48:34))ruins.push((e.textContent||e.name||e.tagName).trim().slice(0,30)+' '+Math.round(b.height))}
   return {largura,ruins}},width<=720);
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+nome+'-'+width+'.png'});
  const quem=r.largura.every(x=>x<=1)?[]:await page.evaluate(()=>{const d=[...document.querySelectorAll('iframe')].filter(f=>f.offsetParent).map(f=>f.contentDocument).at(-1)??document;return [...d.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>d.documentElement.clientWidth+1).map(e=>e.tagName+'.'+e.className+' '+Math.round(e.getBoundingClientRect().right)).slice(0,12)});assert.ok(r.largura.every(x=>x<=1),nome+' '+width+' passou da largura: '+r.largura+' '+quem);assert.deepEqual(r.ruins,[],nome+' '+width)}
 await page.setViewportSize(antes)}
const um=async sql=>Object.values((await db.query(sql)).rows[0]??{})[0];
const esperar=async(sql,valor)=>{for(let i=0;i<40;i++){if(String(await um(sql))===String(valor))return;await new Promise(r=>setTimeout(r,100))}assert.equal(String(await um(sql)),String(valor),sql)};
fs.mkdirSync(pasta,{recursive:true});
try{
 const {context,page,q,abrir,erros}=await entrar({width:1440,height:900});
 await q.getByRole('button',{name:'Nova proposta'}).click();
 await q.getByLabel('Cliente',{exact:true}).fill('constr');await q.getByRole('option').first().click();
 await q.locator('[data-key=title]').fill('laudo spda');await q.locator('[data-k=name]').fill('laudo');await q.locator('[data-k=desc]').fill('medir');await q.locator('[data-k=price]').fill('1200');
 await foto(page,'propostas-dados');await medir(page,'propostas-dados');
 // Ir a outra tela de Vendas não perde nada; sair de Vendas grava o que estava na espera.
 await abrir('Início');await page.getByRole('button',{name:/^Negócios em aberto/}).click();await abrir('Propostas');assert.equal(await q.locator('[data-key=title]').inputValue(),'laudo spda');
 await q.locator('[data-key=title]').fill('laudo spda 2');await abrirModulo(page,'Manutenção');await esperar('select title from move_proposals','laudo spda 2');
 await abrirModulo(page,'Vendas');await abrir('Propostas');
 await q.getByRole('button',{name:'Continuar'}).click();await q.getByRole('button',{name:/Gerar proposta com IA/}).click();await q.getByRole('heading',{name:'Revisão do conteúdo'}).waitFor();
 assert.ok(!JSON.stringify(pedidosIA).match(/11222333|1200|Exemplo/),'cadastro e preço não vão para a IA');
 await q.getByRole('button',{name:/3\. Prévia/}).click();await q.locator('.paper').first().waitFor();assert.ok(!(await q.locator('.paper').allInnerTexts()).join(' ').includes('Observação sobre o pagamento'),'sem observação, a linha não sai');await foto(page,'propostas-previa');await medir(page,'propostas-previa');
 await page.evaluate(()=>{const n=document.querySelector('iframe').contentWindow.navigator;n.canShare=()=>true;n.share=async d=>{window.enviados=(window.enviados??[]).concat(d.files.map(f=>[f.name,f.type,f.size>1000]))}});
 await q.getByRole('button',{name:/Concluir|Aprovar/}).first().click();await esperar('select number_seq from move_proposals',84);
 const baixa=page.waitForEvent('download');await q.getByRole('button',{name:'Baixar PDF'}).click();const arq=await baixa;assert.match(arq.suggestedFilename(),/^Proposta - \p{L}+( \p{L}+)? - 084-\d{4}\.pdf$/u);
 await q.getByRole('button',{name:'Enviar PDF'}).click();await q.getByText('PDF entregue ao aplicativo escolhido',{exact:false}).waitFor();
 await q.getByText('PDF enviado ao compartilhamento em',{exact:false}).waitFor();assert.equal(anotados.length,1);assert.equal(anotados[0].p_kind,'proposta');assert.match(anotados[0].p_ref,/^[0-9a-f-]{36}$/);
 assert.deepEqual(await page.evaluate(()=>window.enviados),[[arq.suggestedFilename(),'application/pdf',true]]);
 // Ao imprimir, o navegador usa o título da página: vale o mesmo nome, e depois ele volta ao normal.
 const titulo=await page.evaluate(()=>{const w=document.querySelector('iframe').contentWindow;return new Promise(ok=>{w.print=()=>{const t=document.title;w.dispatchEvent(new Event('afterprint'));ok([t,document.title])};w.emit()})});assert.equal(titulo[0]+'.pdf',arq.suggestedFilename());assert.equal(titulo[1],'Move Gestão');
 await arq.saveAs(pasta+'proposta.pdf');assert.equal(fs.readFileSync(pasta+'proposta.pdf').subarray(0,5).toString(),'%PDF-');
 await q.getByRole('button',{name:'Clientes'}).click();await q.getByText('2 registros encontrados',{exact:false}).waitFor();await medir(page,'propostas-clientes');
 await q.getByRole('button',{name:'Biblioteca',exact:true}).click();await q.getByText('Laudo de SPDA').first().waitFor();await medir(page,'propostas-biblioteca');
 await q.getByRole('button',{name:'Configurações'}).click();await medir(page,'propostas-configuracoes');await q.getByRole('button',{name:'Gerenciar backups'}).click();await q.getByRole('button',{name:'Gerar backup agora'}).click();await q.getByText('2 clientes').waitFor();
 // Formulários que só aparecem a pedido: backups, novo cliente e novo registro da biblioteca.
 await medir(page,'propostas-backups');if(await q.locator('dialog[open]').count())await q.locator('dialog[open]').getByRole('button',{name:'Fechar'}).first().click();
 await q.getByRole('button',{name:'Clientes'}).click();await q.getByRole('button',{name:'＋ Novo cliente'}).click();await medir(page,'propostas-cliente-novo');if(await q.locator('dialog[open]').count())await q.locator('dialog[open]').getByRole('button',{name:'Fechar'}).first().click();
 await q.getByRole('button',{name:'Biblioteca',exact:true}).click();await q.getByRole('button',{name:'＋ Novo registro'}).click();await medir(page,'propostas-biblioteca-novo');if(await q.locator('dialog[open]').count())await q.locator('dialog[open]').getByRole('button',{name:'Fechar'}).first().click();
 // Pessoa física: o CPF completa o cadastro que já existe, sem criar outro; número errado não salva.
 await q.getByRole('button',{name:'Nova proposta'}).click();const doc=q.getByLabel('CPF ou CNPJ'),salvar=q.getByRole('button',{name:'Salvar cliente'});
 await q.getByLabel('Cliente',{exact:true}).fill('josé');await q.getByRole('option').first().click();await q.getByText('sem CPF ou CNPJ').waitFor();assert.equal(await q.locator('[data-key=local]').inputValue(),'Rua Bela, 10, Ipatinga - MG');assert.equal(await salvar.isDisabled(),true);
 await doc.fill('52998224724');await q.getByText('Confira o CPF').waitFor();assert.equal(await salvar.isDisabled(),true);
 await doc.fill('52998224725');await doc.blur();assert.equal(await doc.inputValue(),'529.982.247-25');await foto(page,'propostas-cpf');await medir(page,'propostas-cpf');
 await q.getByRole('button',{name:'Consultar CNPJ'}).click();await q.getByText('A consulta é só para CNPJ').waitFor();
 await salvar.click();await q.getByText('CPF guardado no cadastro').waitFor();
 assert.equal(await um(`select string_agg(cnpj||' '||legal_name,',') from move_clients where trade_name ilike 'josé%'`),'52998224725 José Teste da Silva');
 await q.locator('[data-key=title]').fill('visita');await q.locator('[data-k=name]').fill('Visita');await q.getByRole('button',{name:/Revisar sem IA/}).click();await q.getByRole('button',{name:/3\. Prévia/}).click();
 await q.locator('.paper').first().waitFor();assert.match(await q.locator('.paper').first().innerText(),/CPF: 529\.982\.247-25/);
 // Pessoa física ainda não cadastrada.
 await q.getByRole('button',{name:'Nova proposta'}).click();await q.getByLabel('Cliente',{exact:true}).fill('Maria Teste');await doc.fill('111.444.777-35');await salvar.click();await esperar(`select cnpj from move_clients where trade_name='Maria Teste'`,'11144477735');
 // Venda de elevador: o modelo entra preenchido, os acabamentos são escolhidos e só o preenchido sai no PDF.
 await q.getByRole('button',{name:'Nova proposta'}).click();
 await q.getByLabel('Cliente',{exact:true}).fill('constr');await q.getByRole('option').first().click();await q.locator('[data-key=title]').fill('Acme MRL 450');
 await q.getByRole('button',{name:'＋ Adicionar equipamento'}).click();await q.locator('.lib-pick').first().waitFor();await foto(page,'propostas-modelos');
 await q.getByRole('button',{name:/Acme MRL 450/}).click();await medir(page,'propostas-equipamento');
 assert.equal(await q.locator('[data-k=name]').inputValue(),'Elevador Acme MRL 450');assert.equal(await q.getByLabel('Passageiros',{exact:true}).inputValue(),'6');
 // A área da cabine acompanha passageiros e carga pela NBR 16858-1, até alguém digitar outra.
 const min=q.getByLabel('Área mínima da cabine (m²)'),max=q.getByLabel('Área máxima da cabine (m²)'),areas=async()=>[await min.inputValue(),await max.inputValue()],carga=q.getByLabel('Capacidade (kg)'),pessoas=q.getByLabel('Passageiros',{exact:true}),norma=q.getByLabel('Norma de referência',{exact:true});
 assert.equal(await q.getByLabel('Área da cabine (m²)').isVisible(),false);
 // Tabelas 6 e 7 da norma, com as notas: interpolação, mínimos de 1 e 2 pessoas, acima de 20 pessoas e de 2.500 kg.
 for(const [p,kg,...esperado] of [[1,100,'0,28','0,37'],[2,180,'0,49','0,58'],[8,600,'1,45','1,60'],[10,750,'1,73','1,90'],[7,550,'1,31','1,50'],[20,1600,'3,13','3,56'],[21,2000,'3,25','4,20'],[36,2700,'4,97','5,32'],[6,450,'1,17','1,30']]){await pessoas.fill(String(p));await carga.fill(String(kg));assert.deepEqual(await areas(),esperado,p+' pessoas')}
 await norma.selectOption('ABNT NBR 12892');assert.deepEqual(await areas(),['','']);await norma.selectOption('ABNT NBR 16858-1');
 await max.fill('1,25');await pessoas.fill('8');assert.deepEqual(await areas(),['1,45','1,25']);await max.fill('');await pessoas.fill('6');assert.deepEqual(await areas(),['1,17','1,30']);
 // Rascunhos com a faixa em um campo só passam para os dois; uma área única digitada à mão continua como estava.
 assert.deepEqual(await q.locator('body').evaluate(()=>['1,17 a 1,30','1,25'].map(area=>{const x={norma:'ABNT NBR 16858-1',passageiros:'6',area};startCabinArea(x);return [x.area,x.areaMin,x.areaMax]})),[[null,'1,17','1,30'],['1,25',null,null]].map(l=>l.map(v=>v??undefined)));
 // Cada medida tem o seu campo; o aviso aparece se faltar uma ou se a porta parecer trocada, sem travar a proposta.
 const larguraPorta=q.getByLabel('Largura da porta (mm)'),alturaPorta=q.getByLabel('Altura da porta (mm)'),larguraCaixa=q.getByLabel('Largura da caixa (mm)'),fundoCaixa=q.getByLabel('Profundidade da caixa (mm)');
 await larguraPorta.pressSequentially('2000 x 800');assert.deepEqual([await larguraPorta.inputValue(),await alturaPorta.inputValue()],['2000','800']);await q.getByText('mais larga do que alta').waitFor();
 await larguraCaixa.fill('1720');await q.getByText('Falta a profundidade da caixa.').waitFor();await larguraCaixa.evaluate(e=>{e.scrollIntoView();scrollBy(0,-90)});await foto(page,'propostas-medidas');
 await q.getByRole('button',{name:'Inverter'}).click();assert.deepEqual([await larguraPorta.inputValue(),await alturaPorta.inputValue()],['800','2000']);await fundoCaixa.fill('1800');assert.equal(await q.locator('.measure-warn:visible').count(),0);
 await esperar(`select content#>>'{services,0,equip,specs,vao}' from move_proposals where content->>'title'='Acme MRL 450'`,'800 x 2000');
 assert.deepEqual(await q.locator('body').evaluate(()=>['800x2.000 mm','1720','x 1800','','a definir'].map(v=>measurePair(v))),[['800','2.000'],['1720',''],['','1800'],['',''],['a definir','']]);
 await q.getByLabel('Número de paradas').fill('4');await q.getByLabel('Tipo de porta',{exact:true}).selectOption('Automática, abertura lateral');
 assert.equal(await q.getByLabel('Cor da pintura das portas').isVisible(),false);const portas=q.getByLabel('Acabamento das portas de pavimento',{exact:true});await portas.selectOption('Pintura eletrostática');assert.equal(await q.getByLabel('Andar da porta em inox').isVisible(),false);
 // Uma porta em inox e as outras pintadas: pede o andar e a cor, e a quantidade já vem em 1.
 await portas.selectOption('Inox escovado e pintadas');assert.equal(await q.getByLabel('Quantas portas em inox').inputValue(),'1');await q.getByLabel('Andar da porta em inox').fill('Térreo');await q.getByLabel('Cor da pintura das portas').fill('Cinza');await portas.evaluate(e=>{e.scrollIntoView();scrollBy(0,-160)});await foto(page,'propostas-portas');
 assert.deepEqual(await q.locator('body').evaluate(()=>[{paradas:'4',qtdInox:'1',andarInox:'Térreo'},{paradas:'3',qtdInox:'2',andarInox:'Térreo e 1º andar'},{qtdInox:'1'},{paradas:'2',qtdInox:'2'},{paradas:'4',qtdInox:'1',entradas:'Duas entradas opostas'},{paradas:'4',qtdInox:''}].map(x=>mixedDoors({portaPavimento:'Inox escovado e pintadas',...x}))),['1 em inox escovado (Térreo) e 3 pintadas','2 em inox escovado (Térreo e 1º andar) e 1 pintada','1 em inox escovado e as demais pintadas','2 em inox escovado e as demais pintadas','1 em inox escovado e as demais pintadas','Inox escovado e as demais pintadas']);
 await q.getByLabel('Acabamento dos painéis',{exact:true}).selectOption('Inox escovado');await q.getByLabel('Piso',{exact:true}).selectOption('*');await q.getByLabel('Piso: outro').fill('Porcelanato');
 await q.getByRole('button',{name:'＋ Adicionar característica'}).click();await q.getByLabel('Característica',{exact:true}).fill('Ventilador');await q.getByLabel('Valor da característica').fill('Silencioso');
 // O tipo de cobrança fica nas condições comerciais, já em Avulso; com mais de um item, há um por item.
 const cobranca=q.getByLabel('Tipo de cobrança',{exact:true});assert.equal(await cobranca.inputValue(),'avulso');assert.equal(await q.locator('.service').getByText('Cobrança').count(),0);
 await q.locator('[data-k=price]').fill('100000');await cobranca.selectOption('mensal');assert.match(await q.locator('#tm').innerText(),/100\.000,00/);
 await q.getByRole('button',{name:'＋ Adicionar serviço'}).click();await q.locator('[data-k=name]').nth(1).fill('Garantia estendida');
 assert.equal(await q.getByLabel('Tipo de cobrança: Elevador Acme MRL 450').inputValue(),'mensal','trocar a lista não perde o tipo');
 await q.getByLabel('Tipo de cobrança: Garantia estendida').selectOption('cortesia');assert.equal(await q.locator('[data-k=price]').nth(1).isDisabled(),true);
 await q.locator('#billing').scrollIntoViewIfNeeded();await foto(page,'propostas-cobranca-dois');
 await q.getByRole('button',{name:'Remover',exact:true}).nth(2).click();await cobranca.selectOption('avulso');assert.match(await q.locator('#ta').innerText(),/100\.000,00/);await q.locator('#billing').scrollIntoViewIfNeeded();await foto(page,'propostas-cobranca');
 await q.locator('[data-key=deliveryTime]').fill('120 dias');
 await q.getByLabel('Observação sobre o pagamento').fill('Parcelas todo dia 10.\nReajuste pelo INCC. Conta 12345-6, sinal R$ 2.500,00');await q.locator('#billing').scrollIntoViewIfNeeded();await foto(page,'propostas-observacao');await esperar(`select max(content->>'paymentNote') from move_proposals`,'Parcelas todo dia 10.\nReajuste pelo INCC. Conta 12345-6, sinal R$ 2.500,00');await q.locator('[data-key=guarantee]').fill('quebra 90 dias');await q.locator('[data-key=norms]').fill('nbr 5410 e nr12');
 const linhas=await q.locator('.equip-grid').evaluateAll(gs=>gs.flatMap(g=>{const m={};for(const d of g.children)if(!d.hidden){const c=d.querySelector('select,input').getBoundingClientRect().top;(m[Math.round(d.getBoundingClientRect().top)]??=new Set()).add(Math.round(c))}return Object.values(m).map(s=>s.size)}));assert.ok(linhas.every(n=>n===1),'campos alinhados na mesma linha');
 assert.equal(await q.locator('.equip-extra').evaluate(e=>new Set([...e.children].map(c=>c.getBoundingClientRect().top)).size),1);await q.getByText('Cabine',{exact:true}).evaluate(e=>{e.scrollIntoView();scrollBy(0,-70)});await foto(page,'propostas-cabine');
 await q.getByText('03 / Equipamentos e serviços').scrollIntoViewIfNeeded();await foto(page,'propostas-equipamento');
 await q.getByRole('button',{name:/Gerar proposta com IA/}).click();await q.getByRole('heading',{name:'Revisão do conteúdo'}).waitFor();
 // Tudo o que foi escrito à mão vai para a IA; opções da lista, medidas, contas e valores, não.
 const enviado=JSON.stringify(pedidosIA.at(-1));for(const x of ['Porcelanato','Cinza','INCC','Silencioso','[DADO-1]'])assert.ok(enviado.includes(x),x);assert.ok(!enviado.match(/Inox|12345|2\.500|120 dias|100000/),'lista, conta e valor não vão');
 assert.equal(await q.getByLabel('Observação sobre o pagamento').inputValue(),'Ok Parcelas todo dia 10.\nReajuste pelo INCC. Conta 12345-6, sinal R$ 2.500,00');assert.equal(await q.getByLabel('Referências normativas').inputValue(),'ABNT NBR 5410 e NR-12');
 await q.getByText('1 texto ainda não passou pela IA').waitFor();await q.getByText('mudaria um número').waitFor();await foto(page,'propostas-revisao');
 // O aviso das medidas também aparece na revisão e na prévia.
 await q.getByRole('button',{name:/1\. Dados/}).click();await larguraPorta.fill('2000');await alturaPorta.fill('800');await fundoCaixa.fill('');
 await q.getByRole('button',{name:/3\. Prévia/}).click();await q.getByText('Confira as medidas').waitFor();await q.locator('.paper').first().waitFor();await foto(page,'propostas-medidas-aviso');
 assert.match((await q.locator('.paper').allInnerTexts()).join(' '),/Largura da caixa: 1720 mm/);
 // O formato antigo, gravado em um texto só, abre separado nos dois campos.
 await q.getByRole('button',{name:'Corrigir',exact:true}).click();assert.deepEqual([await larguraPorta.inputValue(),await alturaPorta.inputValue(),await larguraCaixa.inputValue(),await fundoCaixa.inputValue()],['2000','800','1720','']);
 await q.getByRole('button',{name:'Inverter'}).click();await fundoCaixa.fill('1800');
 // Mudar um campo no passo 1 mantém os outros textos revisados, e só o que mudou fica pendente.
 await q.getByRole('button',{name:/1\. Dados/}).click();await q.locator('[data-key=guarantee]').fill('garantia de fabrica');await q.locator('[data-k=price]').fill('155000');await q.getByLabel('Piso: outro').fill('granito preto');
 await q.getByRole('button',{name:'Continuar →'}).click();await q.getByText('2 textos ainda não passaram pela IA').waitFor();assert.match(await q.getByLabel('Observação sobre o pagamento').inputValue(),/^Ok /);assert.equal(await q.locator('[data-r=title]').inputValue(),'Fornecimento de elevador Acme MRL 450');
 await q.getByRole('button',{name:'✦ Revisar com IA'}).click();await q.getByText('Todos os textos passaram pela IA').waitFor();assert.deepEqual(pedidosIA.at(-1).fields.map(f=>f.id),['guarantee','spec:0:piso']);assert.equal(await q.getByLabel('Ficha técnica: Piso').inputValue(),'Ok granito preto');
 // Incluir e tirar um serviço antes do fim também não perde os textos.
 await q.getByRole('button',{name:/1\. Dados/}).click();await q.getByRole('button',{name:'＋ Adicionar serviço'}).click();await q.locator('[data-k=name]').nth(1).fill('extra');await q.getByRole('button',{name:'Remover',exact:true}).last().click();await q.getByRole('button',{name:'Continuar →'}).click();await q.getByText('Todos os textos passaram pela IA').waitFor();
 // A escolha manual continua disponível, sem nada marcado quando tudo já passou.
 await q.getByRole('button',{name:'✦ Aprimorar com IA'}).click();assert.equal(await q.locator('[data-pick]:checked').count(),0);await q.getByRole('button',{name:'Fechar'}).click();
 assert.equal(await q.locator('[data-rk=name]').inputValue(),'Elevador Acme MRL 450');assert.equal(await q.locator('[data-rk=desc]').inputValue(),'');
 // As etapas saem em tabela, uma por linha, sem repetir o número escrito à mão.
 assert.deepEqual(await q.locator('body').evaluate(()=>['1. Projeto\n2. Obra\n- base\n10 - 15 dias\n3) Entrega','- Projeto\n\n• Obra','10 - 15 dias de obra\nEntrega',' '].map(stageRows)),[['Projeto','Obra\n•  base\n10 - 15 dias','Entrega'],['Projeto','Obra'],['10 - 15 dias de obra','Entrega'],[]]);
 await q.getByLabel('Etapas, uma por linha').fill('1. Elaboração de projeto\n2. Fabricação\n3. Entrega técnica');
 await q.getByRole('button',{name:/3\. Prévia/}).click();await q.locator('.paper').first().waitFor();const texto=(await q.locator('.paper').allInnerTexts()).join(' ');
 for(const x of ['1 em inox escovado (Térreo) e 3 pintadas','800 × 2000 mm','1720 × 1800 mm','450 kg','Área mínima da cabine','1,17 m²','Área máxima da cabine','1,30 m²','Ok Cinza','Ok granito preto','Ventilador','Ok garantia de fabrica','155.000,00','www.example.com','Página 1 de','120 dias','CNPJ: 11.222.333/0001-81','Observação sobre o pagamento','Reajuste pelo INCC.','Automática, abertura lateral','ABNT NBR 16858-1'])assert.ok(texto.includes(x),x);assert.ok(!texto.includes('Profundidade do poço'),'em branco não sai');assert.ok(!texto.includes('Quantas portas em inox'),'a quantidade sai junto com o acabamento');
 assert.deepEqual(await q.locator('.paper .spec').filter({hasText:'Etapas'}).locator('tr').allInnerTexts(),['Etapas','01\tElaboração de projeto','02\tFabricação','03\tEntrega técnica']);
 for(const [n,p] of (await q.locator('.paper').all()).entries())await p.screenshot({path:pasta+'propostas-equipamento-pdf-'+(n+1)+'.png'});
 await q.getByRole('button',{name:/Aprovar/}).first().click();await esperar('select max(number_seq) from move_proposals',85);
 const ficha=page.waitForEvent('download');await q.getByRole('button',{name:'Baixar PDF'}).click();await (await ficha).saveAs(pasta+'proposta-equipamento.pdf');
 // Revisar mantém a ficha; o modelo novo aparece na biblioteca.
 await q.getByRole('button',{name:'Editar',exact:true}).click();await q.getByLabel('Piso: outro').waitFor();assert.equal(await q.getByLabel('Piso: outro').inputValue(),'Ok granito preto');
 await q.getByRole('button',{name:'Salvar como modelo'}).click();await q.getByLabel('Nome do modelo').fill('Acme MRL 975');await q.getByRole('button',{name:'Salvar modelo'}).click();await esperar(`select specs->>'piso' from move_equipment_models where name='Acme MRL 975'`,'Ok granito preto');
 assert.equal(await um(`select specs ? 'paradas' from move_equipment_models where name='Acme MRL 975'`),false);
 await q.getByRole('button',{name:'Biblioteca',exact:true}).click();await q.getByRole('button',{name:'Modelos de equipamento'}).click();await q.getByText('Acme MRL 975').waitFor();await foto(page,'propostas-biblioteca-modelos');
 // Botão do Início: abre uma proposta em branco com a página já aberta, sem perder o rascunho, e também antes de ela carregar.
 const nova=async()=>{await abrir(/^Início/);await page.getByRole('button',{name:'+ Nova proposta'}).click();await q.getByRole('heading',{name:'Nova proposta'}).waitFor();assert.equal(await q.locator('[data-key=title]').inputValue(),'')};
 await q.getByRole('button',{name:'Nova proposta'}).click();await q.locator('[data-key=title]').fill('rascunho do botão');await nova();await esperar("select count(*) from move_proposals where title='rascunho do botão'",1);
 await page.reload();await abrirModulo(page,'Vendas');await nova();
 await abrir('Propostas');await q.getByRole('button',{name:'Minhas propostas'}).click();await q.getByText('rascunho do botão').waitFor();await foto(page,'propostas-lista');
 await q.getByRole('button',{name:'Clientes'}).click();await foto(page,'propostas-clientes');await q.getByRole('button',{name:'Configurações'}).click();await foto(page,'propostas-configuracoes');
 // Tema escuro na tela; a folha da proposta continua branca.
 assert.equal(await q.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(8, 9, 10)');
 assert.deepEqual(erros,[]);await context.close();
 const c=await entrar({width:390,height:844},2);await foto(c.page,'propostas-celular-inicio');await medir(c.page,'propostas-inicio');
 await c.q.getByRole('button',{name:'Nova proposta'}).click();await foto(c.page,'propostas-celular-nova');await c.q.getByRole('button',{name:'＋ Adicionar equipamento'}).click();await c.q.getByRole('button',{name:/Acme MRL 450/}).click();await c.q.getByText('Portas',{exact:true}).scrollIntoViewIfNeeded();await foto(c.page,'propostas-celular-equipamento');assert.deepEqual(c.erros,[]);await c.context.close();
 // Aberta fora do PCM, a página não mostra nem pede dados.
 const solta=await browser.newPage();await solta.goto((process.env.PCM_URL??'http://127.0.0.1:4173/')+'propostas/');await solta.getByText('Abra pelo Move Gestão').waitFor();
 console.log('PASS: Propostas');
}catch(e){for(const x of browser.contexts())for(const p of x.pages())await p.screenshot({path:pasta+'propostas-falha.png'}).catch(()=>{});throw e}
finally{await browser.close()}
