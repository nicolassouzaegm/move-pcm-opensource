import {useNoHistorico} from './voltar';
import {Filtros,filtrosAtivos} from './ui/Filtros';
import {Aviso} from './Aviso';
import React,{useEffect,useMemo,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Chevron,normalize,fetchAll,auvoLabel} from './registry';
import {problemasDoCadastro} from './cadastro';
import {AvaliacaoGoogle} from './AvaliacaoGoogle';
type Client={id:string;name:string;tax_document:string|null;address:string|null;postal_code:string|null;city:string|null;state:string|null;phone:string|null;email:string|null;active:boolean;auvo_id:string|null;auvo_dirty:boolean;auvo_error:string|null};
type Eq={id:string;name:string;asset_code:string|null;client_id:string|null;installation_status:string};
export function Clients({db}:{db:SupabaseClient}){
 const [rows,R]=useState<Client[]>([]),[eq,EQ]=useState<Eq[]>([]),[q,Q]=useNoHistorico('clientes-q',''),[filter,F]=useNoHistorico('clientes-filter','equipment'),[open,O]=useState(''),[editing,D]=useState(''),[limit,L]=useNoHistorico('clientes-limit',40),[msg,M]=useState(''),[loading,Load]=useState(true),[failed,Fail]=useState(false);
 async function load(){const [c,e]=await Promise.all([fetchAll<Client>(n=>db.from('clients').select('*').order('name').order('id').range(n,n+499)),fetchAll<Eq>(n=>db.from('equipment').select('id,name,asset_code,client_id,installation_status').order('id').range(n,n+499))]);R(c);EQ(e)}
 const openList=()=>{Load(true);Fail(false);M('');load().catch(e=>{Fail(true);M(String(e.message??e))}).finally(()=>Load(false))};
 useEffect(openList,[db]);
 const byClient=useMemo(()=>{const m=new Map<string,Eq[]>();for(const e of eq)if(e.client_id)m.set(e.client_id,[...(m.get(e.client_id)??[]),e]);return m},[eq]);
 const problemas=useMemo(()=>problemasDoCadastro(rows),[rows]);
 const list=rows.filter(c=>(q?normalize([c.name,c.tax_document,c.city,c.address].join(' ')).includes(normalize(q)):filter==='all'||(filter==='conferir'&&problemas.has(c.id))||(filter==='inactive'?!c.active:filter==='equipment'&&c.active&&byClient.has(c.id))));
 return <section className="panel">
  <div className="reg-bar"><button type="button" onClick={()=>D(editing==='new'?'':'new')}>+ Novo cliente</button></div>
  <Filtros ativos={filtrosAtivos(q,filter!=='equipment')} limpar={()=>{Q('');F('equipment');L(40)}}><input type="search" aria-label="Buscar cliente" placeholder="Buscar por nome, CNPJ ou cidade" value={q} onChange={e=>{Q(e.target.value);L(40)}}/>
  <div className="reg-chips" role="group" aria-label="Filtrar clientes">{[['equipment','Com equipamentos'],['all','Todos'],['inactive','Inativos'],['conferir','Conferir cadastro'+(problemas.size?' ('+problemas.size+')':'')]].map(([k,l])=><button type="button" key={k} aria-pressed={!q&&filter===k} onClick={()=>{F(k);Q('');L(40)}}>{l}</button>)}</div></Filtros>
  {editing==='new'&&<ClientForm db={db} close={()=>D('')} saved={async(name)=>{D('');Q(name);M('Cliente salvo. O envio ao sistema integrado é automático.');await load()}}/>}
  <Aviso texto={msg} className="aviso-simples" />
  <small>{loading?'Carregando…':failed?'Lista indisponível':list.length+' clientes'}</small>{failed&&<button type="button" onClick={openList}>Tentar de novo</button>}
  {list.slice(0,limit).map(c=>{const items=byClient.get(c.id)??[];const status=auvoLabel(c);return <div className="reg-row" key={c.id}>
   <button type="button" className="reg-heading" aria-expanded={open===c.id} onClick={()=>{O(open===c.id?'':c.id);D('')}}><span><strong>{c.name}</strong><small>{[c.city,items.length?items.length+' equipamento(s)':'Sem equipamentos',c.active?'':'Inativo'].filter(Boolean).join(' · ')}{status&&<em className={'reg-badge '+status.tone}>{status.text}</em>}</small>{filter==='conferir'&&!q&&<small>{problemas.get(c.id)?.join(' · ')}</small>}</span><Chevron open={open===c.id}/></button>
   {open===c.id&&<div className="reg-detail">{editing===c.id?<ClientForm db={db} client={c} close={()=>D('')} saved={async()=>{D('');M('Alteração salva. O envio ao sistema integrado é automático.');await load()}}/>:<>
    <dl>{([['CNPJ/CPF',c.tax_document],['Endereço',[c.address,c.city,c.state].filter(Boolean).join(', ')],['Telefone',c.phone],['E-mail',c.email],['Código integrado',c.auvo_id]] as const).map(([k,v])=>v?<div key={k}><dt>{k}</dt><dd>{v}</dd></div>:null)}</dl>
    {items.length>0&&<ul>{items.map(e=><li key={e.id}>{e.name} {e.asset_code??''}{e.installation_status==='dismantled'?' — Desmontado':''}</li>)}</ul>}
    {c.auvo_error&&<p role="alert">Falha no envio integrado: {c.auvo_error}</p>}
    <AvaliacaoGoogle db={db} clienteId={c.id}/>
    <button type="button" className="reg-secondary" onClick={()=>D(c.id)}>✎ Editar cadastro</button></>}</div>}
  </div>})}
  {list.length>limit&&<button type="button" className="reg-secondary" onClick={()=>L(limit+40)}>Mostrar mais</button>}
 </section>
}
function ClientForm({db,client:c,close,saved}:{db:SupabaseClient;client?:Client;close:()=>void;saved:(name:string)=>Promise<void>}){
 const [busy,B]=useState(false),[msg,M]=useState('');
 async function save(e:React.FormEvent<HTMLFormElement>){e.preventDefault();if(busy)return;B(true);M('');const f=new FormData(e.currentTarget);const v=(k:string)=>String(f.get(k)??'').trim();
  try{const r=await db.rpc('pcm_save_client',{p_id:c?.id??null,p_name:v('name'),p_document:v('document'),p_address:v('address'),p_postal:c?.postal_code??'',p_city:c?.city??'',p_state:c?.state??'',p_phone:v('phone'),p_email:v('email'),p_active:f.has('active')});if(r.error)throw r.error;await saved(v('name'))}
  catch(x){M(String((x as {message?:string}).message??x))}finally{B(false)}}
 return <form className="reg-form" onSubmit={save}><h3>{c?'Editar cliente':'Novo cliente'}</h3><label>Nome do cliente *<input name="name" required defaultValue={c?.name??''}/></label><label>CNPJ ou CPF<input name="document" inputMode="numeric" defaultValue={c?.tax_document??''}/></label><label>Endereço completo<input name="address" defaultValue={c?.address??''}/></label><label>Telefone<input name="phone" inputMode="tel" defaultValue={c?.phone??''}/></label><label>E-mail<input name="email" type="email" defaultValue={c?.email??''}/></label><label className="reg-check"><input type="checkbox" name="active" defaultChecked={c?.active??true}/> Cliente ativo</label>{msg&&<p role="alert">{msg}</p>}<div className="reg-actions"><button disabled={busy}>{busy?'Salvando…':'Salvar'}</button><button type="button" className="reg-secondary" onClick={close}>Cancelar</button></div></form>
}
