import {useEffect,useState} from 'react';
import {encerrarAtendidas} from './domain/indicators.mjs';
import type {SupabaseClient} from '@supabase/supabase-js';
import {cachedResult} from './offline';
import {diaCivil} from './domain/calendario.mjs';
import {itensDoTecnico,mudancas,type ItemDoTecnico} from './domain/planejamento.mjs';

const br=(d:string)=>d.split('-').reverse().join('/');
const ler_=(chave:string):Record<string,string>|null=>{try{const v=JSON.parse(localStorage.getItem(chave)??'null');return v&&typeof v==='object'?v:null}catch{return null}};
const guardar=(chave:string,itens:ItemDoTecnico[])=>{const v=Object.fromEntries(itens.map(i=>[i.id,i.dia]));try{localStorage.setItem(chave,JSON.stringify(v))}catch{/* sem armazenamento, não há o que comparar */}return v};

/** O que a gestão pôs no plano para este técnico (ou para todos). Só leitura; o último carregado vale sem rede. */
export function PlanoDoTecnico({db,owner}:{db:SupabaseClient;owner:string}){
 const chaveVisto='pcm-plano-visto:'+owner;
 const [vistos,setVistos]=useState(()=>ler_(chaveVisto)),[carregado,setCarregado]=useState(false);
 const [itens,setItens]=useState<ItemDoTecnico[]>([]),[falha,setFalha]=useState(false);
 useEffect(()=>{
  let vivo=true;
  const pronto=(novos:ItemDoTecnico[])=>{setItens(novos);setFalha(false);setCarregado(true);if(!ler_(chaveVisto))setVistos(guardar(chaveVisto,novos))};
  async function carregar(){
   const hoje=diaCivil(Date.now());
   try{
    const ler=async(chave:string,consulta:()=>PromiseLike<{data:any;error:unknown}>)=>{const r=await cachedResult(db,chave,consulta);if(r.error)throw r.error;return (r.data??[]) as any[]};
    const linhas=await ler('plan-day',()=>db.from('plan_day_items').select('id,day,note').gte('day',hoje).order('day').order('id').limit(100));
    if(!linhas.length){if(vivo)pronto([]);return}
    const pendencias=linhas.some(l=>l.id.startsWith('t-'))?await ler('plan-pending',()=>db.from('technical_pending').select('id,equipment_id,status,description').in('id',linhas.filter(l=>l.id.startsWith('t-')).map(l=>l.id.slice(2)))):[];
    const preventivas=linhas.filter(l=>l.id.startsWith('p-')).map(l=>l.id.slice(2).split('|')[0]);
    const ciclos=preventivas.length?await ler('plan-cycles',()=>db.from('maintenance_cycles').select('id,equipment_id').in('equipment_id',preventivas)):[];
    const ocorrencias=ciclos.length?await ler('plan-occurrences',()=>db.from('scheduled_occurrences').select('cycle_id,competence,status,completed_at,completed_visit_id').in('status',['open','completed']).in('cycle_id',ciclos.map(c=>c.id)).order('competence',{ascending:false}).limit(1000)):[];
    const ids=[...preventivas,...pendencias.map(p=>p.equipment_id)];
    const equipamentos=ids.length?await ler('plan-equipment',()=>db.from('equipment').select('id,name,asset_code,client_id').in('id',ids)):[];
    const clientes=equipamentos.length?await ler('plan-clients',()=>db.from('clients').select('id,name').in('id',equipamentos.map(e=>e.client_id).filter(Boolean))):[];
    if(vivo)pronto(itensDoTecnico(linhas as any,{pendencias,ocorrencias:encerrarAtendidas(ocorrencias),ciclos,equipamentos,clientes},hoje));
   }catch{if(vivo)setFalha(true)}
  }
  void carregar();
  const voltar=()=>void carregar();
  window.addEventListener('online',voltar);window.addEventListener('focus',voltar);
  return()=>{vivo=false;window.removeEventListener('online',voltar);window.removeEventListener('focus',voltar)};
 },[db,chaveVisto]);
 if(falha&&!itens.length)return <p role="alert">Não foi possível consultar o plano do dia.</p>;
 const hoje=diaCivil(Date.now());
 const {marcas,saiu}=carregado?mudancas(vistos,itens,hoje):{marcas:{} as Record<string,string>,saiu:0};
 const mudou=saiu>0||Object.keys(marcas).length>0;
 if(!itens.length&&!mudou)return null;
 return <section className="panel plano-tecnico" aria-label="Plano da gestão">
  <h3>Plano da gestão</h3>
  {mudou&&<div role="status" className="plano-mudou"><span>O plano mudou.{saiu>0&&' '+saiu+' item(ns) saíram (feitos ou retirados).'}</span><button type="button" onClick={()=>setVistos(guardar(chaveVisto,itens))}>Marcar como visto</button></div>}
  {[...new Set(itens.map(i=>i.dia))].map(dia=><div key={dia}><h4>{dia===hoje?'Hoje':br(dia)}</h4>
   <ul>{itens.filter(i=>i.dia===dia).map(i=><li key={i.id}>{marcas[i.id]&&<em>{marcas[i.id]}</em>}<b>{[i.titulo,i.equipamento].filter(Boolean).join(' · ')}</b>{i.cliente&&<span>{i.cliente}</span>}{i.detalhe&&<span>{i.detalhe}</span>}</li>)}</ul>
  </div>)}
 </section>;
}
