// Sonda de leitura para homologação. Não disciplina relógios nem autoriza marcações.
import {createSocket} from 'node:dgram'
import {pathToFileURL} from 'node:url'

const servidores=['200.20.186.75','200.20.186.94','200.20.224.100','200.20.224.101']
const projeto='https://your-project-ref.supabase.co'
const limiteMs=30_000
const epoca=2_208_988_800
const escala=2**32

export function consultaNtp(ms){
  const pacote=Buffer.alloc(48)
  pacote[0]=0x23 // NTPv4, cliente
  pacote.writeUInt32BE((Math.floor(ms/1000)+epoca)%escala,40)
  pacote.writeUInt32BE(Math.floor((ms%1000)*escala/1000),44)
  return pacote
}

function ler(pacote,pos,referencia){
  const segundos=pacote.readUInt32BE(pos)
  const fracao=pacote.readUInt32BE(pos+4)
  if(!segundos&&!fracao) throw new Error('Campo NTP vazio')
  // O contador de segundos se repete em 2036. Usar a era mais próxima.
  const era=Math.round((referencia/1000+epoca-segundos)/escala)
  return (segundos+era*escala-epoca+fracao/escala)*1000
}

export function interpretarNtp(resposta,consulta,envio,chegada){
  const versao=(resposta[0]>>3)&7
  if(resposta.length<48 || (resposta[0]>>6)===3 || ![3,4].includes(versao) || (resposta[0]&7)!==4 ||
    resposta[1]<1 || resposta[1]>15 || !resposta.subarray(24,32).equals(consulta.subarray(40,48)))
    throw new Error('Resposta NTP inválida ou sem sincronismo')
  const recebido=ler(resposta,32,envio)
  const transmitido=ler(resposta,40,envio)
  const viagem=chegada-envio-(transmitido-recebido)
  const dispersao=resposta.readUInt32BE(8)*1000/65536
  const atraso=Math.max(0,resposta.readInt32BE(4)*1000/65536)
  if(transmitido<recebido||viagem< -1||viagem>4000||dispersao>1000||atraso>2000)
    throw new Error('Amostra NTP imprecisa')
  return {desvio:(recebido-envio+transmitido-chegada)/2,erro:Math.max(0,viagem)/2+dispersao+atraso/2+1}
}

function consultar(ip,relogio){
  return new Promise((resolve,reject)=>{
    const socket=createSocket('udp4')
    let concluido=false
    const terminar=valor=>{
      if(concluido)return
      concluido=true
      clearTimeout(timer)
      socket.close()
      if(valor)resolve(valor)
      else reject(new Error('Sem amostra NTP válida'))
    }
    const timer=setTimeout(()=>terminar(),4000)
    socket.once('error',()=>terminar())
    // Socket conectado só aceita datagramas do endereço e porta consultados.
    socket.connect(123,ip,()=>{
      if(concluido)return
      const envio=relogio(), pacote=consultaNtp(envio)
      socket.once('message',resposta=>{
        try{terminar(interpretarNtp(resposta,pacote,envio,relogio()))}
        catch{terminar()}
      })
      socket.send(pacote)
    })
  })
}

function papel(token){
  try{return JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8')).role}
  catch{return undefined}
}

export function credenciais(env){
  const url=env.SUPABASE_URL||env.VITE_SUPABASE_URL
  const publica=env.SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_PUBLISHABLE_KEY
  const jwt=env.PONTO_USUARIO_JWT
  // Evita envio acidental de credenciais a outro projeto ou uso de service_role.
  if(![projeto,projeto+'/'].includes(url)||!publica||
      !(publica.startsWith('sb_publishable_')||papel(publica)==='anon')||
      papel(jwt)!=='authenticated') throw new Error('Configuração do monitor inválida')
  return {apikey:publica,Authorization:'Bearer '+jwt,'Content-Type':'application/json'}
}

async function horaBanco(headers,relogio){
  const envio=relogio()
  const resposta=await fetch(projeto+'/rest/v1/rpc/ponto_hora',{
    method:'POST',headers,body:'{}',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)
  })
  if(!resposta.ok) throw new Error('Leitura da hora indisponível')
  const valor=await resposta.json()
  const fim=relogio()
  if(typeof valor!=='string'||!Number.isFinite(Date.parse(valor))||fim-envio>5000)
    throw new Error('Amostra do banco inválida')
  return {desvio:Date.parse(valor)-(envio+fim)/2,erro:(fim-envio)/2+1}
}

export function avaliarHora(banco,amostras){
  const resultado={status:'inconclusivo',limiteMs,amostras:amostras.length}
  if(!banco||amostras.length<2)return resultado
  const offsets=amostras.map(a=>a.desvio)
  if(Math.max(...offsets)-Math.min(...offsets)>1000)return resultado
  const min=Math.min(...amostras.map(a=>a.desvio-a.erro))
  const max=Math.max(...amostras.map(a=>a.desvio+a.erro))
  const desvio=banco.desvio-(min+max)/2
  const erro=banco.erro+(max-min)/2
  if(Math.abs(desvio)+erro<=limiteMs) resultado.status='dentro'
  if(Math.abs(desvio)-erro>limiteMs) resultado.status='fora'
  return {...resultado,desvioMs:Math.round(desvio),incertezaMs:Math.ceil(erro)}
}

async function executar(){
  let headers
  try{headers=credenciais(process.env)}
  catch{
    console.error('Monitor inconclusivo. Confira URL, chave pública e JWT de usuário do piloto.')
    return 2
  }
  const origem=Date.now(),base=performance.now()
  const relogio=()=>origem+(performance.now()-base)
  const [banco,...ntp]=await Promise.allSettled([
    horaBanco(headers,relogio),...servidores.map(ip=>consultar(ip,relogio))
  ])
  const medicao=avaliarHora(banco.value,ntp.filter(a=>a.status==='fulfilled').map(a=>a.value))
  console.log(JSON.stringify({...medicao,rpc:banco.status==='fulfilled',observadoEm:new Date().toISOString()}))
  return medicao.status==='dentro'?0:medicao.status==='fora'?1:2
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{process.exitCode=await executar()}
  catch{
    // Erros do cliente HTTP podem conter cabeçalhos. Manter a mensagem fixa.
    console.error('Medição inconclusiva. Verifique a rede e o acesso de leitura.')
    process.exitCode=2
  }
}
