import {ponto} from './ambiente.ts'
import type {SupabaseClient} from '@supabase/supabase-js'
import type {Dados} from './modelo.ts'

export async function documento(db:SupabaseClient,tipo:'afd'|'aej'|'comprovante'|'espelho'|'atestado',dados:Dados,perfil:string,inicio:string,fim:string,nsr?:number,mostrar?:(b:Blob)=>void):Promise<void>{
  if(!dados.gestor&&(perfil!==dados.eu||!['comprovante','espelho'].includes(tipo)))throw Error('Acesso indisponível para este documento.')
  const {data,error,response}=await db.functions.invoke(ponto.assinar,{body:{tipo,perfil,inicio,fim,nsr}})
  if(error||!(data instanceof Blob)||!data.size){
    const aviso=await response?.json().catch(()=>null)
    throw Error(typeof aviso?.error==='string'?aviso.error:'Não foi possível gerar o documento. Verifique sua conexão e tente novamente.')
  }
  if(mostrar){mostrar(data);return}
  const fiscal=tipo==='afd'||tipo==='aej'
  const url=URL.createObjectURL(data),link=document.createElement('a')
  link.href=url
  link.download='Move-Ponto-'+tipo+(nsr?'-'+nsr:inicio&&fim?'-'+inicio+'-'+fim:'')+(fiscal?'.zip':'.pdf')
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),60000)
}
