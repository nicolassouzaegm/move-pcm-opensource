import React,{useEffect,useState} from 'react';
import {osPdfFile,saveOsPdf} from './osPdf';
import {compartilharPdf,podeCompartilharPdf} from './compartilhar';
import type {SupabaseClient} from '@supabase/supabase-js';

// Barra da OS aberta: fechar, baixar o arquivo e imprimir.
export function OsToolbar({ready,name,onClose,registro,extra,versao,aviso}:{extra?:React.ReactNode;versao?:string;aviso?:React.ReactNode;ready:boolean;name:string;onClose:()=>void;registro?:{db:SupabaseClient;visita:string}}){
 const [envio,Envio]=useState(''),db=registro?.db,visita=registro?.visita;
 // Última vez que o PDF foi para o compartilhamento. Se não der para ler (sem rede, sem acesso), não mostra nada.
 async function lerEnvio(){if(!db||!visita)return;try{const r=await db.rpc('pcm_document_sends',{p_kind:'os',p_ref:visita});const u=Array.isArray(r.data)?r.data[0]:null;Envio(u?'PDF enviado ao compartilhamento em '+new Date(u.sent_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})+' por '+u.sent_by+'. A entrega não é confirmada.':'')}catch{Envio('')}}
 useEffect(()=>{Envio('');void lerEnvio()},[db,visita]);
 async function anotar(){if(!db||!visita)return;try{const r=await db.rpc('pcm_log_document_send',{p_kind:'os',p_ref:visita});if(r.error)throw r.error;await lerEnvio()}catch{Envio('O PDF foi para o compartilhamento, mas não deu para anotar o envio.')}}
 const [busy,B]=useState(false),[error,E]=useState(''),[sending,S]=useState(false),[file,F]=useState<File|null>(null),[canShare]=useState(podeCompartilharPdf);
 // Outra OS, ou a folha recarregando: o arquivo preparado deixa de valer.
 useEffect(()=>{F(null)},[name,ready,versao]);
 // Ao imprimir, o navegador usa o título da página como nome do arquivo.
 useEffect(()=>{if(!name)return;const old=document.title;document.title=name;return()=>{document.title=old}},[name]);
 async function save(e:React.MouseEvent){
  const sheet=e.currentTarget.closest('.pcm-os-layer')?.querySelector<HTMLElement>('.os-proposal');if(!sheet)return;
  B(true);E('');try{await saveOsPdf(sheet,name)}catch(x){E(x instanceof Error?x.message:'Não foi possível gerar o PDF.')}finally{B(false)}
 }
 async function send(e:React.MouseEvent){
  const sheet=e.currentTarget.closest('.pcm-os-layer')?.querySelector<HTMLElement>('.os-proposal');if(!sheet)return;
  S(true);E('');try{const pdf=file??await osPdfFile(sheet,name);const r=await compartilharPdf(pdf);F(r==='tocar'?pdf:null);if(r==='aberto')await anotar()}catch(x){F(null);E(x instanceof Error?x.message:'Não foi possível gerar o PDF.')}finally{S(false)}
 }
 return <><div className="pcm-os-toolbar"><button type="button" onClick={onClose}>Fechar OS</button>{extra}<button type="button" disabled={!ready||busy} onClick={e=>void save(e)}>{busy?'Gerando PDF…':'Salvar PDF'}</button><button type="button" disabled={!ready||busy} onClick={()=>window.print()}>Imprimir</button>{canShare&&<button type="button" disabled={!ready||busy||sending} onClick={e=>void send(e)}>{sending?'Preparando…':file?'Enviar agora':'Enviar PDF'}</button>}{file&&!sending&&<small role="status" style={{flexBasis:'100%',color:'#fff'}}>PDF pronto. Toque em Enviar agora para escolher o aplicativo e o destinatário.</small>}{envio&&<small role="status" style={{flexBasis:'100%',color:'#fff'}}>{envio}</small>}</div>{aviso}{error&&<p role="alert" className="pcm-os-message">{error}</p>}</>;
}
