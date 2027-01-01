// Executa a função real e o motor real em uma VM sem acesso à rede. Substitui apenas
// a inicialização Deno e o cliente de Auth/RPC do Supabase.
import test from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const pacote=await build({
  entryPoints:[fileURLToPath(new URL('../supabase/functions/ponto-fechar/index.ts',import.meta.url))],
  bundle:true,write:false,format:'iife',platform:'neutral',target:'es2022',
  plugins:[{name:'supabase-isolado',setup(b){
    b.onResolve({filter:/^@supabase\/supabase-js$/},()=>({path:'cliente',namespace:'teste'}))
    b.onLoad({filter:/.*/,namespace:'teste'},()=>({contents:'export const createClient = globalThis.cliente'}))
  }}]
})
const inicio='2027-02-01',fim='2027-02-02'
const origem='https://staging.example.com'
const env={SUPABASE_URL:'https://fechamento.invalid',SUPABASE_ANON_KEY:'publica-ficticia',SUPABASE_SERVICE_ROLE_KEY:'privada-ficticia'}
const base={perfis:['a','b'],inicio,fim}
const dados=()=>({
  eu:'gestor',gestor:true,revisao:'originais-v1',agora:'2027-02-10T15:00:00Z',
  pessoas:[{id:'a',cpf:'00000000001',pre:true},{id:'b',cpf:'00000000002',pre:false},{id:'sem-vinculo',cpf:''}],
  jornadas:[],feriados:[],pedidos:[],fechamentos:[],
  marcas:['08:00','19:00'].map((hora,i)=>({perfil:'a',nsr:i+1,instante:inicio+'T'+hora+':00-03:00'})),
  ausencias:[{perfil:'b',inicio,fim,tipo:'Atestado médico',motivo:'Informação reservada',arquivo:'privado.pdf',abonar:true}]
})

function simular({d=dados(),usuario={id:'gestor'},erroLeitura=null,erroEscrita=null}={}){
  const chamadas=[],clientes=[],publicacoes=[]
  let requisicao
  const Deno={serve:fn=>{requisicao=fn},env:{get:nome=>env[nome]}}
  function cliente(url,chave,opcoes){
    clientes.push(structuredClone({url,chave,opcoes}))
    return {
      auth:{getUser:async jwt=>{
        chamadas.push({chave,metodo:'getUser',jwt})
        return {data:{user:usuario}}
      }},
      rpc:async(metodo,args)=>{
        chamadas.push({chave,metodo})
        if(metodo==='ponto_dados')return {data:structuredClone(d),error:erroLeitura}
        if(metodo==='ponto_publicar_teste'){
          // A RPC recebe JSON, inclusive para os campos opcionais omitidos.
          publicacoes.push(JSON.parse(JSON.stringify(args)))
          return {data:erroEscrita?null:args.lotes.length,error:erroEscrita}
        }
        throw Error('RPC inesperada')
      }
    }
  }
  runInNewContext(pacote.outputFiles[0].text,{Deno,cliente,Response,Headers})
  async function chamar(corpo=base,{origin=origem,method='POST',authorization='Bearer sessao-teste',tamanho}={}){
    const headers=new Headers({origin,'Content-Type':'application/json'})
    if(authorization)headers.set('Authorization',authorization)
    if(tamanho)headers.set('Content-Length',String(tamanho))
    const body=method==='POST'?typeof corpo==='string'?corpo:JSON.stringify(corpo):undefined
    const r=await requisicao(new Request(env.SUPABASE_URL+'/functions/v1/ponto-fechar',{method,headers,body}))
    assert.equal(r.headers.get('cache-control'),'no-store')
    const json=r.status===204?null:await r.json()
    assert.doesNotMatch(JSON.stringify(json),/privada-ficticia|sessao-teste|privado\.pdf|Informação reservada/)
    return {status:r.status,headers:r.headers,json}
  }
  return {chamar,clientes,chamadas,publicacoes}
}

