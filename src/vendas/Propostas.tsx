import {useEffect,useMemo,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {fetchSeguro} from '../rede';

const IA=import.meta.env.VITE_PROPOSALS_AI_URL||'https://ai.example.com';
declare global{interface Window{movePropostas?:{banco:string;chave:string;ia:string;pedir:typeof fetch;sessao:()=>Promise<unknown>;nova?:boolean};novaPedida?:()=>void}}

/**
 * O antigo Move Propostas, em `public/propostas/index.html`, dentro de Vendas. Usa o banco e o login do PCM:
 * a página pede a sessão por `window.movePropostas` e nunca renova o login sozinha.
 */
export function Propostas({db,visivel,nova}:{db:SupabaseClient;visivel:boolean;nova:number}){
 const [aberta,setAberta]=useState(visivel),quadro=useRef<HTMLIFrameElement>(null);
 useEffect(()=>{if(visivel)setAberta(true)},[visivel]);
 useMemo(()=>{window.movePropostas={banco:import.meta.env.VITE_SUPABASE_URL,chave:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,ia:IA,pedir:fetchSeguro(),sessao:async()=>(await db.auth.getSession()).data.session}},[db]);
 // `nova` cresce a cada pedido de proposta nova. Se a página ainda não carregou, ela mesma lê o pedido quando ficar pronta.
 useEffect(()=>{if(!nova)return;window.movePropostas!.nova=true;quadro.current?.contentWindow?.novaPedida?.()},[nova]);
 // Depois de aberta, continua montada: ir a outra tela de Vendas não perde o que estava sendo escrito.
 return aberta?<iframe ref={quadro} className="vnd-propostas" hidden={!visivel} src="/propostas/" title="Propostas"/>:null;
}
