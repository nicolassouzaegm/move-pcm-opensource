// Aplicativo principal em Vite local. Use node tests/ponto-principal-smoke.mjs.
// Cada sessão usa um perfil fictício. Qualquer escrita fora do ponto interno falha.
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {chromium,webkit,devices} from 'playwright'
import {abrirMenu,abrirGrupo} from './_menu.mjs'

const host='https://pcm-browser-test.invalid'
const supabase={
  VITE_PONTO_TESTE:'0',VITE_SUPABASE_URL:host,VITE_SUPABASE_PUBLISHABLE_KEY:'publica-ficticia'
}
const servidor=await createServer({
  cacheDir:'node_modules/.vite-ponto-principal-smoke',
  server:{host:'127.0.0.1',port:4208,strictPort:true,hmr:false},
  define:Object.fromEntries(Object.entries(supabase).map(([k,v])=>['import.meta.env.'+k,JSON.stringify(v)]))
})
const agora='2027-02-03T13:00:00Z'
const tecnico='01111111-1111-4111-8111-111111111111'
const gestor='02222222-2222-4222-8222-222222222222'
const pessoa=(id,nome)=>({id,nome,ativo:true,cargo:'Equipe teste',cpf:'00000000000',admissao:'2026-12-01',matricula:'',pre:null})
const botoes=(alvo,name)=>alvo.getByRole('button',{name,exact:true})

async function medir(p,tela){
  const [largura,janela]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth])
  assert.ok(largura<=janela+2,tela+' com rolagem horizontal de página. '+largura+' / '+janela)
}

