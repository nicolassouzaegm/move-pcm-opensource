import {useNoHistorico} from '../voltar';
import {Filtros,filtrosAtivos} from '../ui/Filtros';
import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {formatarReais,lerDinheiro} from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import {formatarData,hojeEmBrasilia} from '../../supabase/functions/financeiro/dominio/datas.ts';
import type {Boleto,Pagador} from '../../supabase/functions/financeiro/dominio/boleto.ts';
import type {ApiBoletos} from './api';
import {NovoBoleto} from './NovoBoleto';
import {NotaMedicao} from './NotaMedicao';
import {pagadorDoCadastro} from '../../supabase/functions/financeiro/dominio/boleto.ts';
import {todas} from '../Calendario';

type Linha={visit_id:string;day:string;client_id:string;clients:Parameters<typeof pagadorDoCadastro>[0];description:string;cents:number;batch:string|null;document_type:string;due:string};
const reais=(n:number)=>(n/100).toFixed(2).replace('.',',');
const soma=(itens:Linha[])=>itens.reduce((s,i)=>s+i.cents,0);

/** `fixo`: o valor vem da composição do serviço e só muda pelos itens dela. */
export function Preco({db,id,nome,valor,fixo,feito}:{db:SupabaseClient;id:string;nome:string;valor?:number;fixo?:number;feito?:()=>void}){
 const [msg,M]=useState(''),[busy,B]=useState(false),[ok,O]=useState(false);
 if(ok)return <strong>Enviado para cobrança</strong>;
 return <form className="barra" onSubmit={async e=>{
  e.preventDefault();if(busy)return;
  const f=new FormData(e.currentTarget);B(true);M('');
  try{
   const amount=lerDinheiro(String(f.get('valor')));
   if(!amount)throw Error('Informe valor positivo.');
   const r=await db.rpc('pcm_price',{v:id,amount,detail:f.get('descricao'),editing:!!valor});
   if(r.error)throw r.error;
   if(feito)feito();else O(true);
  }catch(err){M((err as Error).message)}finally{B(false)}
 }}>
 <input aria-label="Descrição da cobrança" required maxLength={200} name="descricao" defaultValue={nome.slice(0,200)}/>
 <input aria-label="Preço em reais" required inputMode="decimal" name="valor" placeholder="R$ 0,00" key={fixo??'livre'} readOnly={fixo!==undefined} title={fixo!==undefined?'Vem da composição do valor do serviço':undefined} defaultValue={fixo!==undefined?reais(fixo):valor?reais(valor):''}/>
 <button disabled={busy}>{valor?'Salvar':'Enviar para cobrança'}</button>{msg&&<span role="alert">{msg}</span>}
 </form>
}

