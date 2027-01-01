// Calculadoras de viagem (Veículos) e de reajuste (Contratos), com dados fictícios. Nada é gravado.
import {chromium} from 'playwright';
import {abrirMenu,abrirModulo,abrirGrupo} from './_menu.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid';
const cab={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||undefined});
fs.mkdirSync('browser-results',{recursive:true});
for(const viewport of [{width:1366,height:768},{width:390,height:844}]){
 const context=await browser.newContext({viewport,serviceWorkers:'block',locale:'pt-BR'}),page=await context.newPage(),erros=[],gravacoes=[];page.on('pageerror',e=>erros.push(e.message));const viagens=[],comprovantes=[];
 const user={id:'0000000a-0000-4000-8000-000000000003',aud:'authenticated',role:'authenticated',email:'x@fixture.invalid',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()},s=Math.floor(Date.now()/1000);
 const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),auth={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:user.id,exp:s+3600})+'.x',refresh_token:'x',expires_in:3600,expires_at:s+3600,token_type:'bearer',user};
 await page.route(host+'/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname,fim=p.split('/').at(-1);let v=[];
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cab});
  if(p.endsWith('/token'))v=auth;else if(p.endsWith('/auth/v1/user'))v=user;
  else if(fim==='profiles')v=[{id:user.id,name:'Alex',role:'admin',active:true}];
  else if(fim==='fin_tenho_acesso'||fim==='vendas_tenho_acesso')v=false;
  else if(fim==='pcm_save_trip'){const a=req.postDataJSON();viagens.push({id:viagens.length+1,happened_on:a.p_day,title:a.p_title,total_cents:a.p_total,content:a.p_content});v=viagens.length}
  else if(fim==='trip_records')v=viagens;
  else if(fim==='clients')v=[{id:'c',name:'Hotel Fictício'}];
  else if(p.includes('/storage/v1/object/sign/pcm-trips/'))v={signedURL:'/object/sign/pcm-trips/x?token=fixture'};
  else if(p.includes('/storage/v1/object/pcm-trips/'))v={Key:'x'};
  else if(fim==='pcm_add_trip_file'){const a=req.postDataJSON();comprovantes.push({id:comprovantes.length+1,trip_id:a.p_trip,path:a.p_path});v=comprovantes.length}
  else if(fim==='trip_files')v=comprovantes;
  else if(fim==='company_vehicles'&&req.method()!=='GET')gravacoes.push(req.method());
  if(Array.isArray(v)&&req.headers().accept?.includes('vnd.pgrst.object'))v=v[0]??null;
  await route.fulfill({status:200,headers:cab,body:JSON.stringify(v)});
 });
 await page.goto(process.env.PCM_URL??'http://127.0.0.1:4173/');
 await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await abrirModulo(page,'Manutenção');await page.getByRole('heading',{level:1,name:'Iniciar'}).waitFor();
 await abrirMenu(page);
 await abrirGrupo(page,'Administração');await page.getByRole('navigation',{name:'Menu principal'}).getByRole('button',{name:'Veículos',exact:true}).click();
 await page.getByText('Calcular o custo de uma viagem').click();
 for(const [rotulo,valor] of [['Distância total, ida e volta (km)','200'],['Consumo (km por litro)','10'],['Preço do litro (R$)','6,00'],['Custo por hora da pessoa 1 (R$)','40'],['Horas na estrada','3'],['Horas de execução do atendimento 1','2'],['Valor cobrado no atendimento 1 (R$, opcional)','1.000,00']])await page.getByLabel(rotulo,{exact:true}).fill(valor);
 await page.getByText('Custo da viagem: R$ 240,00').waitFor();
 await page.getByLabel('Cliente do atendimento 1 (opcional)').selectOption('c');
 await page.getByText('Falta: desgaste por km.').waitFor();
 await page.getByLabel('Preço do litro (R$)').fill('x');await page.getByRole('alert').filter({hasText:'não é número'}).waitFor();
 await page.getByLabel('Preço do litro (R$)').fill('6,00');
 const [largura,janela]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(largura<=janela+1,'passou da largura '+largura);
 await page.getByLabel('Descrição da viagem').fill('Cidade fictícia, dois atendimentos');await page.getByRole('button',{name:'Guardar viagem'}).click();await page.getByText('Viagem guardada.').waitFor();
 assert.equal(viagens[0].total_cents,24000);assert.equal(viagens[0].content.itens[0].cliente,'c');assert.ok(!/custosHora|"40"/.test(JSON.stringify(viagens[0])),'o custo por hora não vai para o banco');
 await page.getByText('Viagens guardadas (1)').click();await page.getByText('Cidade fictícia, dois atendimentos').waitFor();
 await page.getByLabel('Anexar comprovante da viagem Cidade fictícia, dois atendimentos').setInputFiles({name:'recibo.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 ficticio')});
 await page.getByText('Comprovante anexado.').waitFor();assert.match(comprovantes[0].path,/^1\/[0-9a-f-]{36}\.pdf$/);
 await page.getByRole('button',{name:'Ver PDF'}).click();await page.getByRole('link',{name:'Abrir PDF'}).waitFor();
 await page.screenshot({path:'browser-results/viagem-'+viewport.width+'.png',fullPage:true});
 // Reajuste, na tela Contratos.
 await abrirMenu(page);
 const nav=page.getByRole('navigation',{name:'Menu principal'});
 await nav.getByText('Cadastros').click();await nav.getByRole('button',{name:'Contratos',exact:true}).click();
 await page.getByText('Simular o reajuste de um contrato').click();
 for(const [rotulo,valor] of [['Valor mensal atual (R$)','1.250,00'],['Índice acumulado (%)','4,62'],['Novo valor vale a partir de','2027-03-01'],['Antecedência do aviso (dias)','30']])await page.getByLabel(rotulo,{exact:true}).fill(valor);
 await page.getByText('Novo valor: R$ 1.307,75').waitFor();await page.getByText('30/01/2027').waitFor();
 assert.match(await page.getByLabel('Texto do aviso, para conferir e copiar').inputValue(),/01\/03\/2027.*1\.307,75.*4,62%/);
 await page.screenshot({path:'browser-results/reajuste-'+viewport.width+'.png'});
 assert.deepEqual([erros,gravacoes],[[],[]]);await context.close();
}
await browser.close();console.log('Viagem: ok');
