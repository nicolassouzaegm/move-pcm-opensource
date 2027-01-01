// Empacotar com node registrador/empacotar.mjs. Entrada limitada a identificadores.
// Os bytes são sempre produzidos aqui com a identidade e as permissões do solicitante.
import {createClient} from '@supabase/supabase-js'
import {interno,consultar,origemPermitida} from '../../../registrador/ambiente.ts'
import {ErroDocumento} from '../../../registrador/leiaute.ts'
import logo from '../../../public/logo-move.svg'
import {emitir,pedido} from './emitir.ts'

Deno.serve(async req=>{
  const origem=req.headers.get('origin')||''
  const permitida=origemPermitida(origem)
  const headers=new Headers({'Cache-Control':'private, no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'})
  if(origem&&!permitida)return new Response(null,{status:403,headers})
  if(permitida)headers.set('Access-Control-Allow-Origin',origem)
  headers.set('Access-Control-Allow-Headers','authorization, apikey, content-type, x-client-info')
  headers.set('Access-Control-Allow-Methods','POST, OPTIONS')
  const erro=(status:number,message:string)=>Response.json({error:message},{status,headers})
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
  if(req.method!=='POST')return erro(405,'Método inválido.')
  const auth=req.headers.get('authorization')||''
  if(!/^Bearer \S+$/i.test(auth))return erro(401,'Entre novamente.')
  if(!req.headers.get('content-type')?.startsWith('application/json') || Number(req.headers.get('content-length'))>1024)return erro(400,'Pedido inválido.')
  try{
    const stream=req.body?.getReader()
    if(!stream)return erro(400,'Pedido vazio.')
    let corpo=''
    const dec=new TextDecoder()
    while(true){
      const {value,done}=await stream.read()
      if(done)break
      if(value.length+corpo.length>1024){await stream.cancel();return erro(413,'Pedido excede o tamanho permitido.')}
      corpo+=dec.decode(value,{stream:true})
    }
    const p=pedido(JSON.parse(corpo+dec.decode()))
    const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{
      global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}
    })
    const {data:{user},error}=await db.auth.getUser(auth.slice(7))
    if(error||!user)return erro(401,'Sessão inválida.')
    const r=await db.rpc(consultar)
    if(r.error)return erro(503,'Falha ao consultar os dados do ponto.')
    const d=r.data
    if(!d||d.eu!==user.id)return erro(403,'Acesso indisponível.')
    if(d.gestor&&d.certificado)d.config.certificado=d.certificado
    if(interno&&p.tipo==='espelho'&&(d.gestor||p.perfil===user.id)){
      const f=d.fechamentos.find((x:import('../../../src/ponto/modelo.ts').Fechamento)=>x.perfil===p.perfil&&!x.reaberto&&x.inicio===p.inicio&&x.fim===p.fim)
      if(f?.ciencia){
        const assinatura=await db.rpc('ponto_assinatura',{fechamento:f.id})
        if(assinatura.error)return erro(503,'Falha ao consultar assinatura.')
        f.assinatura=assinatura.data
      }
    }
    const bytes=await emitir(d,p,logo)
    headers.set('Content-Type',['aej','afd'].includes(p.tipo)?'application/octet-stream':'application/pdf')
    return new Response(bytes,{headers})
  }catch(e){
    if(e instanceof ErroDocumento)return erro(422,e.message)
    if(e instanceof SyntaxError)return erro(400,'Pedido inválido.')
    return erro(500,'Não foi possível emitir o documento.')
  }
})
