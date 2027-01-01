// Cópia dos dados: baixar, conferir e recusar arquivo estranho. Dados de mentira.
import {chromium} from 'playwright';
import {abrirMenu,abrirModulo,abrirGrupo} from './_menu.mjs';
import assert from 'node:assert/strict';
import {TABELAS} from '../src/domain/copia.mjs';
const host='https://pcm-browser-test.invalid',uid='0000000a-0000-4000-8000-000000000003';
const headers={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS','access-control-allow-headers':'*','access-control-expose-headers':'content-range'};
const user={id:uid,aud:'authenticated',role:'authenticated',email:'admin@fixture.invalid',app_metadata:{},user_metadata:{},created_at:'2026-12-01T00:00:00Z'};
const browser=await chromium.launch();
try{
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:true}),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const now=Math.floor(Date.now()/1000),part=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
 const token=part({alg:'HS256'})+'.'+part({sub:uid,role:'authenticated',exp:now+3600,iat:now})+'.fixture';
 await page.route(host+'/**',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname;
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  let v=[],extra={};
  if(p.endsWith('/auth/v1/token'))v={access_token:token,refresh_token:'r',expires_in:3600,expires_at:now+3600,token_type:'bearer',user};
  else if(p.endsWith('/auth/v1/user'))v=user;
  else if(p.endsWith('/profiles'))v=[{id:uid,name:'Gestor teste',role:'admin',active:true}];
  else if(p.endsWith('_tenho_acesso'))v=true;
  else if(p.endsWith('/storage/v1/object/list/pcm-attachments')){const {prefix}=req.postDataJSON();v=prefix?[{name:'foto.jpg',id:'1'}]:[{name:'os',id:null}]}
  else if(p.endsWith('/object/pcm-attachments/os/foto.jpg'))return route.fulfill({status:200,headers:{...headers,'content-type':'image/jpeg'},body:Buffer.from([1,2,3])});
  else if(p.endsWith('/rest/v1/clients'))v=[{id:'00000000-0000-4000-8000-000000000001',name:'Cliente fictício'}];
  if(p.includes('/rest/v1/'))extra={'content-range':Array.isArray(v)&&v.length?'0-'+(v.length-1)+'/'+v.length:'*/0'};
  if(Array.isArray(v)&&req.headers()['accept']?.includes('vnd.pgrst.object'))v=v[0]??null;
  await route.fulfill({status:200,headers:{...headers,...extra},body:JSON.stringify(v)});
 });
 await page.goto('http://127.0.0.1:4173/');
 await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await abrirModulo(page,'Manutenção');
 await abrirMenu(page);
 const aside=page.getByRole('navigation',{name:'Menu principal'});
 await abrirGrupo(page,'Administração');await aside.getByRole('button',{name:'Segurança e backup',exact:true}).click();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Baixar cópia dos dados'}).click()]);
 await page.getByText('OK — cópia conferida').waitFor();
 await page.getByText(TABELAS.length+' tabelas · 2 linhas · 1 arquivos').waitFor();
 const caminho=await download.path();
 await page.getByLabel('Conferir uma cópia já salva').setInputFiles(caminho);
 await page.getByText('OK — cópia conferida').waitFor();
 // Ensaio no navegador: colunas que a cópia fictícia não traz viram aviso, não problema.
 await page.getByLabel('Ensaiar uma cópia já salva').setInputFiles(caminho);
 await page.getByText(/restauração de teste (concluída|apontou problema)/).waitFor({timeout:90000});
 await page.getByText(TABELAS.length+' tabelas e 2 linhas restauradas').waitFor();
 await page.getByText('OK — restauração de teste concluída').waitFor();
 await page.getByLabel('Ensaiar uma cópia já salva').setInputFiles({name:'x.zip',mimeType:'application/zip',buffer:Buffer.from('nada')});
 await page.getByText('não é uma cópia').waitFor();
 await page.getByLabel('Conferir uma cópia já salva').setInputFiles({name:'x.zip',mimeType:'application/zip',buffer:Buffer.from('nada')});
 await page.getByText('não é uma cópia').waitFor();
 await page.getByRole('button',{name:'Baixar cópia dos dados'}).scrollIntoViewIfNeeded();await page.screenshot({path:'browser-results/copia-390.png',fullPage:true});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'rolagem lateral');
 assert.deepEqual(errors,[]);
 console.log('PASS: copia');
}finally{await browser.close()}
