// Segunda proteção contra ações não intencionais na prévia. Autorizações efetivas ficam no Supabase.
export function somentePiloto(base:typeof fetch):typeof fetch{
 return (input,init)=>{
  const req=new Request(input,init), path=new URL(req.url).pathname
  if(/^\/auth\/v1\/(user|logout|token)$/.test(path) ||
    /^\/rest\/v1\/rpc\/(ponto_(registrar|dados|hora|salvar)|fin_tenho_acesso|vendas_tenho_acesso)$/.test(path) ||
    (/^\/rest\/v1\/[a-z_]+$/.test(path)&&['HEAD','GET'].includes(req.method)) ||
    /^\/storage\/v1\/object\/(authenticated\/)?ponto-teste\//.test(path) ||
    path==='/functions/v1/ponto-assinar'||path==='/functions/v1/ponto-fechar')return base(input,init)
  return Promise.resolve(Response.json({message:'Ação indisponível na prévia do Ponto.'},{status:403}))
 }
}
