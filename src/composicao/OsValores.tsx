// Valores na OS (individual e consolidada): sem valores (padrão), só o total ou discriminado.
// Os dados vêm de pcm_composition_document, que não devolve custo, margem, categoria nem observação.
import React,{useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {documentoValores,reais,type ValoresDocumento} from '../domain/composicao.mjs';
import './composicao.css';

export type ServicoOs={ref:string;titulo:string};
export function useValoresOs(db:SupabaseClient,servicos:ServicoOs[]){
 const [acesso,A]=useState(false),[modo,M]=useState<'sem'|'total'|'discriminado'>('sem'),[linhas,L]=useState<{chave:string;dados:ValoresDocumento[]}|null>(null),[erro,E]=useState('');
 // Só oferece a opção a quem tem acesso ao Financeiro e com a 075 aplicada (a consulta vazia confere as duas coisas).
 useEffect(()=>{let live=true;void Promise.resolve(db.rpc('pcm_composition_document',{p_refs:[],p_mode:'total'})).then(r=>{if(live)A(!r.error&&Array.isArray(r.data))},()=>{});return()=>{live=false}},[db]);
 const refs=[...new Set(servicos.map(s=>s.ref))],chave=modo+'|'+refs.join();
 useEffect(()=>{E('');if(modo==='sem'||!refs.length)return;let live=true;
  void Promise.resolve(db.rpc('pcm_composition_document',{p_refs:refs,p_mode:modo})).then(r=>{if(!live)return;if(r.error||!Array.isArray(r.data))E('Não foi possível consultar os valores. Escolha "Sem valores" para emitir assim mesmo.');else L({chave,dados:documentoValores(r.data,modo)})},()=>{if(live)E('Não foi possível consultar os valores.')});
  return()=>{live=false}},[db,chave]);
 const prontas=modo==='sem'?null:linhas?.chave===chave?linhas.dados:null;
 const seletor=acesso?<label className="os-valores-opcao">Valores<select value={modo} onChange={e=>M(e.target.value as typeof modo)}><option value="sem">Sem valores</option><option value="total">Só o total</option><option value="discriminado">Discriminado</option></select></label>:null;
 const semValor=prontas?.filter(l=>!l.temValor).length??0;
 const aviso=erro?<p role="alert" className="pcm-os-message">{erro}</p>:semValor>0?<p role="status" className="pcm-os-message">{semValor} serviço(s) sem valor informado.</p>:null;
 return {modo,seletor,aviso,pronto:modo==='sem'||!!prontas,secao:prontas?<Secao linhas={prontas} servicos={servicos}/>:null};
}

function Secao({linhas,servicos}:{linhas:ValoresDocumento[];servicos:ServicoOs[]}){
 const varios=linhas.length>1,com=linhas.filter(l=>l.temValor),geral=reais(com.reduce((s,l)=>s+l.totalCentavos,0));
 const titulo=(ref:string)=>servicos.find(s=>s.ref===ref)?.titulo??'Serviço';
 return <section className="os-valores"><h2>Valores</h2><table><thead><tr><th>Item</th><th>Valor</th></tr></thead><tbody>
  {linhas.map(l=><React.Fragment key={l.ref}>
   {l.itens.length>0?<>
    {varios&&<tr><td><b>{titulo(l.ref)}</b></td><td/></tr>}
    {l.itens.map((i,n)=><tr key={n}><td>{i.descricao}<small>{i.detalhe}</small></td><td>{i.total}</td></tr>)}
    {l.desconto&&<><tr><td>Subtotal</td><td>{l.subtotal}</td></tr><tr><td>Desconto</td><td>- {l.desconto}</td></tr></>}
    <tr><td>{varios?'Total do serviço':'Valor total do serviço'}</td><td>{l.total}</td></tr>
   </>:<tr><td>{varios?titulo(l.ref):'Valor total do serviço'}</td><td>{l.total}</td></tr>}
  </React.Fragment>)}
  {varios&&<tr><td>{com.length===linhas.length?'Total geral':'Total geral (somente serviços com valor informado)'}</td><td>{com.length?geral:'não informado'}</td></tr>}
 </tbody></table></section>;
}
