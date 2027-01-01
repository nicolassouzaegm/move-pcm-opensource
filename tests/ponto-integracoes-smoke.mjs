// Somente em memória. O navegador não abre o aplicativo conectado e não usa dados reais.
import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';

const source=`
  import './src/style.css';
  import './src/ui/tokens.css';
  import './src/ponto/ponto.css';
  import {createRoot} from 'react-dom/client';
  import {createClient} from '@supabase/supabase-js';
  import {Ausencias} from './src/ponto/Ausencias';
  import {Integracoes,PainelDoPonto} from './src/ponto/Integracoes';
  import {somentePiloto} from './src/ponto/rede';
  import {modeloMove,instanteLocal} from './src/ponto/motor';
  const inicio='2027-02-01',fim='2027-02-28',agora='2027-02-03T18:00:00Z';
  const d={agora,eu:'gestor',gestor:true,medico:false,jornadas:[modeloMove()],
    pessoas:[{id:'p',nome:'Pessoa fictícia de homologação',admissao:'2025-03-01',ativo:true,custo:1500}],
    pedidos:[],marcas:['08:00','12:00','13:00','18:00'].map((h,i)=>({perfil:'p',nsr:i+1,instante:instanteLocal(inicio,h)})),
    ausencias:[{perfil:'p',id:'x',inicio:'2027-02-03',fim:'2027-02-04',abonar:true,criado:agora,tipo:'Afastamento',motivo:'Restrito'}],
    trechos:[],feriados:[],fechamentos:[]};
  window.registros=[];
  const rpc={ponto_dados:d,fin_tenho_acesso:true,
    plan_day_items:[{id:'e-1',day:'2027-02-03',technician_id:'p',appointment_time:'08:00'}],
    visits:[{id:'v',client_id:'c',equipment_id:'e',technician_id:'p',started_at:instanteLocal(inicio,'09:00'),ended_at:instanteLocal(inicio,'11:00')}],
    contracts:[{id:'k',equipment_id:'e',client_id:'c',starts_on:'2026-12-01',active:true}],
    historical_attendances:[],fin_titulos:[]};
  const db=createClient('https://simulado.invalid','ficticia',{auth:{persistSession:false,autoRefreshToken:false},
    global:{fetch:somentePiloto(async input=>{
      const url=new URL(input.url||input),nome=url.pathname.split('/').at(-1);
      if(!(nome in rpc))throw Error('Operação inesperada');
      return Response.json(rpc[nome]);
    })}});
  const root=createRoot(document.getElementById('root'));
  window.abrir=(area,medico=false,gestor=true)=>{
    const props={db,dados:{...d,medico,gestor},salvar:async(...args)=>window.registros.push(args),
      anexar:async f=>'teste.pdf',baixar:async()=>{}};
    root.render(<div key={area+medico+gestor} className="pt-root"><fieldset className="pt-body">
      {area==='ferias'||area==='ausencias'?<Ausencias {...props} ferias={area==='ferias'}/>:
      area==='rel'?<Integracoes {...props} perfil="" inicio={inicio} fim={fim}/>:<PainelDoPonto db={db} area={area}/>}
    </fieldset></div>);
  };
`;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||undefined});
try{
  for(const flag of ['1','0']){
    const id=resolve('ponto-fixture.tsx');
    const server=await createServer({
      configFile:false,cacheDir:'node_modules/.vite-integracoes-'+flag,
      server:{host:'127.0.0.1',port:4571,hmr:false},
      define:{'import.meta.env.VITE_PONTO_TESTE':JSON.stringify(flag)},
      optimizeDeps:{noDiscovery:true,include:['react','react/jsx-dev-runtime','react/jsx-runtime','react-dom','react-dom/client','@supabase/supabase-js']},
      plugins:[{name:'fixture',resolveId(p){if(p==='/ponto-fixture.tsx')return id},load(p){if(p===id)return source}}]
    });
    try{
    await server.listen();
    const base=server.resolvedUrls.local[0];
    const page=await browser.newPage({locale:'pt-BR',timezoneId:'America/Manaus'});
    const erros=[];
    page.on('pageerror',e=>erros.push(e.message));
    await page.route('**/*',r=>{
      const url=r.request().url();
      if(url===base)return r.fulfill({contentType:'text/html',body:'<main class="manager"><div id="root"></div></main><script type="module" src="/ponto-fixture.tsx"></script>'});
      if(url.startsWith(base))return r.continue();
      erros.push('Rede externa');return r.abort();
    });
    await page.goto(base);
    assert.deepEqual(erros,[]);
    page.setDefaultTimeout(4000);
    const abrir=(...args)=>page.evaluate(async a=>{window.abrir(...a);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))},args);
    const rotulo=t=>page.getByLabel(new RegExp('^'+t));
    const botao=name=>page.getByRole('button',{name,exact:true});
    if(flag==='0'){
      for(const area of ['ferias','ausencias','rel']){
        await abrir(area);assert.notEqual((await page.locator('#root').innerText()).trim(),'');
      }
      for(const area of ['ia','financeiro','servicos','agenda']){
        await abrir(area);assert.equal((await page.locator('#root').innerText()).trim(),'');
      }
    }else{
      await abrir('ausencias',false,false);
      assert.equal((await page.locator('#root').innerText()).trim(),'');
      await abrir('ausencias');
      assert.equal(await page.locator('option[disabled]').count(),2);
      assert.equal(await botao('Cancelar período').count(),0);
      await abrir('ausencias',true);
      await rotulo('Funcionário').selectOption('p');
      await rotulo('Tipo de afastamento').selectOption('Atestado médico');
      await rotulo('Data inicial').fill('2027-02-03');await rotulo('Data final').fill('2027-02-05');
      assert.ok(await botao('Salvar afastamento').isDisabled());
      await rotulo('Data inicial').fill('2027-02-05');await rotulo('Motivo').fill('Teste protegido');
      await rotulo('Tipo de afastamento').selectOption('Licença');
      assert.equal(await rotulo('Motivo').inputValue(),'');
      await rotulo('Tipo de afastamento').selectOption('Atestado médico');
      await rotulo('Motivo').fill('Documento simulado');await botao('Salvar afastamento').click();
      assert.equal(await page.evaluate(()=>window.registros[0][1].medico),true);
      await abrir('ferias');await rotulo('Funcionário').selectOption('p');
      await page.getByText('Concessão termina em até 60 dias').waitFor();
      await rotulo('Data inicial').fill('2027-02-08');await rotulo('Data final').fill('2027-02-22');
      await rotulo('Motivo').fill('Descanso');await botao('Salvar férias').click();
      assert.equal(await page.evaluate(()=>window.registros[1][1].tipo),'Férias');
      await abrir('agenda');await rotulo('Funcionário').selectOption('p');
      await rotulo('Dia do serviço').fill('2027-02-03');
      await page.getByRole('status').filter({hasText:'Afastamento'}).waitFor();
      assert.ok(!(await page.locator('#root').innerText()).includes('Restrito'));
      await abrir('ia');await page.getByText('Jornada em atendimento').waitFor();
      assert.ok(!(await page.locator('#root').innerText()).includes('Pessoa fictícia'));
      await abrir('financeiro');await page.getByText('Financeiro · Margem por contrato').waitFor();
      await abrir('rel');await page.getByText('Jornada e serviços executados').waitFor();
      await rotulo('Funcionário').selectOption('p');
      await rotulo('Início do trecho').fill('2027-02-01T08:00');
      await rotulo('Fim do trecho').fill('2027-02-01T08:45');
      await rotulo('Viagem').fill('Teste');await botao('Registrar trecho de teste').click();
      assert.equal(await page.evaluate(()=>window.registros[2][1].inicio),'2027-02-01T11:00:00.000Z');
      for(const [area,titulo] of [['rel','Trechos de viagem'],['agenda','Conferir um horário'],['servicos','Jornada e serviços executados'],['financeiro','Financeiro · Margem por contrato'],['ia','Jornada em atendimento'],['ferias','Programar férias'],['ausencias','Cadastrar afastamento']]){
        await abrir(area);await page.getByText(titulo,{exact:true}).waitFor();
        for(const width of [320,360,390,430,720,1024,1440]){
          await page.setViewportSize({width,height:800});
          const excesso=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
          assert.ok(excesso<=1,area+' excedeu '+width+' px por '+excesso+' px');
        }
      }
    }
    assert.deepEqual(erros,[]);
    await page.close();
    console.log('Prévia '+flag+' aprovada.');
    }finally{await server.close()}
  }
}finally{await browser.close()}
