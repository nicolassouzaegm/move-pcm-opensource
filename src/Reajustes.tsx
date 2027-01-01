import {useCallback,useEffect,useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {buscarIndices,maisFavoravel,noMesDoReajuste,percentual,proximoReajuste,reajustar} from './domain/reajuste.mjs';
import {numero} from './domain/viagem.mjs';
import {diaCivil} from './domain/calendario.mjs';

type Preco={client_id:string;client_name:string;monthly_cents:number;base_date:string;last_index:string|null;last_pct:number|null;last_date:string|null};
type Indice={nome:string;pct:number;de?:string;ate?:string};
const reais=(v:number)=>(v/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const br=(d:string)=>d.split('-').reverse().join('/');
const pc=(v:number)=>v.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%';
const semTabela=(codigo?:string)=>['PGRST202','PGRST205','42883','42P01'].includes(codigo??'');

/** Um cliente no mês do reajuste: recalcular busca os índices; aplicar só troca o valor guardado aqui. */
function Vencendo({db,p,recarregar}:{db:SupabaseClient;p:Preco;recarregar:()=>Promise<void>}){
 const [indices,setIndices]=useState<Indice[]>([]),[escolha,setEscolha]=useState<Indice|null>(null),[manual,setManual]=useState(''),[msg,setMsg]=useState(''),[ocupado,setOcupado]=useState(false);
 const vence=proximoReajuste(p.base_date);
 const recalcular=useCallback(async()=>{
  setOcupado(true);setMsg('');
  try{const l=await buscarIndices(vence);setIndices(l);setEscolha(maisFavoravel(l))}
  catch{setIndices([]);setEscolha(null);setMsg('Não foi possível consultar os índices no Banco Central. Tente de novo ou digite o percentual.')}
  setOcupado(false);
 },[vence]);
 useEffect(()=>{void recalcular()},[recalcular]);
 const digitado=percentual(manual);
 const usar:Indice|null=manual.trim()?(digitado==null?null:{nome:'Informado',pct:digitado}):escolha;
 const novo=usar?reajustar(Number(p.monthly_cents),usar.pct).novo:0;
 const aplicar=async()=>{
  if(!usar||!window.confirm(`Aplicar ${usar.nome} ${pc(usar.pct)} em ${p.client_name}?\n${reais(Number(p.monthly_cents))} passa a ${reais(novo)}.`))return;
  setOcupado(true);setMsg('');
  const {error}=await db.rpc('pcm_apply_adjustment',{p_client:p.client_id,p_old:p.monthly_cents,p_index:usar.nome,p_pct:usar.pct,p_date:vence});
  if(error)setMsg(error.code==='P0001'?error.message+'.':'Não foi possível aplicar.');else await recarregar();
  setOcupado(false);
 };
 return <article className="reajuste-vencendo">
  <p><b>{p.client_name}</b>: reajuste em {br(vence)}. Hoje {reais(Number(p.monthly_cents))} por mês.</p>
  {indices.length>0&&<p className="muted">{indices.map(i=>`${i.nome} ${pc(i.pct)}`).join(' · ')} (12 meses até {indices[0].ate!.split('-').reverse().join('/')})</p>}
  {usar&&<p role="status">{manual.trim()?'Percentual informado':'Mais favorável: '+usar.nome} {pc(usar.pct)}. Novo valor: <b>{reais(novo)}</b>.{usar.pct<0&&' Índice negativo: confira o contrato.'}</p>}
  <label>Outro percentual (opcional)<input value={manual} inputMode="text" onChange={e=>setManual(e.target.value)}/></label>
  <button type="button" className="secondary-action" disabled={ocupado} onClick={()=>{setManual('');void recalcular()}}>Recalcular</button> <button type="button" disabled={ocupado||!usar} onClick={()=>void aplicar()}>Aplicar o novo valor</button>
  {msg&&<p role="alert">{msg}</p>}
 </article>;
}

/** Aviso dos clientes no mês do reajuste. Com "cadastro", também guarda valor e data-base. Sem a função no banco, nada aparece. */
export function Reajustes({db,cadastro=false}:{db:SupabaseClient;cadastro?:boolean}){
 const [precos,setPrecos]=useState<Preco[]|'falha'|null>(null),[clientes,setClientes]=useState<{id:string;name:string}[]>([]),[cliente,setCliente]=useState(''),[valor,setValor]=useState(''),[base,setBase]=useState(''),[msg,setMsg]=useState('');
 const carregar=useCallback(async()=>{const r=await db.rpc('pcm_contract_prices');setPrecos(r.error?(semTabela(r.error.code)?null:'falha'):((r.data??[]) as Preco[]))},[db]);
 useEffect(()=>{void carregar()},[carregar]);
 useEffect(()=>{if(!cadastro)return;void db.from('contracts').select('client_id,clients(name)').eq('active',true).then(r=>{
  const m=new Map<string,string>();for(const c of (r.data??[]) as unknown as {client_id:string;clients:{name:string}|null}[])m.set(c.client_id,c.clients?.name??'Cliente');
  setClientes([...m].map(([id,name])=>({id,name})).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')));
 })},[db,cadastro]);
 if(precos===null)return null;
 if(precos==='falha')return <p role="alert">Não foi possível consultar os reajustes.</p>;
 const vencendo=precos.filter(p=>noMesDoReajuste(p.base_date,diaCivil(Date.now())));
 const guardar=async(e:FormEvent)=>{
  e.preventDefault();setMsg('');
  const v=numero(valor);
  if(v==null||Number.isNaN(v)||v<=0){setMsg('Informe o valor, por exemplo 1.250,00.');return}
  const {error}=await db.rpc('pcm_set_contract_price',{p_client:cliente,p_cents:Math.round(v*100),p_base:base});
  if(error)setMsg('Não foi possível guardar.');else{setCliente('');setValor('');setBase('');setMsg('Guardado.');await carregar()}
 };
 if(!cadastro&&!vencendo.length)return null;
 return <section className="panel custo-viagem" aria-label="Reajustes">
  {vencendo.length>0&&<><h3>Reajuste neste mês ({vencendo.length})</h3>{vencendo.map(p=><Vencendo key={p.client_id+p.base_date} db={db} p={p} recarregar={carregar}/>)}</>}
  {cadastro&&<details open={!precos.length}><summary>Valor e data-base de cada cliente ({precos.length} de {clientes.length})</summary>
   <p className="muted">Data-base: assinatura ou último reajuste. O aviso aparece no mês em que completar 12 meses.</p>
   <form className="cv-campos" onSubmit={guardar}>
    <label>Cliente<select required value={cliente} onChange={e=>{const p=precos.find(x=>x.client_id===e.target.value);setCliente(e.target.value);setValor(p?(Number(p.monthly_cents)/100).toLocaleString('pt-BR',{minimumFractionDigits:2}):'');setBase(p?.base_date??'')}}><option value="">Escolha</option>{clientes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Valor mensal (R$)<input required inputMode="decimal" value={valor} onChange={e=>setValor(e.target.value)}/></label>
    <label>Data-base<input required type="date" value={base} onChange={e=>setBase(e.target.value)}/></label>
    <button type="submit">Guardar</button>
   </form>
   {msg&&<p role="status">{msg}</p>}
   <ul>{precos.map(p=><li key={p.client_id}>{p.client_name}: {reais(Number(p.monthly_cents))}, próximo reajuste em {br(proximoReajuste(p.base_date))}{p.last_index&&` (último: ${p.last_index} ${pc(Number(p.last_pct))})`}</li>)}</ul>
  </details>}
 </section>;
}
