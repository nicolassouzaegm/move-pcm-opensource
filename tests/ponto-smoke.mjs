// Aplicativo completo em Vite local. O tráfego Supabase é inteiramente simulado.
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {chromium,webkit,devices} from 'playwright'
import {abrirMenu} from './_menu.mjs'

const host='https://pcm-browser-test.invalid'
const supabase={
  VITE_PONTO_TESTE:'1',VITE_SUPABASE_URL:host,VITE_SUPABASE_PUBLISHABLE_KEY:'publica-ficticia'
}
const servidor=await createServer({
  cacheDir:'node_modules/.vite-ponto-smoke',
  server:{host:'127.0.0.1',port:4198,strictPort:true,hmr:false},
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
  const erros=[],chaves=[],gravados=new Map(),solicitacoes=[],documentos=[]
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
    if(url.origin!==host){erros.push('Chamada fora da simulação '+url.origin);return r.abort()}
    if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:{...headers,'access-control-allow-headers':req.headers()['access-control-request-headers']||'*'}})
    const body=req.postData()?req.postDataJSON():{}
    let valor
    if(path==='/auth/v1/token'){
      logado=body.email===user.email
      valor={access_token:token,refresh_token:'refresh-simulado',expires_in:3600,token_type:'bearer',user}
    }else if(path==='/auth/v1/user')valor=user
    else if(path==='/rest/v1/profiles')valor=[{id:eu,name:pessoas.find(x=>x.id===eu).nome,role,active:true,must_change_password:false}]
    else if(path==='/rest/v1/rpc/fin_tenho_acesso'||path==='/rest/v1/rpc/vendas_tenho_acesso')valor=false
    else if(path==='/rest/v1/rpc/ponto_dados')valor=dados
    else if(path==='/rest/v1/rpc/ponto_hora')valor=agora
    else if(path==='/rest/v1/rpc/ponto_registrar'){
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
    }else if(path==='/rest/v1/rpc/ponto_salvar'){
      solicitacoes.push(body)
      if(body.acao==='jornada')dados.jornadas.push({...body.payload,id:'j1',criado:agora})
      if(body.acao==='feriado')dados.feriados.push(body.payload)
      valor='ok'
    }else if(path==='/functions/v1/ponto-assinar'){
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
    await p.getByText(/Move Ponto · TESTE/).first().waitFor()
    await p.getByLabel('E-mail',{exact:true}).fill(user.email)
    await p.getByLabel('Senha',{exact:true}).fill('ficticia')
    await botoes(p,'Entrar').click()
    await p.locator('.mv-shell').waitFor()
    assert.equal(logado,true)
    const corpo=p.locator('.pt-root')
    if(!gestao){
      await p.locator('section').getByRole('button',{name:'Meu Ponto',exact:true}).click()
      const btn=botoes(corpo,'Registrar ponto')
      await btn.waitFor()
      await medir(p,'Meu Ponto')
      assert.match(await corpo.locator('time').innerText(),/^10:00:\d\d$/)
      assert.equal(await corpo.getByLabel('Funcionário').count(),0)
      await btn.click()
      await corpo.getByText(/Confira o histórico/).waitFor()
      await btn.click()
      await corpo.getByText(/Marcação confirmada/).waitFor()
      await botoes(corpo,'Comprovante').waitFor()
      assert.equal(chaves.length,2)
      assert.match(chaves[0],/^[0-9a-f-]{36}$/)
      assert.equal(chaves[0],chaves[1])
      assert.equal(gravados.size,1)
      assert.equal(await botoes(corpo,'Comprovante').count(),1)
      assert.equal(await p.evaluate(id=>localStorage.getItem('ponto.pendente.'+id),eu),null)
      const baixar=p.waitForEvent('download')
      await botoes(corpo,'Comprovante').click()
      assert.equal((await baixar).suggestedFilename(),'Move-Ponto-TESTE-comprovante-1.pdf')
      assert.equal(documentos[0].perfil,eu)
      assert.equal(documentos[0].nsr,1)
      await contexto.setOffline(true)
      await corpo.getByText(/A marcação exige internet/).waitFor()
      assert.ok(await btn.isDisabled())
      await contexto.setOffline(false)
      await p.locator('.pt-watch button:enabled').waitFor()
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
      await medir(p,'Correções')
    }else{
      const entrar=async nome=>{
        await abrirMenu(p)
        await botoes(p.getByRole('navigation',{name:'Departamento Pessoal'}),nome).click()
      }
      await corpo.getByRole('heading',{name:/Equipe em/}).waitFor()
      await medir(p,'Visão geral')
      assert.equal(await corpo.locator('.mv-stat-abrir').count(),11)
      await corpo.getByRole('button',{name:/^Em jornada: 1/}).click()
      await botoes(corpo,'Limpar indicador').waitFor()
      assert.equal(await corpo.locator('#pt-detalhe tbody tr').count(),1)
      await entrar('Controle de ponto')
      await corpo.locator('.pt-filters select').selectOption(tecnico)
      await corpo.locator('.pt-filters input[type=date]').first().fill('2027-02-03')
      assert.equal(await corpo.locator('#pt-detalhe tbody tr').count(),1)
      assert.match(await corpo.locator('#pt-detalhe tbody').innerText(),/Técnica de teste/)
      await medir(p,'Controle')
      await entrar('Jornadas de trabalho')
      await corpo.getByLabel('Aplicar a').selectOption(tecnico)
      await corpo.getByLabel('Fim, se temporária').fill('2027-02-28')
      await corpo.getByLabel('Pré-assinalar intervalos').check()
      await corpo.getByLabel('Habilitar banco').check()
      const enviar=botoes(corpo,'Salvar nova versão')
      assert.ok(await enviar.isDisabled())
      await corpo.getByLabel('Identificação do acordo').fill('Teste')
      await corpo.getByLabel('Modalidade').selectOption('individual')
      await corpo.getByLabel('Vencimento do acordo').fill('2027-08-04')
      assert.ok(await enviar.isDisabled())
      await corpo.getByLabel('Vencimento do acordo').fill('2027-08-03')
      assert.ok(await enviar.isEnabled())
      await corpo.getByLabel('Segunda • saída',{exact:true}).fill('17:00')
      assert.ok(await enviar.isDisabled())
      await corpo.getByLabel('Horas semanais').fill('43')
      await enviar.click()
      await botoes(corpo,'Usar como modelo').waitFor()
      const j=solicitacoes.at(-1)
      assert.equal(j.acao,'jornada')
      assert.equal(j.payload.pre,true)
      assert.equal(j.payload.perfil,tecnico)
      assert.equal(j.payload.banco,true)
      assert.equal(j.payload.horas,43)
      await corpo.getByLabel('Data do feriado').fill('2027-02-05')
      await corpo.getByLabel('Nome do feriado').fill('Feriado local')
      await botoes(corpo,'Salvar feriado').click()
      await corpo.getByText('Calendário atualizado.').waitFor()
      assert.equal(solicitacoes.at(-1).payload.nome,'Feriado local')
      await medir(p,'Jornadas')
      await entrar('Configurações')
      await corpo.getByText(/OFICIAL bloqueado/).waitFor()
      assert.equal(await corpo.locator('input[name="inpi"]').inputValue(),'')
      await corpo.getByLabel('Funcionário').selectOption(tecnico)
      await botoes(corpo,'Salvar vínculo').click()
      await corpo.getByText(/Alteração registrada/).waitFor()
      assert.equal(solicitacoes.at(-1).acao,'perfil')
      assert.equal(solicitacoes.at(-1).payload.perfil,tecnico)
      await medir(p,'Configurações')
      await entrar('Meu Ponto')
      await botoes(corpo,'Registrar ponto').waitFor()
      await medir(p,'Meu Ponto do gestor')
    }
    assert.deepEqual(erros,[])
    console.log('OK',navegador.browserType().name(),role,p.viewportSize().width+' px')
  }catch(e){
    console.error(navegador.browserType().name(),role,erros,(await p.locator('body').innerText()).slice(0,520))
    throw e
  }finally{await contexto.close()}
}

try{
  await servidor.listen()
  for(const [motor,celular] of [[chromium,'Pixel 5'],[webkit,'iPhone 13']]){
    const navegador=await motor.launch({headless:true})
    try{
      for(const gestao of [false,true])await sessao(navegador,devices[celular],gestao)
      if(motor===chromium)await sessao(navegador,{viewport:{width:1366,height:850}},true)
    }finally{await navegador.close()}
  }
}finally{await servidor.close()}
