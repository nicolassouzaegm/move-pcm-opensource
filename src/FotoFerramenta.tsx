import {useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {reduzirFoto} from './reduzirFoto';

const BUCKET='pcm-tools';

/** Abre a foto por um endereço que vence em dois minutos. Sem foto, não aparece nada. */
export function VerFoto({db,caminho,nome}:{db:SupabaseClient;caminho?:string;nome:string}){
 const [url,setUrl]=useState(''),[erro,setErro]=useState(false);
 if(!caminho)return null;
 const abrir=async()=>{setErro(false);const r=await db.storage.from(BUCKET).createSignedUrl(caminho,120);if(r.error)setErro(true);else setUrl(r.data.signedUrl)};
 return <div className="insp-foto">{url?<><img src={url} alt={'Foto de '+nome}/><button type="button" className="secondary-action" onClick={()=>setUrl('')}>Fechar foto</button></>:<button type="button" className="secondary-action" onClick={()=>void abrir()}>Ver foto</button>}{erro&&<p role="alert">Não foi possível abrir a foto. Confira a conexão.</p>}</div>;
}

/** Envia o arquivo e só então vincula. A foto anterior continua guardada. */
export async function enviarFoto(db:SupabaseClient,tool:string,arquivo:File){
 const foto=await reduzirFoto(arquivo),caminho=tool+'/'+crypto.randomUUID()+'.jpg';
 const envio=await db.storage.from(BUCKET).upload(caminho,new Blob([foto.bytes],{type:'image/jpeg'}),{contentType:'image/jpeg'});
 if(envio.error)throw Error('Não foi possível enviar a foto. Confira a conexão.');
 const {error}=await db.rpc('pcm_set_tool_photo',{p_tool:tool,p_path:caminho});
 if(error)throw Error('A foto foi enviada, mas não ficou vinculada. Tente de novo.');
}
