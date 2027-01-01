import {createClient} from '@supabase/supabase-js'
import {consultar,publicar,origemPermitida,interno} from '../../../registrador/ambiente.ts'
import {calcular} from '../../../src/ponto/motor.ts'
import type {Dados} from '../../../src/ponto/modelo.ts'

Deno.serve(async req=>{
 const origin=req.headers.get('origin')||''
 const headers=new Headers({'Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'})
 const fail=(status:number,error:string)=>Response.json({error},{status,headers})
 if(origin&&!origemPermitida(origin))return fail(403,'Origem não autorizada.')
 if(origin)headers.set('Access-Control-Allow-Origin',origin)
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST')return fail(405,'Método inválido.')
 const auth=req.headers.get('authorization')??''
 if(!/^Bearer \S+$/i.test(auth))return fail(401,'Autenticação necessária.')
 const url=Deno.env.get('SUPABASE_URL')!
 const options={auth:{persistSession:false,autoRefreshToken:false}}
 try{
  const db=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{...options,global:{headers:{Authorization:auth}}})
  const {data:{user}}=await db.auth.getUser(auth.slice(7))
  if(!user)return fail(401,'Sessão expirada.')
  const r=await db.rpc(consultar)
  const d=r.data as Dados & {revisao:string}
  if(r.error||d?.eu!==user.id||!d.gestor)return fail(403,'Acesso restrito à gestão.')
  if(Number(req.headers.get('content-length'))>8192)return fail(413,'Lote muito grande.')
  const {perfis,inicio,fim}=await req.json()
  const valido=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
  if(!valido(inicio)||!valido(fim)||inicio>fim||Date.parse(fim)-Date.parse(inicio)>365*86400000||
    !Array.isArray(perfis)||!perfis.length||perfis.length>100||new Set(perfis).size!==perfis.length||
    perfis.some(id=>!d.pessoas.some(p=>p.id===id&&(p.cpf||(interno&&p.ativo===true)))))return fail(422,'Revise o período e os participantes.')
  const lotes=perfis.map((perfil:string)=>({perfil,inicio,fim,versao:interno?'0.1.0-interno.1':'0.1.0-teste.1',dias:calcular(d,perfil,inicio,fim).map(dia=>({...dia,ausencia:dia.ausencia?'Ausência':undefined}))}))
  const server=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,options)
  const res=await server.rpc(publicar,{operador:user.id,revisao:d.revisao,lotes})
  if(res.error)return fail(409,res.error.code==='P0001'?res.error.message:'Não foi possível gravar o lote. Atualize e confira o período.')
  return Response.json({publicados:res.data},{headers})
 }catch{return fail(422,'Falha ao processar o fechamento. Confira as datas e os vínculos.')}
})