async function sessao(navegador,dispositivo,gestao){
  const contexto=await navegador.newContext({...dispositivo,locale:'pt-BR',timezoneId:'America/Manaus',serviceWorkers:'block'})
  const p=await contexto.newPage()
  p.setDefaultTimeout(10000)
  const erros=[],chaves=[],gravados=new Map(),solicitacoes=[],documentos=[],fechamentos=[],consultas=[]
  const eu=gestao?gestor:tecnico
  const pessoas=[pessoa(tecnico,'Técnica de teste'),pessoa(gestor,'Gestor de teste')]
  const role=gestao?'admin':'technician'
  const user={id:eu,aud:'authenticated',role:'authenticated',email:role+'@fixture.invalid',
    app_metadata:{provider:'email'},user_metadata:{},created_at:agora}
  const token='e30.'+Buffer.from(JSON.stringify({sub:eu,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.fixture'
  const dados={agora,eu,gestor:gestao,medico:false,config:{empresa:'Teste'},pessoas:gestao?pessoas:[pessoas[0]],
    jornadas:[],feriados:[],ausencias:[],marcas:gestao?[{perfil:tecnico,instante:agora,nsr:1}]:[],eventos:[],
    trechos:[],pedidos:[],historico:[],fechamentos:[]}
  const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS',
    'access-control-allow-headers':'*','content-type':'application/json'}
  let logado=false
  p.on('pageerror',e=>erros.push(e.message))
  const base=servidor.resolvedUrls.local[0]
  await contexto.route('**/*',async r=>{
    const req=r.request()
    const url=new URL(req.url()),path=url.pathname
    if(req.url().startsWith(base))return r.continue()
    if(url.origin==='https://api.bcb.gov.br'&&req.method()==='GET')return r.fulfill({status:200,headers,body:'[]'})
    if(url.origin!==host){erros.push('Chamada fora da simulação '+url.origin);return r.abort()}
    if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:{...headers,'access-control-allow-headers':req.headers()['access-control-request-headers']||'*'}})
    const body=req.postData()?req.postDataJSON():{}
    if(path.includes('/ponto'))consultas.push(path)
    let valor
    if(path==='/auth/v1/token'){
      logado=body.email===user.email
      valor={access_token:token,refresh_token:'refresh-simulado',expires_in:3600,token_type:'bearer',user}
    }else if(path==='/auth/v1/user')valor=user
    else if(path==='/rest/v1/profiles')valor=[{id:eu,name:pessoas.find(x=>x.id===eu).nome,role,active:true,must_change_password:false}]
    else if(path==='/rest/v1/rpc/fin_tenho_acesso'||path==='/rest/v1/rpc/vendas_tenho_acesso')valor=false
    else if(path==='/rest/v1/rpc/pcm_management_snapshot')valor={
      as_of:agora,clients:[],equipment:[],contracts:[],cycles:[],occurrences:[],visits:[],
      pending:[],downtime:[],profiles:[],outbox:[],plan_items:[]}
    else if(path==='/rest/v1/rpc/pcm_contract_prices')valor=[]
    else if(req.method()==='GET'&&/^\/rest\/v1\/(?!ponto)[a-z_]+$/.test(path))valor=[]
    else if(path==='/rest/v1/rpc/ponto_interno_dados')valor=dados
    else if(path==='/rest/v1/rpc/ponto_interno_hora')valor=agora
    else if(path==='/rest/v1/rpc/ponto_interno_registrar'){
      const chave=body.chave
      chaves.push(chave)
      if(!gravados.has(chave)){
        const m={perfil:eu,nsr:gravados.size+1,instante:agora,gravado:agora,cpf:'00000000000',nome:'Técnica de teste'}
        gravados.set(chave,m)
        dados.marcas.push(m)
      }
      // Simula a perda de conexão após a confirmação no servidor.
      if(chaves.length===1)return r.abort('failed')
      valor=gravados.get(chave)
    }else if(path==='/rest/v1/rpc/ponto_interno_salvar'){
      solicitacoes.push(body)
      if(body.acao==='jornada')dados.jornadas.push({...body.payload,id:'j1',criado:agora})
      if(body.acao==='feriado')dados.feriados.push(body.payload)
      valor='ok'
    }else if(path==='/functions/v1/ponto-interno-fechar'){
      fechamentos.push(body)
      valor='ok'
    }else if(path==='/functions/v1/ponto-interno-assinar'){
      documentos.push(body)
      return r.fulfill({status:200,headers:{...headers,'content-type':'application/pdf'},body:'%PDF-1.7\n%TESTE\n%%EOF'})
    }else{
      erros.push('Rota inesperada '+path)
      return r.abort()
    }
    return r.fulfill({status:200,headers,body:JSON.stringify(valor)})
  })
  try{
    await p.goto(base)
    await botoes(p,'Esqueci minha senha').waitFor()
    assert.equal(await p.locator('.pt-login').count(),0)
    await p.getByLabel('E-mail',{exact:true}).fill(user.email)
    await p.getByLabel('Senha',{exact:true}).fill('ficticia')
    await botoes(p,'Entrar').click()
    await p.locator('.mv-shell').waitFor()
    assert.equal(logado,true)
    const corpo=p.locator('.pt-root')
    if(!gestao){
      await p.getByText('Área operacional',{exact:true}).waitFor()
      const inicio=p.locator('main')
      const atalho=inicio.getByRole('button',{name:/Meu Ponto/i})
      await atalho.waitFor()
      const caixa=await atalho.boundingBox()
      const avisos=await inicio.locator('.launch-notices').boundingBox()
      console.log('Meu Ponto',caixa.width+' × '+caixa.height+' px, topo '+caixa.y+' px')
      assert.ok(caixa.width>=avisos.width*0.95,'O botão deve acompanhar a largura do painel de avisos')
      assert.ok(caixa.height>=72&&caixa.y<p.viewportSize().height/2,'Meu Ponto deve estar em destaque no topo')
      assert.ok(caixa.y+caixa.height<=avisos.y,'Deve vir antes dos avisos da gestão')
      await atalho.click()
      const aba=botoes(corpo.locator('.pt-tabs'),'Meu Ponto')
      await aba.waitFor()
      await corpo.locator('.pt-notice').getByText('Move Ponto',{exact:true}).waitFor()
      assert.equal(await aba.getAttribute('aria-pressed'),'true')
      assert.equal(await corpo.getByLabel('Funcionário').count(),0)
      assert.match(await corpo.locator('time').innerText(),/^10:00:\d\d$/)
      await medir(p,'Meu Ponto')
      const marcar=botoes(corpo.locator('.pt-watch'),'Entrada')
      await marcar.click()
      await corpo.getByText(/Confira o histórico/).waitFor()
      await marcar.click()
      await corpo.getByText(/Marcação confirmada/).waitFor()
      const recibo=botoes(corpo,'Comprovante')
      await recibo.waitFor()
      assert.equal(chaves.length,2)
      assert.match(chaves[0],/^[0-9a-f-]{36}$/)
      assert.equal(chaves[0],chaves[1])
      assert.equal(gravados.size,1)
      assert.equal(await recibo.count(),1)
      const baixar=p.waitForEvent('download')
      await recibo.click()
      assert.match((await baixar).suggestedFilename(),/comprovante-1\.pdf$/i)
      assert.equal(documentos[0].perfil,eu)
      assert.equal(documentos[0].nsr,1)
      assert.ok(consultas.includes('/rest/v1/rpc/ponto_interno_hora'))
      await botoes(corpo,'Espelho mensal').click()
      await corpo.getByRole('heading',{name:'Meu espelho'}).waitFor()
      await medir(p,'Espelho mensal')
      await botoes(corpo,'Correções e justificativas').click()
      await corpo.getByLabel('Horário solicitado').fill('08:00')
      await corpo.getByLabel('Motivo').fill('Esquecimento')
      await corpo.getByLabel('Justificativa').fill('Início de expediente fictício')
      await botoes(corpo,'Solicitar').click()
      await corpo.getByText(/Alteração registrada/).waitFor()
      assert.equal(solicitacoes.at(-1).acao,'pedido')
      assert.equal(solicitacoes.at(-1).payload.perfil,eu)
      await aba.click()
      await botoes(corpo.locator('.pt-watch'),'Saída para intervalo').waitFor()
      await abrirMenu(p)
      const menu=p.getByRole('navigation',{name:'Menu da área operacional'})
      assert.equal(await botoes(menu,'Gestor de ponto').count(),0)
      await botoes(menu,'Início').click()
      await atalho.waitFor()
    }else{
      const titulo=p.getByRole('heading',{level:1,name:'Administrador',exact:true})
      const menu=p.getByRole('navigation',{name:'Menu do Administrador',exact:true})
      const grupo=async nome=>{
        await abrirMenu(p)
        await abrirGrupo(p,nome)
        assert.equal(await botoes(menu,nome).getAttribute('aria-expanded'),'true')
      }
      await titulo.waitFor()
      await grupo('Painel')
      for(const item of ['Resumo','Agentes','Áreas'])await botoes(menu,item).waitFor()
      await botoes(menu,'Gestor de ponto').click()
      const pagina=nome=>p.getByRole('heading',{level:1,name:'Gestor de ponto · '+nome,exact:true}).waitFor()
      await pagina('Visão geral')
      await corpo.locator('.pt-notice').getByText('Move Ponto',{exact:true}).waitFor()
      await corpo.getByRole('heading',{name:/Equipe em/}).waitFor()
      await medir(p,'Visão geral')
      assert.equal(await corpo.locator('.mv-stat-abrir').count(),11)
      await corpo.getByRole('button',{name:/^Em jornada: 1/}).click()
      await botoes(corpo,'Limpar indicador').waitFor()
      assert.equal(await corpo.locator('#pt-detalhe tbody tr').count(),1)
      await grupo('Gestor de ponto')
      for(const item of ['Visão geral','Controle de ponto','Jornadas de trabalho','Horas extras',
        'Banco de horas','Férias','Afastamentos','Solicitações de correção','Fechamento mensal',
        'Relatórios','Configurações'])await botoes(menu,item).waitFor()
      await botoes(menu,'Controle de ponto').click()
      await pagina('Controle de ponto')
      assert.equal(await corpo.locator('#pt-detalhe').count(),0)
      await corpo.locator('.pt-filters select').selectOption(tecnico)
      await corpo.locator('.pt-filters input[type=date]').first().fill('2027-02-03')
      assert.equal(await corpo.locator('#pt-detalhe > .pt-table tbody tr').count(),1)
      assert.match(await corpo.locator('#pt-detalhe > .pt-table tbody').innerText(),/Técnica de teste/)
      await medir(p,'Controle de ponto')
      await grupo('Gestor de ponto')
      await botoes(menu,'Fechamento mensal').click()
      await pagina('Fechamento mensal')
      await corpo.locator('.pt-filters select').selectOption(tecnico)
      await corpo.locator('.pt-filters input[type=date]').first().fill('2027-02-01')
      p.once('dialog',d=>d.accept())
      await botoes(corpo,'Fechar e enviar para assinatura (1)').click()
      await corpo.getByText(/Espelho enviado para assinatura/).waitFor()
      assert.deepEqual(fechamentos,[{perfis:[tecnico],inicio:'2027-02-01',fim:'2027-02-03'}])
      await grupo('Painel')
      await botoes(menu,'Resumo').click()
      await titulo.waitFor()
      await p.getByRole('region',{name:'Equipamentos ativos',exact:true}).waitFor()
      assert.equal(await corpo.count(),0)
      await medir(p,'Resumo do administrador')
    }
    assert.ok(consultas.includes('/rest/v1/rpc/ponto_interno_dados'))
    assert.deepEqual(erros,[])
    console.log('OK principal',navegador.browserType().name(),role,p.viewportSize().width+' px')
  }catch(e){
    console.error(navegador.browserType().name(),role,erros,(await p.locator('body').innerText()).slice(0,750))
    throw e
  }finally{await contexto.close()}
}

try{
  await servidor.listen()
  for(const [motor,celular] of [[chromium,'Pixel 5'],[webkit,'iPhone 13']]){
    const navegador=await motor.launch({headless:true,executablePath:motor===chromium?process.env.CHROME||undefined:undefined})
    try{
      for(const gestao of [true,false])await sessao(navegador,devices[celular],gestao)
      if(motor===chromium)for(const gestao of [true,false])await sessao(navegador,{viewport:{width:1366,height:850}},gestao)
    }finally{await navegador.close()}
  }
}finally{await servidor.close()}
