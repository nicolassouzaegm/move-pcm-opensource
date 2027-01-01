import {useEffect,useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {diaCivil} from './domain/calendario.mjs';
import {VerAnexos,subirArquivo} from './AnexosSeguranca';

const BUCKET='pcm-trips';
type Comprovante={id:number;trip_id:number;path:string};

export type ResultadoViagem={viagem:number;linhas:[string,number][];itens:{nome:string;total:number;viagem:number;cliente?:string}[];faltando:string[];semHoras:boolean};
type Viagem={id:number;happened_on:string;title:string;total_cents:number;content:{itens?:{nome:string;total:number}[];incompleta?:boolean}};
const reais=(v:number)=>(v/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});

/** Guarda a estimativa na tela e lista as anteriores. Sem a tabela no banco, nada aparece. */
export function ViagensGuardadas({db,resultado}:{db:SupabaseClient;resultado:ResultadoViagem|null}){
 const [lista,setLista]=useState<Viagem[]|'falha'|null>(null),[versao,setVersao]=useState(0);
 const [dia,setDia]=useState(()=>diaCivil(Date.now())),[titulo,setTitulo]=useState(''),[aviso,setAviso]=useState(''),[ocupado,setOcupado]=useState(false);
 useEffect(()=>{let vale=true;void db.from('trip_records').select('id,happened_on,title,total_cents,content').is('voided_at',null).order('happened_on',{ascending:false}).order('id',{ascending:false}).limit(200).then(r=>{
  if(vale)setLista(r.error?(['PGRST205','42P01'].includes(r.error.code)?null:'falha'):(r.data??[]) as Viagem[]);
 });return()=>{vale=false}},[db,versao]);
 // null: o banco ainda não tem a tabela de comprovantes, e a opção de anexar não aparece.
 const [arquivos,setArquivos]=useState<Comprovante[]|'falha'|null>(null);
 useEffect(()=>{let vale=true;void db.from('trip_files').select('id,trip_id,path').order('id',{ascending:false}).limit(1000).then(r=>{
  if(vale)setArquivos(r.error?(['PGRST205','42P01'].includes(r.error.code)?null:'falha'):(r.data??[]) as Comprovante[]);
 });return()=>{vale=false}},[db,versao]);
 if(lista===null)return null;
 if(lista==='falha')return <p role="alert">Não foi possível consultar as viagens guardadas.</p>;
 const chamar=async(funcao:string,args:Record<string,unknown>,feito:string)=>{
  setOcupado(true);
  const {error}=await db.rpc(funcao,args);
  setAviso(!error?feito:error.code==='P0001'?error.message+'.':'Não foi possível gravar. Confira a conexão.');
  setVersao(v=>v+1);setOcupado(false);return !error;
 };
 const anexar=async(viagem:number,arquivo:File)=>{
  setOcupado(true);setAviso('Enviando o comprovante…');
  try{await subirArquivo(db,BUCKET,viagem,arquivo,caminho=>db.rpc('pcm_add_trip_file',{p_trip:viagem,p_path:caminho}));setAviso('Comprovante anexado.')}
  catch(e){setAviso(e instanceof Error?e.message:'Não foi possível anexar.')}
  setVersao(v=>v+1);setOcupado(false);
 };
 const guardar=async(e:FormEvent)=>{
  e.preventDefault();if(!resultado)return;
  const content={linhas:resultado.linhas.filter(([,v])=>v>0),itens:resultado.itens.map(i=>({nome:i.nome,total:i.total,viagem:i.viagem,...(i.cliente&&{cliente:i.cliente})})),incompleta:resultado.faltando.length>0||resultado.semHoras};
  if(await chamar('pcm_save_trip',{p_day:dia,p_title:titulo.trim(),p_total:resultado.viagem,p_content:content},'Viagem guardada.'))setTitulo('');
 };
 const meses=new Map<string,number>();for(const v of lista)meses.set(v.happened_on.slice(0,7),(meses.get(v.happened_on.slice(0,7))??0)+Number(v.total_cents));
 return <>
  {aviso&&<p role="status">{aviso}</p>}
  {resultado&&<form className="cv-campos" onSubmit={guardar}>
   <label>Data da viagem<input type="date" required value={dia} onChange={e=>setDia(e.target.value)}/></label>
   <label>Descrição da viagem<input required maxLength={160} value={titulo} onChange={e=>setTitulo(e.target.value)}/></label>
   <button type="submit" disabled={ocupado}>Guardar viagem</button>
  </form>}
  {lista.length>0&&<details><summary>Viagens guardadas ({lista.length})</summary>
   <p className="muted">Custo estimado da viagem, sem a execução. {[...meses].map(([m,t])=>m.split('-').reverse().join('/')+': '+reais(t)).join(' · ')}</p>
   {arquivos==='falha'&&<p role="alert">Não foi possível consultar os comprovantes. Pode haver algum anexado que não aparece.</p>}
   <ul>{lista.map(v=><li key={v.id}><b>{v.happened_on.split('-').reverse().join('/')} · {v.title}</b> · {reais(Number(v.total_cents))}{v.content.incompleta&&' (conta incompleta)'}
    {v.content.itens?.length?<small> · {v.content.itens.map(i=>i.nome+': '+reais(i.total)).join('; ')}</small>:null}
    {' '}<button type="button" className="secondary-action" disabled={ocupado} onClick={()=>{if(window.confirm('Anular a viagem "'+v.title+'"?'))void chamar('pcm_void_trip',{p_id:v.id},'Viagem anulada.')}}>Anular</button>
    {Array.isArray(arquivos)&&<>
     <label>Anexar comprovante (PDF ou foto)<input type="file" accept="application/pdf,image/*" disabled={ocupado} aria-label={'Anexar comprovante da viagem '+v.title} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void anexar(v.id,f)}}/></label>
     <VerAnexos db={db} bucket={BUCKET} anexos={arquivos.filter(a=>a.trip_id===v.id)}/>
    </>}</li>)}</ul>
  </details>}
 </>;
}