test('fechamento · preflight, origem, método e autorização antes da consulta',async()=>{
  const s=simular()
  for(const origin of [origem,'http://localhost:5173','http://127.0.0.1:4312']){
    const r=await s.chamar(base,{origin,method:'OPTIONS'})
    assert.equal(r.status,204)
    assert.equal(r.headers.get('access-control-allow-origin'),origin)
  }
  const bloqueio=await s.chamar(base,{origin:origem+'.invalid'})
  assert.equal(bloqueio.status,403)
  assert.equal(bloqueio.headers.get('access-control-allow-origin'),null)
  assert.equal((await s.chamar(base,{method:'GET'})).status,405)
  for(const authorization of ['', 'Basic incorreto','Bearer um dois']){
    assert.equal((await s.chamar(base,{authorization})).status,401)
  }
  assert.equal(s.clientes.length,0)
})
test('fechamento · sessão expirada, perfil indevido e erro de leitura nunca usam a credencial de publicação',async()=>{
  for(const [op,status] of [
    [{usuario:null},401],[{d:null},403],[{d:{...dados(),gestor:false}},403],
    [{d:{...dados(),eu:'outro'}},403],[{erroLeitura:{message:'Informação reservada'}},403]
  ]){
    const s=simular(op)
    assert.equal((await s.chamar({...base,gestor:true,eu:'gestor'})).status,status)
    assert.deepEqual(s.clientes.map(x=>x.chave),[env.SUPABASE_ANON_KEY])
    assert.equal(s.publicacoes.length,0)
    if(status===401)assert.deepEqual(s.chamadas.map(x=>x.metodo),['getUser'])
  }
})
test('fechamento · lote inválido é recusado por inteiro antes da publicação',async()=>{
  const s=simular()
  for(const op of [
    {inicio:'2027-02-29'}, {fim:'2027-01-31'}, {fim:'2028-02-02'}, {inicio:'01/02/2027'},
    {perfis:null},{perfis:[]},{perfis:'a'},{perfis:['a','a']},{perfis:['a','alheio']},{perfis:['sem-vinculo']}
  ])assert.equal((await s.chamar({...base,...op})).status,422)
  assert.equal((await s.chamar('{')).status,422)
  assert.equal((await s.chamar(base,{tamanho:8193})).status,413)
  assert.equal(s.publicacoes.length,0)
  assert.ok(s.clientes.every(x=>x.chave===env.SUPABASE_ANON_KEY))
  const pessoas=Array.from({length:101},(_,i)=>({id:String(i),cpf:'00000000001'}))
  const grande=simular({d:{...dados(),pessoas}})
  assert.equal((await grande.chamar({...base,perfis:pessoas.map(x=>x.id)})).status,422)
  assert.equal(grande.publicacoes.length,0)
})
test('fechamento · recalcula o lote, ignora valores adulterados e protege dados médicos',async()=>{
  const s=simular()
  const r=await s.chamar({...base,operador:'falso',revisao:'forjada',versao:'oficial',dias:[{extra:99999}],
    marcas:[],lotes:[{perfil:'alheio'}],agora:'2000-01-01T00:00:00Z',ausencias:[],gestor:false})
  assert.equal(r.status,200)
  assert.deepEqual(r.json,{publicados:2})
  assert.deepEqual(s.chamadas,[
    {chave:env.SUPABASE_ANON_KEY,metodo:'getUser',jwt:'sessao-teste'},
    {chave:env.SUPABASE_ANON_KEY,metodo:'ponto_dados'},
    {chave:env.SUPABASE_SERVICE_ROLE_KEY,metodo:'ponto_publicar_teste'}
  ])
  assert.equal(s.clientes[0].opcoes.global.headers.Authorization,'Bearer sessao-teste')
  assert.equal(s.clientes[1].opcoes.global,undefined)
  assert.equal(s.publicacoes.length,1)
  const [{operador,revisao,lotes}]=s.publicacoes
  assert.equal(operador,'gestor')
  assert.equal(revisao,'originais-v1')
  assert.deepEqual(lotes.map(x=>x.perfil),['a','b'])
  for(const l of lotes){
    assert.equal(l.versao,'0.1.0-teste.1')
    assert.equal(l.inicio,inicio)
    assert.equal(l.fim,fim)
    assert.deepEqual(l.dias.map(x=>x.data),[inicio,fim])
  }
  const [a,b]=lotes
  assert.equal(a.dias[0].trabalhado,36000)
  assert.equal(a.dias[0].extra,3600)
  assert.deepEqual(a.dias[0].marcas.map(m=>m.fonte),['O','P','P','O'])
  assert.equal(a.dias[1].falta,32400)
  assert.ok(b.dias.every(dia=>dia.ausencia==='Ausência'&&dia.previsto===0&&dia.falta===0))
  assert.doesNotMatch(JSON.stringify(lotes),/médico|Informação reservada|privado\.pdf|forjada|alheio/)
})
test('fechamento · uma nova tentativa lê a revisão e as decisões de tratamento atuais',async()=>{
  const d=dados(),s=simular({d}),corpo={perfis:['a'],inicio,fim:inicio}
  assert.equal((await s.chamar(corpo)).status,200)
  d.revisao='tratamento-v2'
  d.pedidos.push({id:'p1',perfil:'a',data:inicio,acao:'substituir',nsr:2,hora:'18:00',motivo:'Conferido',status:'aprovado',criado:d.agora})
  assert.equal((await s.chamar(corpo)).status,200)
  const [antes,depois]=s.publicacoes
  assert.equal(antes.lotes[0].dias[0].extra,3600)
  assert.equal(depois.lotes[0].dias[0].extra,0)
  assert.equal(depois.revisao,'tratamento-v2')
  const marcas=depois.lotes[0].dias[0].marcas
  assert.ok(marcas.some(x=>x.nsr===2&&x.tipo==='D'&&x.fonte==='O'))
  assert.ok(marcas.some(x=>x.nsr===2&&x.tipo==='S'&&x.fonte==='I'))
})
test('fechamento · conflito de revisão e erro interno não simulam sucesso nem repetem o lote',async()=>{
  for(const erroEscrita of [{code:'P0001',message:'Dados alterados durante o cálculo. Atualize a tela.'},
    {code:'P0001',message:'Período já fechado.'},{code:'40001',message:'Informação reservada'}]){
    const s=simular({erroEscrita})
    const r=await s.chamar()
    assert.equal(r.status,409)
    assert.equal(r.json.error,erroEscrita.code==='P0001'?erroEscrita.message:'Não foi possível gravar o lote. Atualize e confira o período.')
    assert.equal(s.publicacoes.length,1)
  }
})
