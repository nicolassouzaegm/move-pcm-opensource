// Percorre o Calendário no navegador com dados inventados: mês, semana, dia, lista, detalhe e celular.
import {chromium} from 'playwright';
import {abrirMenu,abrirModulo,abrirGrupo} from './_menu.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host='https://pcm-browser-test.invalid',pasta='browser-results/';fs.mkdirSync(pasta,{recursive:true});
const cab={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'};
const HOJE='2026-12-23T15:00:00Z';
const clientes=[{id:'c',name:'CONDOMINIO RESIDENCIAL DE NOME MUITO COMPRIDO DO BAIRRO FICTICIO'},{id:'d',name:'Hotel Simulado'}];
const visita=(i,dia,hora)=>({id:'v'+i,equipment_id:'e',client_id:i%2?'d':'c',technician_id:'u',status:'finalized',started_at:dia+'T'+hora+':00-03:00',ended_at:dia+'T'+hora.slice(0,2)+':30:00-03:00',service_types:{name:'Manutenção Corretiva'}});
const tabelas={visits:[...Array.from({length:6},(_,i)=>visita(i,'2026-12-23',String(8+i).padStart(2,'0')+':00')),visita(9,'2027-01-04','09:00')],
 trip_records:[{total_cents:15000,content:{linhas:[['Combustível',15000]],itens:[{cliente:'d',viagem:15000,total:15000}]}}],
 clients:clientes,equipment:[{id:'e',client_id:'c',name:'Elevador 01',asset_code:'X-1',active:true}],
 historical_attendances:[{id:'h',auvo_task_id:'77',client_id:'d',clients:{name:'Hotel Simulado'},attendance_date:'2026-12-10',kind:'Manutenção',situation:'Concluído',description:'Ajuste de porta',historical_attendance_equipment:[{equipment_id:'e'}],historical_attendance_executors:[],historical_attendance_activities:[]}],
 launch_requests:[{id:'a',technician_id:'u',client_id:'d',client_name:'Hotel Simulado',service_date:'2026-12-22',message:'Lançar atendimento',status:'pending'}],
 maintenance_cycles:[{id:'k',equipment_id:'e',ended_at:null}],scheduled_occurrences:[{id:'o',cycle_id:'k',competence:'2026-12-01',due_on:'2026-12-31',status:'open'}],
 service_types:[],profiles:[{id:'u',name:'Técnico Fictício'}]};
// Os filtros ficam recolhidos atrás de um botão: abre antes de usar.
const abrirFiltros=async alvo=>{const b=alvo.getByRole('button',{name:/^Filtros/});await b.waitFor();if(await b.getAttribute('aria-expanded')==='false')await b.click()};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||undefined});
async function entrar(viewport,falha=false){
 const banco={falha,escritas:[],plano:[],falhaPlano:false,marcas:[]};
 const context=await browser.newContext({viewport,serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo'}),page=await context.newPage(),erros=[];page.on('pageerror',e=>erros.push(e.message));
 await page.clock.setFixedTime(new Date(HOJE));
 const user={id:'0000000a-0000-4000-8000-000000000003',aud:'authenticated',role:'authenticated',email:'x@fixture.invalid',app_metadata:{},user_metadata:{},created_at:HOJE},s=Math.floor(Date.parse(HOJE)/1000);
 const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),auth={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:user.id,exp:s+3600})+'.x',refresh_token:'x',expires_in:3600,expires_at:s+3600,token_type:'bearer',user};
 await page.route(host+'/**',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname,fim=p.split('/').at(-1);let v=[],status=200;
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cab});
  if(req.method()!=='GET'&&!p.includes('/auth/')&&!p.includes('/rpc/'))banco.escritas.push(req.method()+' '+p);
  if(p.endsWith('/token'))v=auth;else if(p.endsWith('/auth/v1/user'))v=user;
  else if(fim==='profiles'&&url.searchParams.get('id'))v=[{id:user.id,name:'Gestor teste',role:'admin',active:true}];
  else if(fim.endsWith('_tenho_acesso'))v=fim==='fin_tenho_acesso'&&!!banco.financeiro;
  else if(fim==='fin_boletos'&&banco.falhaBoletos){status=500;v={message:'falha simulada'}}
  else if(fim==='pcm_set_plan_item'){const a=req.postDataJSON();if(banco.falhaPlano){status=500;v={message:'falha simulada'}}else{banco.plano=banco.plano.filter(x=>x.id!==a.p_id);if(a.p_day)banco.plano.push({id:a.p_id,day:a.p_day,note:a.p_note,technician_id:a.p_technician});v=null}}
  else if(fim==='plan_day_items')v=banco.plano.slice(Number(url.searchParams.get('offset')??0));
  else if(fim==='pcm_mark_billed'){const a=req.postDataJSON();banco.marcas.push({id:banco.marcas.length+1,client_id:a.p_client,month:a.p_month,items:a.p_items,reference:a.p_reference,created_at:'2026-12-23T12:00:00Z',voided_at:null});v=banco.marcas.length}
  else if(fim==='pcm_contract_prices')v=[{client_id:'d',monthly_cents:250000}];
  else if(fim==='pcm_void_billing_mark'){banco.marcas.find(m=>m.id===req.postDataJSON().p_id).voided_at='2026-12-23T12:00:00Z';v=null}
  else if(fim==='billing_marks')v=banco.marcas.filter(m=>!m.voided_at&&'eq.'+m.month===url.searchParams.get('month'))
  else if(fim==='pcm_management_snapshot'){status=500;v={message:'fora deste teste'}}
  else if(fim==='launch_requests'&&banco.falha){status=500;v={message:'falha simulada'}}
  else if(fim==='visits'&&url.searchParams.get('id'))v=tabelas.visits.filter(x=>'eq.'+x.id===url.searchParams.get('id'));
  else if(tabelas[fim])v=tabelas[fim].slice(Number(url.searchParams.get('offset')??0));
  if(Array.isArray(v)&&req.headers().accept?.includes('vnd.pgrst.object'))v=v[0]??null;
  await route.fulfill({status,headers:cab,body:JSON.stringify(v)});
 });
 await page.goto(process.env.PCM_URL??'http://127.0.0.1:4173/');
 await page.getByLabel('E-mail').fill(user.email);await page.getByLabel('Senha').fill('fixture-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await abrirModulo(page,'Manutenção');
 await abrirMenu(page);
 const admin=page.locator('nav>div').filter({has:page.getByRole('button',{name:'Administração',exact:true})});
 for(const item of ['Indicadores','Veículos','Ferramentas','Segurança do trabalho'])assert.equal(await admin.locator('button').filter({hasText:item}).count(),1);
 await abrirGrupo(page,'Agenda');
 await page.getByRole('button',{name:'Serviços executados',exact:true}).waitFor();
 await page.getByRole('button',{name:'Ver agenda',exact:true}).click();
 return {page,context,erros,banco};
}
const foto=async(page,nome)=>{const [w,v]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(w<=v+1,nome+' passou da largura: '+w);await page.screenshot({path:pasta+nome+'.png',fullPage:true})};

