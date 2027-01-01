// Menu compartilhado nos quatro módulos e botões de canto (menu, sair, voltar) no gestor e no modo técnico: posição, fixos na rolagem e sem cobrir nada. Dados de mentira.
import {chromium} from 'playwright';
import {abrirGrupo,abrirMenu,abrirModulo,abrirTela} from './_menu.mjs';
import assert from 'node:assert/strict';
const host='https://pcm-browser-test.invalid',uid='0000000a-0000-4000-8000-000000000003';
const headers={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS','access-control-allow-headers':'*','access-control-expose-headers':'content-range'};
const user={id:uid,aud:'authenticated',role:'authenticated',email:'admin@fixture.invalid',app_metadata:{},user_metadata:{},created_at:'2026-12-01T00:00:00Z'};
const browser=await chromium.launch();
const pasta=process.env.SHOTS;
const tamanhos=[[360,800],[390,844],[412,915],[430,932],[768,1024],[1024,768],[1366,768],[1920,1080]];
/** Abre uma sessão de mentira já na tela inicial do perfil. */
async function entrar(width,height,perfil){
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block'}),page=await context.newPage();const erros=[];page.on('pageerror',e=>erros.push(e.message));
  const now=Math.floor(Date.now()/1000),part=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const token=part({alg:'HS256'})+'.'+part({sub:uid,role:'authenticated',exp:now+3600,iat:now})+'.fixture';
  await page.route(host+'/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname;
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   let v=[];
   if(p.endsWith('/auth/v1/token'))v={access_token:token,refresh_token:'r',expires_in:3600,expires_at:now+3600,token_type:'bearer',user};
   else if(p.endsWith('/auth/v1/user'))v=user;
   else if(p.endsWith('/profiles'))v=[{id:uid,name:'Gestor teste',role:'admin',active:true,...perfil}];
   else if(p.endsWith('_tenho_acesso'))v=true;
   else if(p.endsWith('/vendas_ajustes'))v=[{raio_km:null,servicos_ocultos:[],retorno_dias:[]}];
   if(Array.isArray(v)&&req.headers()['accept']?.includes('vnd.pgrst.object'))v=v[0]??null;
   await route.fulfill({status:200,headers,body:JSON.stringify(v)});
  });
  await page.goto('http://127.0.0.1:4173/');
  // Fonte de sistema larga (a do Linux do CI): se cabe com ela, cabe nas dos celulares.
  await page.addStyleTag({content:'body,.manager{font-family:"DejaVu Sans",sans-serif!important}'});
  await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');
  // Sem sessão não há menu, sair nem voltar.
  assert.equal(await page.locator(cantos).count(),0,width+' canto na tela de entrada');
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  return {context,page,erros};
}
const cantos='.mv-canto-menu,.mv-canto-sair,.mv-canto-voltar';
const botoes=page=>({menu:page.locator('.mv-canto-menu:visible'),sair:page.getByRole('button',{name:'Sair do sistema',exact:true}),voltar:page.getByRole('button',{name:'Voltar à tela anterior',exact:true})});
/** Onde os três ficam, e que nada é coberto por eles: no alto e no fim da rolagem. */
async function conferirCantos(page,label,{voltar=true}={}){
 const {width,height}=page.viewportSize(),b=botoes(page);
 // Enche a tela e deixa um botão no último canto do conteúdo, onde o voltar passaria por cima sem a reserva.
 await page.evaluate(()=>{const d=document.createElement('div');d.id='enchimento';d.style.cssText='height:2400px;display:flex;align-items:flex-end;justify-content:flex-end';d.innerHTML='<button type="button" style="height:40px">Última ação</button>';document.querySelector('.mv-conteudo').append(d);scrollTo(0,0)});
 const medir=async()=>({menu:await b.menu.boundingBox(),sair:await b.sair.boundingBox(),voltar:voltar?await b.voltar.boundingBox():null});
 const antes=await medir();
 assert.ok(antes.menu.x<=12&&antes.menu.y<=12,label+' menu no topo esquerdo '+JSON.stringify(antes.menu));
 assert.ok(width-antes.sair.x-antes.sair.width<=12&&antes.sair.y<=12,label+' sair no topo direito '+JSON.stringify(antes.sair));
 assert.equal((await b.sair.innerText()).trim(),'',label+' sair só com o símbolo');
 if(voltar)assert.ok(width-antes.voltar.x-antes.voltar.width<=16&&height-antes.voltar.y-antes.voltar.height<=16,label+' voltar embaixo à direita '+JSON.stringify(antes.voltar));
 else assert.equal(await b.voltar.count(),0,label+' voltar sem tela anterior');
 const minimo=width<=720?40:36;
 for(const [nome,c] of Object.entries(antes))if(c)assert.ok(c.width>=minimo&&c.height>=minimo,label+' '+nome+' pequeno');
 for(const fim of [false,true]){
  if(fim){await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));await page.waitForTimeout(50);assert.ok(await page.evaluate(()=>scrollY>500),label+' não rolou');assert.deepEqual(await medir(),antes,label+' fixos após rolar')}
  const cobertos=await page.evaluate(([cantos,fim])=>{
   const botoes=[...document.querySelectorAll(cantos)].filter(e=>e.checkVisibility({checkVisibilityCSS:true})&&!e.closest('[aria-hidden=true]')&&!e.getAttribute('aria-hidden'));
   const ruins=[];
   for(const c of botoes){
    const a=c.getBoundingClientRect(),embaixo=c.classList.contains('mv-canto-voltar');
    // O clique no centro chega ao próprio botão.
    if(!c.contains(document.elementFromPoint(a.x+a.width/2,a.y+a.height/2)))ruins.push('tapado: '+c.getAttribute('aria-label'));
    // Em cima só disputam espaço a barra e o menu lateral (o conteúdo passa por baixo da barra); embaixo, vale tudo no fim da rolagem.
    if(embaixo&&!fim)continue;
    const alvos=embaixo?'h1,h2,h3,button,a,input,select,textarea,summary,label,iframe':'.mv-topbar :is(h1,button,a,input,select,label,summary),.mv-sidebar :is(button,a,input,img,span)';
    for(const e of document.querySelectorAll(alvos)){
     if(e===c||c.contains(e)||!e.checkVisibility({checkVisibilityCSS:true}))continue;
     const r=e.getBoundingClientRect();
     if(r.width>1&&r.height>1&&r.left<a.right-.5&&r.right>a.left+.5&&r.top<a.bottom-.5&&r.bottom>a.top+.5)ruins.push(c.getAttribute('aria-label')+' cobre '+e.tagName+' '+(e.textContent||e.getAttribute('aria-label')||'').trim().slice(0,30));
    }
   }
   return ruins;
  },[cantos,fim]);
  assert.deepEqual(cobertos,[],label+(fim?' no fim':' no alto'));
 }
 if(pasta)await page.screenshot({path:pasta+'/'+label.replaceAll(' ','-')+'-fim.png'});
 await page.evaluate(()=>{document.querySelector('#enchimento').remove();scrollTo(0,0)});
 if(pasta)await page.screenshot({path:pasta+'/'+label.replaceAll(' ','-')+'.png'});
}
try{
 for(const [width,height] of tamanhos){
  const {context,page,erros}=await entrar(width,height);
  for(const module of ['Manutenção','Financeiro','Vendas','Administrador']){
   const label=module+' '+width;await abrirModulo(page,module);
   if(width<=720){const b=await page.getByRole('button',{name:'Abrir menu'}).boundingBox();assert.ok(b.height>=40&&b.width>=40,label+' botão do menu')}
   await abrirMenu(page);
   const menu=width<=720?page.getByRole('dialog',{name:'Menu'}):page.locator('aside');await menu.getByText('GESTÃO',{exact:true}).waitFor();const recolher=menu.getByRole('button',{name:'Recolher menu'});await recolher.waitFor();await page.locator('.mv-topbar').getByRole('button',{name:'Sair do sistema',includeHidden:true}).waitFor();
   // Um só botão de menu à vista, no canto, também com a gaveta aberta.
   assert.equal(await page.getByRole('button',{name:'Recolher menu'}).count(),1,label+' botão do menu duplicado');
   const caixa=await recolher.boundingBox();assert.ok(caixa.x<=12&&caixa.y<=12,label+' menu aberto: botão no topo esquerdo');
   if(pasta&&module==='Manutenção')await page.screenshot({path:`${pasta}/${width}-menu-aberto.png`});
   assert.equal(await menu.getByRole('group',{name:'Módulos'}).locator('[aria-current]').innerText(),module,label+' módulo marcado');
   if(width<=720)for(const item of await menu.locator('button:visible').all())assert.ok((await item.boundingBox()).height>=40,label+' item do menu baixo');
   if(module==='Manutenção'){
    await abrirGrupo(page,'Cadastros');await menu.getByRole('button',{name:'Equipamentos',exact:true}).click();await page.getByRole('heading',{level:1,name:'Equipamentos'}).waitFor();await abrirMenu(page);
    assert.equal(await menu.getByRole('button',{name:'Cadastros'}).getAttribute('aria-expanded'),'true',label+' grupo ativo fechado');
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' rolagem lateral');
   if(width<=720){await page.keyboard.press('Escape');await page.getByRole('dialog',{name:'Menu'}).waitFor({state:'hidden'})}
   await conferirCantos(page,label);
  }
  // Menu recolhido no computador: o botão continua no mesmo canto.
  if(width>720){await page.getByRole('button',{name:'Recolher menu'}).click();await conferirCantos(page,'recolhido '+width);await page.getByRole('button',{name:'Abrir menu'}).click()}
  // Propostas é um aplicativo dentro de um quadro: ele termina acima do voltar.
  await abrirModulo(page,'Vendas');await abrirTela(page,'Propostas');
  const quadro=page.locator('iframe.vnd-propostas');await quadro.waitFor();
  await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
  const q=await quadro.boundingBox(),v=await botoes(page).voltar.boundingBox();assert.ok(q.y+q.height<=v.y+1,width+' voltar sobre as Propostas');
  if(pasta)await page.screenshot({path:`${pasta}/${width}-propostas.png`});
  // Voltar leva à tela anterior.
  await botoes(page).voltar.click();await page.getByRole('heading',{level:1,name:'Propostas'}).waitFor({state:'hidden'});
  // Modo técnico aberto pelo gestor: mesmos cantos, sem botões de voltar repetidos.
  await abrirModulo(page,'Manutenção');await abrirTela(page,'Realizar serviço');await page.getByRole('heading',{level:1,name:'Início'}).waitFor();
  await page.locator('.tech-saudacao + .tech-ponto-atalho').waitFor();
  await conferirCantos(page,'técnico início '+width);
  await abrirTela(page,'Corretiva');await page.getByRole('heading',{level:1,name:'Corretiva'}).waitFor();
  await conferirCantos(page,'técnico corretiva '+width);
  assert.equal(await page.getByRole('button',{name:/Voltar ao início/}).count(),0,width+' voltar duplicado');
  await botoes(page).voltar.click();await page.getByRole('heading',{level:1,name:'Início'}).waitFor();
  // Sair confirma: recusar mantém a sessão; aceitar volta à entrada, sem botões de canto.
  page.once('dialog',d=>d.dismiss());await botoes(page).sair.click();await page.locator('.mv-shell').waitFor();
  page.once('dialog',d=>d.accept());await botoes(page).sair.click();await page.getByRole('button',{name:'Entrar',exact:true}).waitFor();
  assert.equal(await page.locator(cantos).count(),0,width+' canto depois de sair');assert.deepEqual(erros,[],width+' erros na tela');
  console.log(width+'×'+height+' ok');await context.close();
  // Técnico de verdade, e a troca obrigatória de senha (só o sair).
  const tecnico=await entrar(width,height,{role:'technician',name:'Técnico teste'}),t=tecnico.page;
  await t.getByRole('heading',{level:1,name:'Início'}).waitFor();await conferirCantos(t,'perfil técnico '+width,{voltar:false});
  await abrirTela(t,'Montagem');await t.getByRole('heading',{level:1,name:'Montagem'}).waitFor();await conferirCantos(t,'perfil técnico montagem '+width);
  await tecnico.context.close();
  const troca=await entrar(width,height,{must_change_password:true}),s=troca.page;
  await s.getByRole('heading',{name:'Crie sua senha'}).waitFor();
  const sai=await botoes(s).sair.boundingBox(),marca=await s.locator('h1.brand').boundingBox();
  assert.ok(width-sai.x-sai.width<=12&&sai.y<=12&&sai.y+sai.height<=marca.y,width+' sair na troca de senha');
  assert.equal(await s.locator('.mv-canto-menu,.mv-canto-voltar').count(),0);
  if(pasta)await s.screenshot({path:`${pasta}/${width}-troca-senha.png`});
  await troca.context.close();
 }
 console.log('PASS: menu');
}finally{await browser.close()}
