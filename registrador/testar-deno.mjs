// Reproduz o bundle de produção no Deno, com rede e segredos desabilitados.
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const cwd=fileURLToPath(new URL('../',import.meta.url))
const pacote=JSON.parse(execFileSync(process.execPath,['registrador/empacotar.mjs'],{cwd,encoding:'utf8'}))
const cabecalho=`
let handler,permissao='admin'
Deno.serve=fn=>{handler=fn}
Deno.env.get=k=>({SUPABASE_URL:'https://teste.invalid',SUPABASE_ANON_KEY:'chave-teste-local'}[k])
const cpfTeste='00000000001',perfilTeste='00000000-0000-4000-8000-000000000001'
const marcaTeste={perfil:perfilTeste,nome:'Funcionário de teste',cpf:cpfTeste,nsr:1,instante:'2026-12-01T11:00:00Z',gravado:'2026-12-01T11:00:00Z'}
marcaTeste.hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('00000000172026-12-01T08:00:00-03000'+cpfTeste+'2026-12-01T08:00:00-0300020'))),v=>v.toString(16).padStart(2,'0')).join('')
const respostaTeste={
 eu:perfilTeste,agora:'2026-12-01T22:00:00Z',config:{empresa:'Teste'},marcas:[marcaTeste],
 pessoas:[{id:perfilTeste,nome:marcaTeste.nome,cpf:cpfTeste,ativo:true}],
 eventos:[{nsr:1,tipo:7,instante:marcaTeste.instante,dados:marcaTeste}],
 jornadas:[],pedidos:[],feriados:[],ausencias:[],fechamentos:[]
}
globalThis.fetch=async (url,init)=>{
 const req=new Request(url,init)
 if(req.headers.get('Authorization')!=='Bearer teste-local')return Response.json({error:'Sessão inválida'},{status:401})
 if(req.url==='https://teste.invalid/auth/v1/user')return Response.json({id:perfilTeste})
 if(req.url==='https://teste.invalid/rest/v1/rpc/ponto_dados')return Response.json(permissao==='sem-acesso'?null:{...respostaTeste,gestor:permissao==='admin'})
 throw Error('Acesso imprevisto em teste local')
}
`
const verificar=`
async function ensaio(tipo,status,op={}){
 const {token='teste-local',origin='http://localhost:5173',method='POST',...args}=op
 const pedido={tipo,perfil:perfilTeste,inicio:'2026-12-01',fim:'2026-12-01',...args}
 const req=new Request('https://teste.invalid/functions/v1/ponto-assinar',{method,headers:{origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(pedido)})
 const r=await handler(req)
 if(r.status!==status)throw Error(tipo+' · HTTP '+r.status+' · '+(await r.text()).slice(0,120))
 if(r.headers.get('cache-control')!=='private, no-store')throw Error('Resposta sem proteção de cache')
 if(status===200) {
   const arquivo=new Uint8Array(await r.arrayBuffer())
   const assinatura=['afd','aej'].includes(tipo)?'PK':'%PDF'
   if(!new TextDecoder().decode(arquivo.slice(0,4)).startsWith(assinatura))throw Error('Formato inválido')
 }
 console.log(tipo,permissao,status,'ok')
}
await ensaio('afd',204,{method:'OPTIONS'})
await ensaio('afd',403,{origin:'https://site.invalid'})
await ensaio('afd',401,{token:'invalido'})
await ensaio('afd',422,{bytes:'proibido'})
permissao='sem-acesso'
await ensaio('espelho',403)
permissao='funcionario'
await ensaio('comprovante',422,{perfil:'outro',nsr:1})
await ensaio('afd',422)
await ensaio('aej',422)
await ensaio('comprovante',200,{nsr:1})
await ensaio('espelho',200)
permissao='admin'
await ensaio('atestado',200)
await ensaio('afd',200)
await ensaio('aej',200)
`
execFileSync(process.env.DENO||'deno',['run','--cached-only','--no-lock','--node-modules-dir=manual','-'],{
  cwd,input:cabecalho+'\n'+pacote.files[0].content+'\n'+verificar,stdio:['pipe','inherit','inherit']
})