for(const [nome,viewport] of [['computador',{width:1440,height:900}],['celular',{width:360,height:780}]]){
 const {page,context,erros,banco}=await entrar(viewport);const cal=page.locator('.calendario');
 await cal.getByRole('heading',{name:'dezembro de 2026'}).waitFor();await cal.locator('.cal-mes').waitFor();
 assert.equal(await cal.locator('.cal-celula').count(),35);
 const hoje=cal.locator('.cal-dia');await hoje.getByText('6 registro(s)').waitFor();
 assert.equal(await hoje.locator('.cal-item').count(),6,'o dia lotado abre inteiro');
 await foto(page,'calendario-mes-'+nome);
 await abrirFiltros(cal);await cal.getByLabel('Filtrar por técnico').selectOption({label:'Técnico Fictício'});await hoje.getByText('6 registro(s)').waitFor();
 await cal.getByLabel('Filtrar por tipo de serviço').selectOption('Manutenção Corretiva');assert.equal(await hoje.locator('.cal-item').count(),6);
 assert.equal(await cal.getByRole('button',{name:'Qui, 10/12/2026: 0 registro(s)'}).count(),1,'importado sem esse técnico sai');
 await cal.getByLabel('Filtrar por técnico').selectOption('');await cal.getByLabel('Filtrar por tipo de serviço').selectOption('');
 await cal.getByLabel('Filtrar por cliente',{exact:true}).selectOption('Hotel Simulado');await hoje.getByText('3 registro(s)').waitFor();
 await cal.getByLabel('Filtrar por equipamento').selectOption({label:'Elevador 01 X-1'});await hoje.getByText('3 registro(s)').waitFor();
 // Voltar fecha o painel sem sair da Agenda nem perder o filtro; recarregar e voltar de outra tela também o mantêm.
 {const botao=cal.getByRole('button',{name:/^Filtros/}),antes=await botao.innerText(),registros=await hoje.locator('.cal-item').count();assert.notEqual(antes,'Filtros','há filtro ativo');
  await page.goBack();assert.equal(await botao.getAttribute('aria-expanded'),'false');assert.equal(await cal.getByLabel('Filtrar por cliente',{exact:true}).isHidden(),true);
  const confere=async como=>{await cal.getByRole('heading',{name:'dezembro de 2026'}).waitFor();await cal.locator('.cal-mes').waitFor();assert.equal(await botao.innerText(),antes,como);assert.equal(await hoje.locator('.cal-item').count(),registros,como)};
  await page.reload();await confere('depois de recarregar');
  const m=page.getByRole('navigation',{name:'Menu principal'});await abrirMenu(page);await abrirGrupo(page,'Agenda');await m.getByRole('button',{name:'Serviços executados'}).click();await page.locator('.history').first().waitFor();
  await page.goBack();await confere('depois de voltar de outra tela')}
 assert.equal(await cal.getByRole('button',{name:'Ter, 22/12/2026: 0 registro(s)'}).count(),1,'lançamento sem equipamento sai do filtro');
 await abrirFiltros(cal);await cal.getByLabel('Filtrar por cliente',{exact:true}).selectOption('');
 await cal.getByRole('button',{name:'Qui, 10/12/2026: 1 registro(s)'}).click();await cal.locator('.cal-dia .cal-item').click();
 const d=page.getByRole('dialog',{name:'Serviço: Hotel Simulado'});await d.getByText('Tarefa integrada 77').waitFor();await foto(page,'calendario-janela-'+nome);await d.getByRole('button',{name:'Fechar',exact:true}).click();await d.waitFor({state:'detached'});
 await cal.locator('.cal-dia .cal-item').click();await d.waitFor();await page.goBack();await d.waitFor({state:'detached'});await cal.getByRole('heading',{name:'dezembro de 2026'}).waitFor();
  // Visita: os mesmos botões de Serviços executados, sem sair da Agenda e sem emitir OS sozinha.
 await cal.getByRole('button',{name:/^Qua, 23\/12\/2026/}).click();await cal.locator('.cal-dia .cal-item').first().click();
 const modal=page.getByRole('dialog',{name:/^Serviço: /});await modal.getByRole('button',{name:'Editar'}).waitFor();await modal.getByRole('button',{name:'Emitir OS'}).waitFor();
 assert.equal(await page.getByRole('dialog',{name:'Ordem de serviço'}).count(),0,'não emite ao abrir');
 await modal.getByRole('button',{name:'Editar'}).click();await modal.getByRole('heading',{name:'Editar atendimento'}).waitFor();
 await modal.getByLabel('Observações e pendências').fill('mudança não salva');await foto(page,'calendario-editar-'+nome);
 page.once('dialog',x=>x.dismiss());await modal.getByRole('button',{name:'Fechar',exact:true}).click();await modal.waitFor();
 page.once('dialog',x=>x.dismiss());await page.goBack();await page.waitForTimeout(200);await modal.waitFor();
 page.once('dialog',x=>x.accept());await page.goBack();await modal.waitFor({state:'detached'});await cal.getByRole('heading',{name:'dezembro de 2026'}).waitFor();
 for(const v of ['Semana','Dia','Lista']){await cal.getByRole('button',{name:v,exact:true}).click();await cal.locator('.cal-dia').first().waitFor();await foto(page,'calendario-'+v.toLowerCase()+'-'+nome)}
 // A preventiva aberta com prazo no mês só aparece quando entra no plano do dia.
 assert.equal(await cal.locator('.cal-item').filter({hasText:'Preventiva'}).count(),0,'prazo não é agendamento');
 await cal.locator('.cal-chave.cal-aviso').click();assert.equal(await cal.locator('.cal-item').count(),1);await cal.locator('.cal-chave.cal-aviso').click();
 await cal.getByRole('button',{name:'Mês',exact:true}).click();await cal.getByRole('button',{name:'Próximo'}).click();await cal.getByRole('heading',{name:'janeiro de 2027'}).waitFor();
 await cal.getByRole('button',{name:'Seg, 04/01/2027: 1 registro(s)'}).click();await cal.getByRole('button',{name:'Hoje',exact:true}).click();await cal.getByRole('heading',{name:'dezembro de 2026'}).waitFor();
 assert.deepEqual(banco.escritas,[],'o calendário não grava nada');assert.deepEqual(erros,[]);await context.close();
}
{const {page,context,banco}=await entrar({width:1440,height:900},true);await page.getByText('Não foi possível consultar o calendário.').waitFor();assert.equal(await page.locator('.cal-mes').count(),0,'erro não vira mês vazio');banco.falha=false;await page.getByRole('button',{name:'Tentar novamente'}).click();await page.locator('.cal-mes').waitFor();await context.close()}
// Planejamento do dia: escolher o dia, encaixe, remarcar e enviar. Só o plano é gravado, pela função própria.
for(const [nome,viewport] of [['computador',{width:1440,height:900}],['celular',{width:360,height:780}]]){
 const {page,context,erros,banco}=await entrar(viewport);
 await page.evaluate(()=>{navigator.share=async d=>{window.enviado=d.text};localStorage.setItem('pcm-planejamento',JSON.stringify({datas:{},encaixes:[{id:'5',dia:'2026-12-30',texto:'Plano antigo do aparelho'}]}))});
 assert.equal(await page.locator('aside button').filter({hasText:'Planejamento do dia'}).count(),0);
 await page.evaluate(()=>{location.hash='#planejamento'});
 const tela=page.locator('.planejamento'),plano=tela.getByRole('region',{name:'Plano do dia'});await plano.waitFor();
 const antigo=tela.getByRole('region',{name:'Plano guardado neste aparelho'});
 assert.equal(banco.plano.length,0,'o plano antigo não sobe sem confirmar');await antigo.getByRole('button',{name:'Enviar ao plano da equipe'}).click();await antigo.waitFor({state:'detached'});
 assert.deepEqual(banco.plano,[{id:'e-5',day:'2026-12-30',note:'Plano antigo do aparelho',technician_id:null}]);
 banco.falhaPlano=true;await tela.getByRole('button',{name:'Pôr no dia'}).click();await tela.getByText('Não foi possível gravar o plano.').waitFor();assert.equal(await plano.getByText('Preventiva 12/2026').count(),0,'falha não vira plano');banco.falhaPlano=false;
 await tela.getByRole('button',{name:'Pôr no dia'}).click();await plano.getByText('Preventiva 12/2026').waitFor();
 await plano.getByLabel('Técnico deste item').selectOption('u');await plano.locator('select[aria-label="Técnico deste item"]:enabled').waitFor();
 await plano.getByLabel('Encaixe de emergência').fill('Porta presa');await plano.getByRole('button',{name:'Encaixar'}).click();await plano.getByText('Porta presa').waitFor();
 // O que entrou no plano aparece no Calendário do mesmo dia.
 const menu=page.getByRole('navigation',{name:'Menu principal'}),irPara=async nomePagina=>{await abrirMenu(page);await abrirGrupo(page,'Agenda');await menu.getByRole('button',{name:nomePagina}).click()};
 await irPara('Ver agenda');const noDia=page.locator('.calendario .cal-dia .cal-plano');await noDia.first().waitFor();assert.equal(await noDia.count(),2);
 await abrirFiltros(page);await page.getByLabel('Filtrar por técnico').selectOption('u');assert.equal(await noDia.count(),2,'do técnico e de todos');
 await foto(page,'calendario-plano-'+nome);await noDia.filter({hasText:'Porta presa'}).click();await page.getByRole('dialog').getByRole('button',{name:'Abrir em Planejamento do dia'}).click();await plano.waitFor();
 await plano.getByRole('button',{name:'Enviar lista do dia'}).click();
 assert.match(await page.evaluate(()=>window.enviado),/^Plano de 23\/12\/2026\n1\. Encaixe: Porta presa\n2\. .*Preventiva 12\/2026 \(prazo 31\/12\/2026\)$/);
 await foto(page,'planejamento-'+nome);
 await abrirFiltros(tela);await tela.getByLabel('Filtrar por tipo').selectOption('pendencia');await tela.getByText('Nada a programar com este filtro.').waitFor();
 await tela.getByLabel('Filtrar por tipo').selectOption('');await tela.getByLabel('Ver o plano de').selectOption('u');await tela.getByText('A lista enviada é essa.',{exact:false}).waitFor();await tela.getByLabel('Ver o plano de').selectOption('');
 await tela.getByLabel('Filtrar por equipamento').selectOption('e');await tela.getByLabel('Filtrar por equipamento').selectOption('');
 await tela.getByLabel('Filtrar por cliente',{exact:true}).selectOption({index:1});
 await tela.getByRole('button',{name:'Amanhã'}).click();await plano.getByText('Nada escolhido para este dia.').waitFor();
 await tela.getByRole('button',{name:'Mudar para o dia'}).click();await plano.getByText('Preventiva 12/2026').waitFor();
 await tela.getByRole('button',{name:'Hoje',exact:true}).click();await plano.getByText('Porta presa').waitFor();assert.equal(await plano.getByText('Preventiva 12/2026').count(),0,'remarcada sai do dia anterior');
 await tela.getByText('Chamado recebido: ler uma mensagem').click();
 const chamado=tela.locator('.chamado'),mensagem=chamado.getByLabel('Mensagem recebida');
 await mensagem.fill('Aqui do bairro fictício, tem uma pessoa presa no elevador');
 await chamado.getByRole('alert').filter({hasText:'ligue para o cliente agora'}).waitFor();
 assert.equal(await chamado.getByLabel('Cliente do chamado').inputValue(),'c');assert.equal(await chamado.getByLabel('Equipamento do chamado').inputValue(),'e');assert.equal(await chamado.getByLabel('Urgência do chamado').inputValue(),'emergencia');
 assert.equal(await plano.getByText('EMERGÊNCIA').count(),0,'nada entra no plano sem confirmar');
 await foto(page,'chamado-'+nome);
 await chamado.getByLabel('Urgência do chamado').selectOption('parado');await chamado.getByRole('button',{name:'Encaixar no plano de 23/12/2026'}).click();
 await plano.getByText(/PARADO · CONDOMINIO .* — Elevador 01 · X-1/).waitFor();assert.equal(await mensagem.inputValue(),'');
 assert.deepEqual(banco.escritas,[],'o planejamento só grava pela função do plano');
 const prev=banco.plano.find(x=>x.id==='p-e|2026-12');assert.deepEqual([prev.day,prev.technician_id],['2026-12-24','u'],'remarcar mantém o técnico');assert.deepEqual(erros,[]);await context.close();
}
// Conferência do mês: mesmos dados, só leitura.
for(const [nome,viewport] of [['computador',{width:1440,height:900}],['celular',{width:360,height:780}]]){
 const {page,context,erros,banco}=await entrar(viewport);
 banco.financeiro=true;banco.falhaBoletos=nome==='celular';
 await abrirMenu(page);
 const menu=page.getByRole('navigation',{name:'Menu principal'});await abrirGrupo(page,'Administração');await menu.getByRole('button',{name:'Fechamento do mês'}).click();
 const tela=page.locator('.fechamento');await tela.getByRole('heading',{name:'dezembro de 2026'}).waitFor();
 const cartao=n=>tela.locator('.fec-cartoes button').filter({hasText:n});
 assert.equal(await cartao('Atendimentos').locator('strong').textContent(),'7');
 assert.equal(await cartao('Lançamentos pendentes').locator('strong').textContent(),'1');
 await tela.locator('.fec-cliente summary').first().click();await foto(page,'fechamento-'+nome);
 if(banco.falhaBoletos){await tela.getByText('Não foi possível consultar os boletos.',{exact:false}).waitFor();assert.equal(await cartao('Sem boleto aqui').count(),0,'falha não vira zero')}
 else{await cartao('Sem boleto aqui').click();await tela.getByRole('region',{name:'Boletos do mês'}).locator('li').first().waitFor();await foto(page,'fechamento-boletos-'+nome)}
 await cartao('Horas e custo').click();const custo=tela.getByRole('region',{name:'Horas e custo'});
 await custo.getByLabel('Custo por hora de Técnico Fictício (R$)').fill('40');
 await custo.getByText('Valor mensal cadastrado hoje',{exact:false}).waitFor();assert.equal(await custo.getByLabel(/Valor cobrado de Hotel Simulado/).inputValue(),'2.500,00');await custo.getByText('Sem valor mensal cadastrado em Contratos.').waitFor();
 await custo.getByLabel(/Valor cobrado de Hotel Simulado/).fill('1.000,00');
 await custo.getByText(/Margem antes do que falta/).waitFor();await custo.getByText(/Deslocamento \(viagens guardadas\)/).waitFor();await custo.getByText('Por equipamento e atendimento').first().click();await custo.getByText(/Elevador 01 · X-1: 3 atendimento/).waitFor();await foto(page,'fechamento-horas-'+nome);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'sem rolagem lateral');
 await cartao('Sem contrato completo').click();await tela.locator('.fec-cliente').first().waitFor();
 const [arquivo]=await Promise.all([page.waitForEvent('download'),tela.getByRole('button',{name:'Baixar planilha (CSV)'}).click()]);
 assert.equal(arquivo.suggestedFilename(),'conferencia-2026-12-sem-contrato.csv');
 await cartao('Lançamentos pendentes').click();await tela.getByText('Lançar atendimento').waitFor();
 await tela.getByRole('button',{name:'Próximo mês'}).click();await tela.getByRole('heading',{name:'janeiro de 2027'}).waitFor();
 assert.deepEqual(banco.escritas,[],'a conferência não grava nada');
 await tela.getByRole('button',{name:'Mês atual'}).click();await cartao('Atendimentos').click();
 const cliente=tela.locator('.fec-cliente').first(),total=await tela.locator('.fec-cliente').count();
 if(!await cliente.locator('.fec-faturado').isVisible())await cliente.locator('summary').click();
 await cliente.getByLabel('Número da nota ou do boleto').fill('NF fictícia 10');await cliente.getByRole('button',{name:/como faturado/}).click();await tela.getByText('Marcado como faturado.').waitFor();
 await cliente.getByText('Faturado: NF fictícia 10').first().waitFor();assert.equal(await cliente.getByRole('button',{name:/como faturado/}).count(),0);
 await foto(page,'fechamento-faturado-'+nome);
 await tela.getByLabel('Mostrar só o que falta faturar').check();assert.equal(await tela.locator('.fec-cliente').count(),total-1);
 await tela.getByLabel('Mostrar só o que falta faturar').uncheck();
 await cliente.locator('summary').click();if(!await cliente.locator('.fec-faturado').isVisible())await cliente.locator('summary').click();
 await cliente.getByRole('button',{name:'Desfazer'}).click();await cliente.getByLabel('Motivo para desfazer').fill('nota cancelada');await cliente.getByRole('button',{name:'Confirmar'}).click();
 await tela.getByText('Marcação desfeita.').waitFor();await cliente.getByRole('button',{name:/como faturado/}).waitFor();
 assert.deepEqual(banco.escritas,[],'a marcação só grava pelas funções');assert.deepEqual(erros,[]);await context.close();
}
await browser.close();console.log('PASS: calendário');