export function Cobrancas({db,api,boletos}:{db:SupabaseClient;api:ApiBoletos;boletos:()=>void}){
 const [rows,R]=useState<Linha[]>([]),[erro,E]=useState(''),[versao,V]=useState(0),[busy,B]=useState(false);
 const [de,D]=useNoHistorico('cobrancas-de',''),[ate,A]=useNoHistorico('cobrancas-ate',''),[cliente,C]=useNoHistorico('cobrancas-cliente',''),[sel,S]=useState<string[]>([]);
 const recarregar=()=>{V(v=>v+1);S([])};
 // Serviços com composição: o preço só muda pelos itens. Sem a 075 (ou se a leitura falhar), o banco ainda confere.
 const [compostos,Compostos]=useState<Set<string>>(new Set());
 useEffect(()=>{let live=true;void todas((a,b)=>db.from('pcm_compositions').select('service_ref').gt('item_count',0).order('service_ref').range(a,b)).then(r=>{if(live)Compostos(new Set(r.map(x=>x.service_ref)))},()=>{});return()=>{live=false}},[db,versao]);
 useEffect(()=>{let live=true;B(true);E('');
  todas((a,b)=>db.from('pcm_charges').select('*,clients(name,tax_document,address,city,postal_code,state)').is('title_id',null).order('day').order('visit_id').range(a,b))
   .then(r=>{if(live)R(r)},e=>{if(live)E(e.message)}).finally(()=>{if(live)B(false)});
  return()=>{live=false}
 },[db,versao]);
 const pendentes=rows.filter(r=>!r.batch&&(!de||r.day>=de)&&(!ate||r.day<=ate)&&(!cliente||cliente===r.client_id));
 const marcados=pendentes.filter(r=>sel.includes(r.visit_id));
 const lotes=[...new Set(rows.flatMap(r=>r.batch?[r.batch]:[]))];
 return <section>
 <h3>Serviços pendentes</h3>
 <div className="barra">
 <Filtros ativos={filtrosAtivos(cliente,de,ate)} limpar={()=>{C('');D('');A('');S([])}}>
 <label>Cliente<select value={cliente} onChange={e=>{C(e.target.value);S([])}}><option value="">Todos</option>{[...new Map(rows.map(r=>[r.client_id,r.clients.name]))].map(([id,n])=><option key={id} value={id}>{n}</option>)}</select></label>
 <label>De<input type="date" max={ate} value={de} onChange={e=>{D(e.target.value);S([])}}/></label>
 <label>Até<input type="date" min={de} value={ate} onChange={e=>{A(e.target.value);S([])}}/></label>
 </Filtros>
 <button disabled={busy} onClick={recarregar}>Atualizar</button>
 </div>
 <div style={{overflowX:'auto'}}><table className="pendentes"><thead><tr><th><input type="checkbox" aria-label="Marcar período" disabled={!cliente||!pendentes.length} checked={!!pendentes.length&&marcados.length===pendentes.length} onChange={e=>S(e.target.checked?pendentes.map(r=>r.visit_id):[])}/></th><th>Dia</th><th>Cliente</th><th>Descrição e preço (R$)</th></tr></thead>
 <tbody>{pendentes.map(r=><tr key={r.visit_id}><td><input type="checkbox" aria-label={'Selecionar '+r.description} checked={sel.includes(r.visit_id)} disabled={!!marcados.length&&marcados[0].client_id!==r.client_id} onChange={e=>S(e.target.checked?[...sel,r.visit_id]:sel.filter(id=>id!==r.visit_id))}/></td>
 <td>{formatarData(r.day)}</td><td>{r.clients.name}</td><td><Preco key={versao} db={db} id={r.visit_id} nome={r.description} valor={r.cents} fixo={compostos.has('visit:'+r.visit_id)?r.cents:undefined} feito={recarregar}/></td></tr>)}</tbody></table></div>
 <form className="barra" onSubmit={async e=>{
  e.preventDefault();const f=new FormData(e.currentTarget);B(true);E('');
  try{const r=await db.rpc('pcm_group_charges',{items:marcados.map(({visit_id,cents,description})=>({visit_id,cents,description})),deadline:f.get('due'),docs:f.get('docs')});
   if(r.error)throw r.error;recarregar()
  }catch(err){E((err as Error).message)}finally{B(false)}
 }}>
 <strong>{marcados.length} serviços · {formatarReais(soma(marcados))}</strong>
 <select name="docs" aria-label="Documentos"><option>Boleto</option><option>NF</option><option>Boleto + NF</option></select>
 <label>Vencimento<input type="date" name="due" required min={hojeEmBrasilia()}/></label>
 <button disabled={busy||!marcados.length}>Agrupar valores salvos</button>
 </form>{erro&&<p role="alert">{erro}</p>}
 {lotes.map(k=><Medicao key={k} db={db} itens={rows.filter(r=>r.batch===k)} api={api} feito={recarregar} boletos={boletos}/>)}
 </section>
}

