// Base visual (src/ui) no catálogo: shell, componentes e convivência com os estilos antigos. Sobe o próprio servidor; dados fictícios.
import {chromium} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
const servidor=await createServer({server:{port:0,host:'127.0.0.1'},logLevel:'error'});await servidor.listen();
const base='http://127.0.0.1:'+servidor.httpServer.address().port+'/catalogo.html';
const browser=await chromium.launch();
const pasta=process.env.SHOTS;
try{
 // A primeira visita prepara os pacotes do Vite; as demais já abrem direto.
 {const p=await browser.newPage();await p.goto(base);await p.locator('.mv-shell').waitFor();await p.close()}
 const casos=[[360,800],[390,844],[430,932],[768,1024],[1024,768],[1366,768],[1920,1080]].flatMap(t=>['','fin','vnd'].map(d=>[...t,d]));
 let referencia=[];
 for(const [width,height,dentro] of casos){
  const context=await browser.newContext({viewport:{width,height}}),page=await context.newPage(),erros=[];
  page.on('console',m=>{if(m.type()==='error')erros.push(m.text())});page.on('pageerror',e=>erros.push(String(e)));
  await page.goto(base+(dentro?'?dentro='+dentro:''));await page.locator('.mv-shell').waitFor();
  const onde=width+' '+(dentro||'base');
  if(pasta)await page.screenshot({path:`${pasta}/${width}-${dentro||'base'}.png`,fullPage:true});
  await page.addStyleTag({content:'.mv-shell{font-family:"DejaVu Sans",sans-serif!important}'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),onde+' rolagem lateral');
  assert.equal((await page.locator('.mv-topbar').boundingBox()).height,48,onde+' topbar de uma linha');
  // Nenhum texto dos componentes é cortado.
  const cortados=await page.evaluate(()=>[...document.querySelectorAll('.mv-stat *,.mv-coleta *,.mv-prioridades *,.mv-conteudo .mv-escopo,.mv-selo')].filter(e=>e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).display!=='inline').map(e=>e.className+':'+e.textContent));
  assert.deepEqual(cortados,[],onde+' texto cortado');
  assert.deepEqual(await page.evaluate(()=>[getComputedStyle(document.querySelector('.mv-topbar-acoes .mv-botao')).backgroundColor,...['.mv-tabela td','.mv-stat-valor','.mv-escopo'].map(q=>getComputedStyle(document.querySelector(q)).fontVariantNumeric)]),['rgba(0, 138, 69, 0.56)','tabular-nums','tabular-nums','tabular-nums'],onde);
  // Os estilos antigos não vazam: cada elemento tem o mesmo estilo e tamanho dentro do Financeiro e de Vendas.
  const retrato=await page.evaluate(()=>[...document.querySelectorAll('.mv-stat-grade *,.mv-coleta *,.mv-tabela-quadro *,.mv-escopo *,.mv-selo')].filter(e=>e.offsetWidth||e.offsetHeight).map(e=>{const g=getComputedStyle(e),c=e.getBoundingClientRect();return[e.tagName+'.'+e.getAttribute('class'),Math.round(c.width),Math.round(c.height),...['display','color','backgroundColor','borderTop','borderBottom','borderRadius','padding','margin','fontSize','fontWeight','lineHeight','textAlign','whiteSpace'].map(p=>p+' '+g[p])].join('|')}));
  if(dentro)assert.deepEqual(retrato.filter((x,i)=>x!==referencia[i]).slice(0,5),[],onde+' estilo antigo vazou');else referencia=retrato;
  // Os nomes dos módulos cabem em uma linha no menu.
  if(width>720)assert.ok(await page.evaluate(()=>[...document.querySelectorAll('.mv-modulos .mv-nav-nome')].every(e=>e.clientHeight<24)),onde+' nome de módulo quebrado');
  // Zero é valor; nulo é "Sem dados".
  assert.equal(await page.getByRole('region',{name:'Cancelados'}).locator('.mv-stat-valor').innerText(),'0');
  assert.equal(await page.getByRole('region',{name:'Margem por contrato'}).locator('.mv-stat-valor').innerText(),'Sem dados');
  // Cartão inteiro clicável.
  await page.getByRole('region',{name:'Vencidos',exact:true}).click({position:{x:8,y:8}});await page.getByText('Aberto: Vencidos').waitFor();
  // Tabela: ordena com vazio sempre no fim, nos dois sentidos.
  const tabela=page.getByRole('table',{name:'Títulos',exact:true}),coluna=()=>tabela.getByRole('row').locator('td:nth-child(2)').allInnerTexts().then(l=>l.map(t=>t.trim()));
  assert.deepEqual(await coluna(),['000.123','000.118','000.131','000.140'],onde+' vencimento');
  const cartoes=await page.getByLabel('Ordenar por').first().isVisible();
  assert.equal(cartoes,width<=768,onde+' cartões no quadro estreito'); // 768: com o menu aberto sobram menos de 600px
  for(const [desc,certo] of [[false,['000.131','000.118','000.123','000.140']],[true,['000.123','000.118','000.131','000.140']]]){
   if(cartoes)await page.getByLabel('Ordenar por').first().selectOption('valor:'+(desc?'desc':'asc'));else await tabela.getByRole('button',{name:'Valor'}).click();
   assert.deepEqual(await coluna(),certo,onde+' valor '+desc);
  }
  if(width<=720){
   for(const b of await page.locator('.mv-topbar button').all())assert.ok((await b.boundingBox()).height>=42,onde+' toque na topbar');
   const abrir=page.getByRole('button',{name:'Abrir menu'}),gaveta=page.getByRole('dialog',{name:'Menu'});
   await abrir.click();await gaveta.waitFor();
   if(pasta&&!dentro)await page.screenshot({path:`${pasta}/${width}-gaveta.png`});
   for(const b of await gaveta.locator('button:visible').all())assert.ok((await b.boundingBox()).height>=42,onde+' toque no menu');
   await gaveta.getByRole('button',{name:'Recolher menu'}).waitFor();
   await page.keyboard.press('Escape');await gaveta.waitFor({state:'hidden'});
   assert.ok(await abrir.evaluate(e=>e===document.activeElement),onde+' foco volta ao botão');
   await abrir.click();await gaveta.getByRole('button',{name:'Agenda'}).click();await gaveta.waitFor({state:'hidden'});
  }else{
   const menu=page.getByRole('navigation',{name:'Menu do Financeiro'});
   assert.equal(await menu.getByRole('button',{name:'Contas a receber'}).getAttribute('aria-current'),'page');
   await menu.getByLabel('Localizar função').fill('lanca');await page.keyboard.press('Enter');
   await page.getByRole('heading',{level:1,name:'Lançamentos'}).waitFor();
   assert.equal(await menu.getByRole('button',{name:'Conciliação'}).getAttribute('aria-expanded'),'true',onde+' grupo da tela abre');
   page.once('dialog',d=>d.accept());await page.locator('.mv-topbar').getByRole('button',{name:'Sair do sistema'}).click();await page.getByText('Aberto: Sair').waitFor();
   const conta=page.locator('aside .mv-conta');assert.equal(await conta.count(),1,onde+' quem está conectado');
   await page.locator('h1').click();await page.keyboard.press('Control+b');assert.equal(await conta.count(),0,onde+' nome só com o menu aberto');assert.equal(await page.locator('aside').getByRole('button',{name:'Abrir menu'}).count(),1,onde+' botão do menu continua');
   assert.equal((await page.locator('aside').boundingBox()).width,56,onde+' menu recolhido');
   if(pasta&&!dentro)await page.screenshot({path:`${pasta}/${width}-recolhido.png`});
   await page.reload();await page.locator('[data-menu=recolhido]').waitFor();
   await menu.getByRole('button',{name:'Contas',exact:true}).click();
   await menu.getByRole('button',{name:'Contas a pagar'}).click();await page.getByRole('heading',{level:1,name:'Contas a pagar'}).waitFor();
  }
  assert.deepEqual(erros,[],onde+' erros no console');
  await context.close();
 }
 // Contraste AA (4,5:1) dos pares de tokens.
 const page=await browser.newPage();await page.goto(base);
 const pares=await page.evaluate(()=>{
  const g=getComputedStyle(document.documentElement),v=n=>g.getPropertyValue('--'+n).trim();
  const rgb=(h,base)=>h[0]==='#'?[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)):h.match(/[\d.]+/g).map(Number).reduce((c,x,i,l)=>i<3?[...c,x*l[3]+rgb(base)[i]*(1-l[3])]:c,[]); // rgba: soma ao fundo
  const lum=(h,base)=>{const c=rgb(h,base).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
  const fundos=['bg-canvas','bg-surface-1','bg-surface-2'];
  return [...['text-primary','text-secondary','highlight','status-warning','status-danger'].flatMap(t=>fundos.map(f=>[t,f])),['highlight','highlight-soft'],['status-warning','status-warning-soft'],['status-danger','status-danger-soft'],['status-neutral','status-neutral-soft'],...['brand','brand-hover'].flatMap(b=>fundos.map(f=>['on-brand',b,f]))]
   .map(([t,f,base])=>{const [a,b]=[lum(v(t)),lum(v(f),base&&v(base))].sort((x,y)=>y-x);return[t+' em '+f,(a+.05)/(b+.05)]});
 });
 for(const [par,razao] of pares)assert.ok(razao>=4.5,par+' '+razao.toFixed(2));
 console.log('PASS: base visual, '+casos.length+' combinações, menor contraste '+Math.min(...pares.map(p=>p[1])).toFixed(2));
}finally{await browser.close();await servidor.close()}
