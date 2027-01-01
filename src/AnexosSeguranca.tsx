import {useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {reduzirFoto} from './reduzirFoto';

const BUCKET='pcm-safety';
export type Anexo={id:number;record_id:number;path:string;created_at:string};
type Arquivo={id:number;path:string};

/** null: o banco ainda não tem a tabela. 'falha': não dá para dizer que não há anexo. */
export async function lerAnexos(db:SupabaseClient):Promise<Anexo[]|'falha'|null>{
 const r=await db.from('safety_files').select('id,record_id,path,created_at').order('id',{ascending:false}).limit(1000);
 return r.error?(['PGRST205','42P01'].includes(r.error.code)?null:'falha'):(r.data??[]) as Anexo[];
}

/** O endereço vale dois minutos; o link aparece depois do toque, sem janela bloqueada pelo navegador. */
export function VerAnexos({db,anexos,bucket=BUCKET}:{db:SupabaseClient;anexos:Arquivo[];bucket?:string}){
 const [urls,setUrls]=useState<Record<number,string>>({}),[erro,setErro]=useState(false);
 const preparar=async(a:Arquivo)=>{setErro(false);const r=await db.storage.from(bucket).createSignedUrl(a.path,120);if(r.error)setErro(true);else setUrls(u=>({...u,[a.id]:r.data.signedUrl}))};
 if(!anexos.length)return null;
 return <div className="list-tools">{anexos.map((a,i)=>{const nome=(a.path.endsWith('.pdf')?'PDF':'foto')+(anexos.length>1?' '+(anexos.length-i):'');
  return urls[a.id]?<a key={a.id} href={urls[a.id]} target="_blank" rel="noreferrer">Abrir {nome}</a>:<button key={a.id} type="button" className="secondary-action" onClick={()=>void preparar(a)}>Ver {nome}</button>})}
  {erro&&<p role="alert">Não foi possível abrir o anexo. Confira a conexão.</p>}</div>;
}

/** PDF vai como está (até 5 MB); foto é reduzida. O arquivo sobe primeiro e só então é vinculado pela função. */
export async function subirArquivo(db:SupabaseClient,bucket:string,pasta:number|string,arquivo:File,vincular:(caminho:string)=>PromiseLike<{error:{code?:string;message:string}|null}>){
 const pdf=arquivo.type==='application/pdf';
 if(pdf&&arquivo.size>5_242_880)throw Error('O PDF passa de 5 MB. Reduza antes de anexar.');
 const corpo=pdf?arquivo:new Blob([(await reduzirFoto(arquivo)).bytes],{type:'image/jpeg'});
 const caminho=pasta+'/'+crypto.randomUUID()+(pdf?'.pdf':'.jpg');
 const envio=await db.storage.from(bucket).upload(caminho,corpo,{contentType:pdf?'application/pdf':'image/jpeg'});
 if(envio.error)throw Error('Não foi possível enviar o arquivo. Confira a conexão.');
 const {error}=await vincular(caminho);
 if(error)throw Error(error.code==='P0001'?error.message+'.':'O arquivo foi enviado, mas não ficou vinculado. Tente de novo.');
}
export const enviarAnexo=(db:SupabaseClient,registro:number,arquivo:File)=>
 subirArquivo(db,BUCKET,registro,arquivo,caminho=>db.rpc('pcm_add_safety_file',{p_record:registro,p_path:caminho}));