function Medicao({db,itens,api,feito,boletos}:{db:SupabaseClient;itens:Linha[];api:ApiBoletos;feito:()=>void;boletos:()=>void}){
 const c=itens[0],k=c.batch!,total=soma(itens),boleto=c.document_type.includes('Boleto'),nf=c.document_type.includes('NF');
 const [numero,Numero]=useState(''),[situacao,Situacao]=useState('');
 const pagador=pagadorDoCadastro(c.clients);
 async function conferir(){
  const r=await db.from('fin_boletos').select('numero,estado,situacao,erro').eq('id',k).maybeSingle();
  if(r.error)throw Error('Falha ao consultar o boleto.');
  const b=r.data;
  Situacao(b?'Boleto '+b.numero+' · '+(b.situacao||b.estado)+(b.erro?' · '+b.erro:''):'');
  return b;
 }
 useEffect(()=>{if(boleto)void conferir().catch(e=>M(e.message))},[k,boleto]);
 const [form,F]=useState<{lista:Boleto[];clientes:Pagador[]}|null>(null),[busy,B]=useState(false),[msg,M]=useState('');
 async function rodar(fn:()=>Promise<void>){if(busy)return;B(true);M('');try{await fn()}catch(e){M((e as Error).message)}finally{B(false)}}
 const resumo=itens.map(i=>formatarData(i.day)+' · '+i.description+' · '+formatarReais(i.cents)).join('\n');
 return <article className="painel">
 <h4>Medição {k.slice(0,8)} · {c.clients.name} · {c.document_type} · {formatarReais(total)} · {formatarData(c.due)}</h4>
 <p style={{whiteSpace:'pre-wrap'}}>{resumo}</p>
 {nf&&<><NotaMedicao db={db} k={k} dia={itens.at(-1)!.day} registrar={Numero}/>
 <button onClick={()=>rodar(async()=>{await navigator.clipboard.writeText(c.clients.name+'\n'+resumo+'\nTotal '+formatarReais(total));M('Medição copiada.')})}>Copiar para emissão fiscal</button></>}
 {boleto&&<>{situacao&&<p role="status">{situacao}</p>}
 <button disabled={busy} onClick={()=>rodar(async()=>{
  const [lista,clientes]=await Promise.all([api.listar(),api.clientes()]);
  const anterior=lista.find(b=>b.id===k);
  if(anterior&&anterior.estado!=='recusado'){await conferir();M('Já existe boleto para esta medição. Consulte em Boletos.');return}
  if(!pagador.documento)throw Error('Complete o CPF/CNPJ no cadastro do cliente.');
  F({lista,clientes})
 })}>Preparar boleto único</button> <button disabled={busy} onClick={()=>rodar(async()=>{const falhas=await api.atualizar();await conferir();if(falhas)M('Algumas consultas ao Inter falharam. Confira a situação antes de concluir.')})}>Atualizar situação no Inter</button>
 <button onClick={boletos}>Consultar e enviar boleto</button></>}
 {form&&<NovoBoleto base={null} medicao={{valor:total,vencimento:c.due,pagador,id:k}} boletos={form.lista} clientes={form.clientes} ocupado={busy} fechar={()=>F(null)} emitir={async (_,dados)=>rodar(async()=>{
  const anterior=form.lista.find(b=>b.id===k);
  if(anterior?.estado==='recusado'){
   const r=await db.rpc('pcm_retry_boleto',{k,dados});if(r.error)throw r.error;
  }else await api.criar(k,dados);
  F(null);
  try{await api.emitir(k);M('Confira a situação antes de enviar o boleto ao cliente.')}finally{await conferir()}
 })}/>}
 {msg&&<p role="status">{msg}</p>}
 {!form&&<form className="barra" onSubmit={e=>{
  e.preventDefault();const f=new FormData(e.currentTarget);
  void rodar(async()=>{const r=await db.rpc('pcm_complete_charge',{k,nf:f.get('nf')});if(r.error)throw r.error;feito()})
 }}>
 {nf&&<label>NF emitida<input key={numero} name="nf" defaultValue={numero} readOnly={!!numero} maxLength={70} required/></label>}
 <label><input required type="checkbox"/> Confirmei o envio ao cliente</label>
 <button disabled={busy}>Registrar cobrança em A receber</button>
 </form>}
 </article>
}
