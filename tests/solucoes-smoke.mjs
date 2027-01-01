// Soluções anteriores com dados inventados: busca por texto e modelo, origem citada e falha de leitura.
import {chromium} from 'playwright';
import {abrirModulo} from './_menu.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid',pasta='browser-results/';fs.mkdirSync(pasta,{recursive:true});
const cab={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const gestor='0000000a-0000-4000-8000-000000000003',HOJE='2026-12-23T15:00:00Z';
// Os filtros ficam recolhidos atrás de um botão: abre antes de usar.
const abrirFiltros=async alvo=>{const b=alvo.getByRole('button',{name:/^Filtros/});await b.waitFor();if(await b.getAttribute('aria-expanded')==='false')await b.click()};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||undefined});
for(const [nome,viewport] of [['computador',{width:1440,height:900}],['celular',{width:360,height:780}]]){
 const banco={falha:true};
 const context=await browser.newContext({viewport,serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo'}),page=await context.newPage(),erros=[];page.on('pageerror',e=>erros.push(e.message));
 const user={id:gestor,aud:'authenticated',role:'authenticated',email:'x@fixture.invalid',app_metadata:{},user_metadata:{},created_at:HOJE},s=Math.floor(Date.now()/1000);
 const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),auth={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:user.id,exp:s+3600})+'.x',refresh_token:'x',expires_in:3600,expires_at:s+3600,token_type:'bearer',user};
 await page.route(host+'/**',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname,fim=p.split('/').at(-1);let v=[],status=200;
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cab});
  if(p.endsWith('/token'))v=auth;else if(p.endsWith('/auth/v1/user'))v=user;
  else if(fim==='profiles')v=[{id:gestor,name:'Pessoa teste',role:'admin',active:true}];
  else if(fim.endsWith('_tenho_acesso'))v=false;
  else if(fim==='clients')v=[{id:'c',name:'Condomínio fictício de nome bastante comprido',auvo_id:null}];
  else if(fim==='equipment')v=[{id:'e',name:'Elevador social',asset_code:'EL-01',manufacturer_model:'Fabricante fictício X100'}];
  else if(fim==='historical_attendances'){if(banco.falha){status=500;v={message:'falha simulada'}}else v=[{id:'h',auvo_task_id:'987',client_id:'c',attendance_date:'2026-03-10',fault_description:'Porta não fecha no terceiro pavimento',parts_used:'Contato de porta',historical_attendance_equipment:[{equipment_id:'e'}]}]}
  else if(fim==='pcm_management_snapshot'){status=500;v={message:'fora deste teste'}}
  if(Array.isArray(v)&&req.headers().accept?.includes('vnd.pgrst.object'))v=v[0]??null;
  await route.fulfill({status,headers:cab,body:JSON.stringify(v)});
 });
 await page.goto(process.env.PCM_URL??'http://127.0.0.1:4173/');
 await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await abrirModulo(page,'Manutenção');
 assert.equal(await page.locator('aside button').filter({hasText:'Soluções anteriores'}).count(),0);
 await page.evaluate(()=>{location.hash='#solucoes'});
 await page.getByText('Não foi possível consultar os atendimentos.').waitFor();banco.falha=false;await page.getByRole('button',{name:'Tentar novamente'}).click();
 await page.getByText('Digite o que procura ou escolha um modelo.').waitFor();
 await page.getByLabel('Falha, serviço ou peça').fill('porta nao');
 assert.match(await page.getByRole('link',{name:'Procurar manuais no Drive'}).getAttribute('href'),/^https:\/\/drive\.google\.com\/drive\/search\?q=.+/);
 await page.getByText('1 atendimento',{exact:true}).waitFor();await page.getByText('Origem: Auvo, tarefa 987').waitFor();await page.getByText('Peças usadas: Contato de porta').waitFor();
 await abrirFiltros(page);await page.getByLabel('Fabricante e modelo').selectOption({label:'Fabricante fictício X100'});await page.getByText('1 atendimento',{exact:true}).waitFor();
 const [w,v]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(w<=v+1,nome+' passou da largura: '+w);
 await page.screenshot({path:pasta+'solucoes-'+nome+'.png',fullPage:true});
 await page.getByLabel('Falha, serviço ou peça').fill('motor queimado');await page.getByText('Nenhum atendimento com isso escrito.').waitFor();
 assert.deepEqual(erros,[]);await context.close();
}
await browser.close();
console.log('soluções: ok');
