import {Aviso} from './Aviso';
import {CustoViagem} from './CustoViagem';
import React,{useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';

type Vehicle={id:string;name:string;plate:string;driver:string;tracker:string;last_address:string;seen_at:string|null};
type Draft=Omit<Vehicle,'id'|'seen_at'>&{id?:string};
const empty:Draft={name:'',plate:'',driver:'',tracker:'',last_address:''};
// A localização dos rastreadores só é visível no Localizador do Google; o PCM guarda o atalho e o que for anotado.
const FIND_HUB='https://www.google.com/android/find/';
const maps=(address:string)=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(address);
const when=(s:string)=>new Date(s).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
const columns:[keyof Draft,string,number][]=[['name','Veículo',80],['plate','Placa',10],['driver','Responsável',80],['tracker','Nome do rastreador',80],['last_address','Último endereço visto',200]];

export function Vehicles({db}:{db:SupabaseClient}){
 const [rows,R]=useState<Vehicle[]|null>(null),[draft,D]=useState<Draft|null>(null),[busy,B]=useState(false),[message,M]=useState('');
 const [failed,F]=useState('');
 async function load(){const r=await db.from('company_vehicles').select('id,name,plate,driver,tracker,last_address,seen_at').order('name');if(r.error)F('Não foi possível carregar os veículos. '+r.error.message);else{F('');R(r.data as Vehicle[])}}
 useEffect(()=>{void load()},[db]);
 async function save(){
  if(!draft||busy)return;
  const {id,...v}=draft;const values={name:v.name.trim(),plate:v.plate.trim().toUpperCase(),driver:v.driver.trim(),tracker:v.tracker.trim(),last_address:v.last_address.trim()};
  if(!values.name){M('Informe o veículo.');return}
  // o horário é o do registro do endereço, e só muda quando o endereço muda
  const moved=values.last_address!==(rows?.find(x=>x.id===id)?.last_address??'');
  const data={...values,...(moved?{seen_at:values.last_address?new Date().toISOString():null}:{}),updated_at:new Date().toISOString()};
  B(true);M('');const r=id?await db.from('company_vehicles').update(data).eq('id',id).select('id'):await db.from('company_vehicles').insert(data).select('id');B(false);
  if(r.error||!r.data?.length){M('Não foi possível salvar. Tente novamente.');return}
  D(null);M('Salvo.');await load();
 }
 async function remove(v:Vehicle){
  if(!window.confirm('Excluir o veículo '+[v.name,v.plate].filter(Boolean).join(' ')+'?'))return;
  const r=await db.from('company_vehicles').delete().eq('id',v.id).select('id');
  if(r.error||!r.data?.length){M('Não foi possível excluir.');return}M('Veículo excluído.');await load();
 }
 const keys=(e:React.KeyboardEvent)=>{if(e.key==='Enter'&&(e.target as HTMLElement).tagName!=='BUTTON'){e.preventDefault();void save()}if(e.key==='Escape')D(null)};
 const editor=(d:Draft)=><tr className="act-edit" key={d.id??'new'} onKeyDown={keys}>
  {columns.map(([field,label,max],n)=><td key={field} data-label={label}><input className="cell" autoFocus={n===0} aria-label={label} placeholder={label} maxLength={max} value={d[field]??''} onChange={e=>D({...d,[field]:e.target.value})}/></td>)}
  <td className="act-buttons"><button type="button" disabled={busy} onClick={()=>void save()}>Salvar</button><button type="button" disabled={busy} onClick={()=>{D(null);M('')}}>Cancelar</button></td></tr>;
 return <><section className="panel vehicles">
  <p className="vehicle-actions"><a className="vehicle-find" href={FIND_HUB} target="_blank" rel="noreferrer">Abrir Localizador</a><button type="button" disabled={!!draft} onClick={()=>{M('');D(empty)}}>+ Novo veículo</button></p>
  <p><small>Entre no Localizador com a conta Google da empresa e escolha o rastreador pelo nome. O endereço e o horário abaixo são os anotados aqui, não são atualizados sozinhos.</small></p>
  <Aviso texto={message} className="aviso-simples" />
  {failed&&<p role="alert">{failed} <button type="button" onClick={()=>{F('');void load()}}>Tentar de novo</button></p>}
  {rows===null?!failed&&<p>Carregando…</p>:!rows.length&&!draft?<p>Nenhum veículo cadastrado.</p>:<table className="slim-table act-table vehicle-table"><thead><tr>{columns.map(c=><th key={c[0]}>{c[1]}</th>)}<th></th></tr></thead><tbody>
   {rows.map(v=>draft?.id===v.id?editor(draft!):<tr key={v.id}><td data-label="Veículo">{v.name}</td><td data-label="Placa">{v.plate}</td><td data-label="Responsável">{v.driver}</td><td data-label="Rastreador">{v.tracker}</td>
    <td data-label="Endereço">{v.last_address?<><a href={maps(v.last_address)} target="_blank" rel="noreferrer">{v.last_address}</a>{v.seen_at&&<small> · anotado em {when(v.seen_at)}</small>}</>:'—'}</td>
    <td className="act-buttons"><a className="vehicle-find" href={FIND_HUB} target="_blank" rel="noreferrer">Localizar</a><button type="button" disabled={!!draft} onClick={()=>{M('');D({id:v.id,name:v.name,plate:v.plate,driver:v.driver,tracker:v.tracker,last_address:v.last_address})}}>Editar</button><button type="button" disabled={!!draft} onClick={()=>void remove(v)}>Excluir</button></td></tr>)}
   {draft&&!draft.id&&editor(draft)}
  </tbody></table>}
 </section><CustoViagem db={db}/></>;
}
