import {useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {CATEGORIAS,csv,MOVIMENTOS,SITUACOES} from '../domain/epi.mjs';
import {descricaoEpi} from '../domain/ficha.mjs';
import {format,mensagem,type Dados,type Item} from './dados';
import {Assinatura} from './Comum';
import {FichaEpi} from './Colaborador';

type Agir=(f:string,a:Record<string,unknown>,ok:string,chave?:boolean)=>Promise<boolean>;
const MARCAS=[['disposable','Descartável'],['returnable','Retornável'],['individual_control','Controle individual'],['inspection_required','Exige inspeção antes de nova entrega'],['ca_required','Exige CA']] as const;
const salvar=(c:Item|Omit<Item,'id'>&{id:null})=>({p_id:c.id,p_name:c.name,p_category:c.category,p_disposable:c.disposable,p_returnable:c.returnable,p_individual:c.individual_control,p_inspection:c.inspection_required,p_ca_required:c.ca_required,p_active:c.active});

export function Catalogo({dados,agir,ocupado}:{dados:Dados;agir:Agir;ocupado:boolean}){
 const [edicao,setEdicao]=useState<(Omit<Item,'id'>&{id:number|null})|null>(null),[busca,setBusca]=useState(''),[apagados,setApagados]=useState(false);
 const categorias=[...new Set([...CATEGORIAS,...dados.catalogo.map(c=>c.category)])];
 const lista=dados.catalogo.filter(c=>c.active!==apagados&&(c.name+' '+c.category).toLocaleLowerCase('pt-BR').includes(busca.trim().toLocaleLowerCase('pt-BR')));
 const mudar=(m:Partial<Item>)=>setEdicao(e=>{if(!e)return e;const n={...e,...m};if(m.disposable){n.returnable=false;n.individual_control=false}if(m.returnable)n.disposable=false;if(m.returnable===false)n.individual_control=false;if(m.individual_control){n.returnable=true;n.disposable=false}return n});
 async function enviar(e:FormEvent){e.preventDefault();if(edicao&&await agir('pcm_epi_catalog_save',salvar(edicao as Item),'EPI salvo.'))setEdicao(null)}
 return <>
  <div className="epi-actions"><button type="button" onClick={()=>setEdicao({id:null,name:'',category:'',disposable:false,returnable:true,individual_control:false,inspection_required:false,ca_required:true,active:true})}>+ Novo EPI</button></div>
  <label className="epi-campo">Buscar EPI cadastrado<input type="search" value={busca} onChange={e=>setBusca(e.target.value)}/></label>
  <label className="epi-demo"><input type="checkbox" checked={apagados} onChange={e=>setApagados(e.target.checked)}/> Ver apagados</label>
  {!lista.length&&<p>{apagados?'Nenhum EPI apagado.':'Nenhum EPI cadastrado.'}</p>}
  {edicao&&<form className="epi-form" aria-label="Cadastro de EPI" onSubmit={enviar}><h4>{edicao.id?'Editar EPI':'Novo EPI'}</h4>
   <div className="epi-campos"><label className="epi-campo">Nome<input required maxLength={100} value={edicao.name} onChange={e=>mudar({name:e.target.value})}/></label>
    <label className="epi-campo">Categoria<input required maxLength={40} list="epi-categorias" value={edicao.category} onChange={e=>mudar({category:e.target.value})}/><datalist id="epi-categorias">{categorias.map(c=><option key={c} value={c}/>)}</datalist></label></div>
   {MARCAS.map(([k,n])=><label className="epi-marca" key={k}><input type="checkbox" checked={edicao[k]} onChange={e=>mudar({[k]:e.target.checked})}/>{n}</label>)}
   <small className="muted">Marque “Exige CA” conforme o enquadramento do item: nem toda vestimenta ou acessório é EPI com CA.</small>
   <div className="epi-actions"><button type="submit" disabled={ocupado}>Salvar</button><button type="button" className="secondary-action" onClick={()=>setEdicao(null)}>Cancelar</button></div></form>}
  {lista.map(c=><article className="epi-row" key={c.id} aria-label={c.name}><div><b>{c.name}</b><small>{c.category}</small></div>
   <small>{MARCAS.filter(([k])=>c[k]).map(([,n])=>n).join(' · ')||'Sem marcações'}</small>
   <div className="epi-actions"><button type="button" className="secondary-action" onClick={()=>{setEdicao(c);document.querySelector('.epi-manager')?.scrollIntoView()}}>Editar</button>{c.active?<button type="button" className="secondary-action danger" disabled={ocupado} onClick={()=>{if(window.confirm('Apagar “'+c.name+'” da lista? O que já foi entregue continua no histórico.'))void agir('pcm_epi_catalog_save',salvar({...c,active:false}),'EPI apagado da lista.')}}>Apagar</button>
    :<button type="button" className="secondary-action" disabled={ocupado} onClick={()=>void agir('pcm_epi_catalog_save',salvar({...c,active:true}),'EPI de volta à lista.')}>Restaurar</button>}</div>
  </article>)}
 </>;
}

export function Historico({db,dados,demo,nome,eDemo}:{db:SupabaseClient;dados:Dados;demo:boolean;nome:(id:string|null)=>string;eDemo:(id:string)=>boolean}){
 const [busca,setBusca]=useState(''),[tipo,setTipo]=useState(''),[limite,setLimite]=useState(50);
 const item=new Map(dados.catalogo.map(c=>[c.id,c.name])),pedido=new Map(dados.pedidos.map(p=>[p.id,p])),unidade=new Map(dados.unidades.map(u=>[u.id,u.code]));
 const linhas=[...dados.movimentos].reverse().filter(m=>!m.employee_id||eDemo(m.employee_id)===demo).map(m=>{const p=m.request_id?pedido.get(m.request_id):undefined;return {m,titulo:p?descricaoEpi({item:p.item,unit_code:p.unit_code}):[item.get(m.catalog_id!),unidade.get(m.unit_id!)].filter(Boolean).join(' · '),quem:m.employee_id?nome(m.employee_id):'',p}})
  .filter(l=>(!tipo||l.m.kind===tipo)&&(l.titulo+' '+l.quem+' '+(l.p?.ca??'')).toLocaleLowerCase('pt-BR').includes(busca.trim().toLocaleLowerCase('pt-BR')));
 function baixar(){
  const corpo=csv([['Data e hora','Movimento','Equipamento','CA','Quantidade','Colaborador','Registrado por','Situação de origem','Situação de destino','Observação'],
   ...linhas.map(({m,titulo,quem,p})=>[format(m.at),MOVIMENTOS[m.kind]??m.kind,titulo,p?.ca??'',m.quantity,quem,nome(m.actor),SITUACOES[m.from_state??'']??'',SITUACOES[m.to_state??'']??'',m.note])]);
  const url=URL.createObjectURL(new Blob([corpo],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='historico-epi.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 // Recibos anteriores ao controle não têm movimento: aparecem pela própria entrega.
 const comMovimento=new Set(dados.movimentos.filter(m=>m.kind==='recebimento').map(m=>m.request_id));
 const antigos=dados.pedidos.filter(p=>p.status==='received'&&!comMovimento.has(p.id)&&eDemo(p.profile_id)===demo);
 return <>
  <div className="epi-campos"><label className="epi-campo">Buscar (equipamento, pessoa, CA ou identificação)<input type="search" value={busca} onChange={e=>setBusca(e.target.value)}/></label>
   <label className="epi-campo">Movimento<select value={tipo} onChange={e=>setTipo(e.target.value)}><option value="">Todos</option>{Object.entries(MOVIMENTOS).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label></div>
  <div className="epi-actions"><button type="button" className="secondary-action" disabled={!linhas.length} onClick={baixar}>Baixar relatório (CSV)</button></div>
  {!linhas.length&&<p>Nenhuma movimentação registrada.</p>}
  {linhas.slice(0,limite).map(({m,titulo,quem,p})=><div className="epi-row" key={m.id}><b>{MOVIMENTOS[m.kind]??m.kind} · {titulo}</b><small>{[format(m.at),'Qtd. '+m.quantity,quem,'por '+nome(m.actor),m.note].filter(Boolean).join(' · ')}</small>{m.kind==='recebimento'&&p&&<Assinatura db={db} id={p.id}/>}</div>)}
  {linhas.length>limite&&<button type="button" className="secondary-action" onClick={()=>setLimite(n=>n+50)}>Mostrar mais</button>}
  {antigos.length>0&&<details className="epi-row"><summary>Recebimentos anteriores ao histórico de movimentações ({antigos.length})</summary>{antigos.map(p=><div className="epi-sub" key={p.id}><b>{p.item}{p.ca?' · CA '+p.ca:''}</b><small>{nome(p.profile_id)} · assinado em {format(p.received_at)}</small><Assinatura db={db} id={p.id}/></div>)}</details>}
 </>;
}

export function Fichas({db,dados,demo,nome,eDemo}:{db:SupabaseClient;dados:Dados;demo:boolean;nome:(id:string|null)=>string;eDemo:(id:string)=>boolean}){
 const [erro,setErro]=useState<Record<string,string>>({}),[ocupado,setOcupado]=useState('');
 const pessoas=[...new Set(dados.pedidos.filter(p=>p.status==='delivered'||p.status==='received').map(p=>p.profile_id))].filter(id=>eDemo(id)===demo).sort((a,b)=>nome(a).localeCompare(nome(b),'pt-BR'));
 async function relatorio(id:string){
  setOcupado(id);setErro(e=>({...e,[id]:''}));
  try{const {baixarRelatorioDevolucoes}=await import('../fichaPdf');await baixarRelatorioDevolucoes(db,id,n=>'Devoluções de EPI - '+n)}
  catch(x){setErro(e=>({...e,[id]:mensagem(x)}))}finally{setOcupado('')}
 }
 if(!pessoas.length)return <p>Nenhuma entrega registrada.</p>;
 return <>{pessoas.map(id=><article className="epi-row" key={id} aria-label={'Ficha de '+nome(id)}><b>{nome(id)}</b><FichaEpi db={db} owner={id}/>
  {dados.devolucoes.some(d=>d.profile_id===id)&&<button type="button" className="secondary-action" disabled={ocupado===id} onClick={()=>void relatorio(id)}>Relatório de devoluções (PDF)</button>}
  {erro[id]&&<p role="alert">{erro[id]}</p>}</article>)}</>;
}
