// "Composição do valor do serviço": itens de cobrança, desconto e rentabilidade. Só o Financeiro enxerga.
// Nada aqui emite cobrança, conta a receber ou documento: quem envia continua sendo o gestor, no botão próprio.
import React,{useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {lerDinheiro} from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import {calcular,lerPercentual,lerQuantidade,quantidadeTexto,reais,totalLinha,UNIDADES} from '../domain/composicao.mjs';
import './composicao.css';

export type Cobranca={cents:number;description:string;batch:string|null;title_id:number|null};
export type EstadoComposicao={charge:Cobranca|null;locked:string|null;total:number;temItens:boolean;alterada:boolean;recarregar:()=>void};
type ItemSalvo={id:string;category_id:string;category_name:string;description:string;quantity:number;unit:string;unit_cents:number|null;cost_cents:number|null;note:string};
type Categoria={id:string;name:string;active:boolean};
type Dados={version:number;discount_kind:'reais'|'percent';discount_value:number;items:ItemSalvo[];locked:string|null;charge:Cobranca|null;categories:Categoria[];updated_at:string|null;updated_by:string|null};
type Item={chave:string;id?:string;category_id:string;category_name:string;description:string;quantity:string;unit:string;unit_value:string;cost_value:string;note:string;aberto:boolean};
type Rascunho={tipo:'reais'|'percent';desconto:string;itens:Item[]};

const texto=(c:number|null)=>c===null||c===undefined?'':(c/100).toFixed(2).replace('.',',');
const dinheiro=(t:string)=>{if(!t.trim())return null;try{const c=lerDinheiro(t);return c<0?undefined:c}catch{return undefined}};
let contador=0;
const chave=()=>'n'+(++contador);
const paraItem=(i:ItemSalvo,aberto=false):Item=>({chave:i.id||chave(),id:i.id||undefined,category_id:i.category_id,category_name:i.category_name,description:i.description,quantity:String(i.quantity).replace('.',','),unit:i.unit,unit_value:texto(i.unit_cents),cost_value:texto(i.cost_cents),note:i.note??'',aberto});
const paraRascunho=(d:Dados):Rascunho=>({tipo:d.discount_kind,desconto:!d.discount_value?'':d.discount_kind==='percent'?String(d.discount_value/100).replace('.',','):texto(d.discount_value),itens:d.items.map(i=>paraItem(i))});

/** O que vai para o banco, ou a primeira coisa a corrigir. */
function montar(r:Rascunho){
 let erro:string|null=null;const falha=(m:string)=>{erro??=m};
 const items=r.itens.map((i,n)=>{
  const q=lerQuantidade(i.quantity),unit_cents=dinheiro(i.unit_value),cost_cents=dinheiro(i.cost_value),nome='Item '+(n+1)+': ';
  if(!i.category_id)falha(nome+'escolha a categoria.');
  if(!i.description.trim())falha(nome+'informe a descrição.');
  if(q===null)falha(nome+'confira a quantidade (até 3 casas).');
  if(unit_cents===undefined||cost_cents===undefined)falha(nome+'confira o valor em reais.');
  return {id:i.id,category_id:i.category_id,description:i.description.trim(),quantity:q??'0',unit:i.unit,unit_cents:unit_cents??null,cost_cents:cost_cents??null,note:i.note.trim()};
 });
 const desconto=r.tipo==='percent'?lerPercentual(r.desconto):r.desconto.trim()?dinheiro(r.desconto):0;
 if(desconto===null||desconto===undefined)falha('Confira o desconto.');
 const conta=calcular(items,r.tipo,desconto??0);
 if(conta.erro)falha(conta.erro);
 return {erro:erro as string|null,conta,dados:{discount_kind:r.tipo,discount_value:desconto??0,items}};
}

export function ComposicaoValor({db,refId,onSalvo,cobranca,semRecurso=null,copiarDe}:{db:SupabaseClient;refId:string;onSalvo?:()=>void;cobranca?:(e:EstadoComposicao)=>React.ReactNode;semRecurso?:React.ReactNode;copiarDe?:{equipamento:string;dia:string}}){
 const [dados,D]=useState<Dados|null>(null),[rascunho,R]=useState<Rascunho|null>(null),[situacao,S]=useState<'carregando'|'pronto'|'sem-recurso'|'sem-acesso'|'falha'>('carregando');
 const [busy,B]=useState(false),[msg,M]=useState(''),[aviso,A]=useState(''),[versao,V]=useState(0),[origem,O]=useState<ItemSalvo[]|null>(null),[categorias,Cats]=useState(false);
 const pedido=useRef({payload:'',id:''}),raiz=useRef<HTMLDivElement>(null),enviando=useRef(false);
 const receber=(d:Dados)=>{D(d);R(paraRascunho(d));S('pronto')};
 useEffect(()=>{let live=true;void (async()=>{
  try{const r=await db.rpc('pcm_composition',{p_ref:refId});if(!live)return;
   if(r.error){const c=r.error.code;S(c==='PGRST202'?'sem-recurso':c==='42501'?'sem-acesso':'falha');return}
   const d=r.data as Dados|null;if(!d||!Array.isArray(d.items)){S('sem-recurso');return}
   receber(d);
  }catch{if(live)S('falha')}
 })();return()=>{live=false}},[db,refId,versao]);
 // O atendimento pode reaproveitar o que foi composto no agendamento do mesmo equipamento e dia.
 const vazia=!!dados&&!dados.items.length&&!dados.locked;
 useEffect(()=>{O(null);if(!vazia||!copiarDe)return;let live=true;void (async()=>{
  const p=await db.from('plan_day_items').select('id').eq('appointment_equipment',copiarDe.equipamento).eq('day',copiarDe.dia);
  for(const l of Array.isArray(p.data)?p.data:[]){const r=await db.rpc('pcm_composition',{p_ref:'plan:'+l.id});const d=r.data as Dados|null;if(!live)return;if(d?.items?.length){O(d.items);return}}
 })().catch(()=>{});return()=>{live=false}},[db,vazia,copiarDe?.equipamento,copiarDe?.dia]);

 if(situacao==='sem-recurso')return <>{semRecurso}</>;
 if(situacao==='sem-acesso'||situacao==='carregando')return null;
 if(situacao==='falha'||!dados||!rascunho)return <p role="alert">Não foi possível consultar o valor do serviço. <button type="button" className="secondary-action" onClick={()=>{S('carregando');V(n=>n+1)}}>Tentar novamente</button></p>;

 const m=montar(rascunho),salvo=montar(paraRascunho(dados)),alterada=JSON.stringify(m.dados)!==JSON.stringify(salvo.dados),somente=!!dados.locked,c=m.conta;
 const mexer=(f:(r:Rascunho)=>Rascunho)=>{M('');A('');R(r=>r&&f(r));raiz.current?.dispatchEvent(new Event('input',{bubbles:true}))};
 const mudar=(k:string,campos:Partial<Item>)=>mexer(r=>({...r,itens:r.itens.map(i=>i.chave===k?{...i,...campos}:i)}));
 const padrao=(nome:string)=>dados.categories.find(x=>x.active&&x.name===nome);
 function adicionar(){
  // Serviço com um só valor lançado: ele vira o primeiro item, para o total não mudar sem o gestor ver.
  if(!rascunho!.itens.length&&!dados!.items.length&&dados!.charge){
   const cat=padrao('Serviço principal')??dados!.categories.find(x=>x.active);
   mexer(r=>({...r,itens:[paraItem({id:'',category_id:cat?.id??'',category_name:cat?.name??'',description:dados!.charge!.description,quantity:1,unit:'Serviço',unit_cents:dados!.charge!.cents,cost_cents:null,note:''},true)]}));
   A('O valor já lançado virou o primeiro item.');return;
  }
  mexer(r=>({...r,itens:[...r.itens,{chave:chave(),category_id:'',category_name:'',description:'',quantity:'1',unit:'Unidade',unit_value:'',cost_value:'',note:'',aberto:true}]}));
 }
 async function salvar(e:React.FormEvent){
  e.preventDefault();if(enviando.current||somente)return;
  if(m.erro){M(m.erro);return}
  if(!navigator.onLine){M('Conecte-se à internet para salvar.');return}
  // Repetir o mesmo envio (rede caiu, clique duplo) usa a mesma chave: o banco grava uma vez só.
  const payload=refId+dados!.version+JSON.stringify(m.dados);
  if(pedido.current.payload!==payload)pedido.current={payload,id:crypto.randomUUID()};
  enviando.current=true;B(true);M('');A('');
  try{const r=await db.rpc('pcm_save_composition',{p_ref:refId,p_version:dados!.version,p_request:pedido.current.id,p_data:m.dados});if(r.error){M(r.error.message);return}
   receber(r.data as Dados);A('Composição salva.');onSalvo?.();
  }catch(err){M((err as Error).message)}finally{enviando.current=false;B(false)}
 }
 const recarregar=()=>{if(alterada&&!window.confirm('Descartar as alterações não salvas?'))return;M('');A('');V(n=>n+1)};
 const semNada=!rascunho.itens.length;

 return <div className="composicao" ref={raiz} data-composicao data-sujo={alterada?'1':undefined}>
  <form onSubmit={salvar} onKeyDown={e=>{if(e.key==='Enter'&&(e.target as HTMLElement).tagName==='INPUT')e.preventDefault()}} noValidate>
   <section aria-label="Composição do valor do serviço">
   <h4>Composição do valor do serviço</h4>
   {somente&&<p className="muted">Somente leitura. {dados.locked}</p>}
   {semNada&&!dados.items.length&&<p><strong>Valor do serviço: </strong>{dados.charge?reais(dados.charge.cents):'não informado'}</p>}
   {rascunho.itens.length>0&&<ul className="comp-itens">{rascunho.itens.map((i,n)=>{
    const q=lerQuantidade(i.quantity),unit=dinheiro(i.unit_value)??null,custo=dinheiro(i.cost_value)??null,total=q===null?null:totalLinha(q,unit),nome=i.description.trim()||'item '+(n+1);
    const opcoes=dados.categories.filter(x=>x.active||x.id===i.category_id);
    return <li key={i.chave} data-item>
     <div className="comp-linha">
      <div><b>{i.description.trim()||'Item sem descrição'}</b><small>{[i.category_name,(q===null?i.quantity:quantidadeTexto(q))+' '+i.unit+(unit===null?' · sem valor':' × '+reais(unit)),custo!==null&&'custo '+reais(custo),i.note.trim()].filter(Boolean).join(' · ')}</small></div>
      <strong className="comp-total">{total===null?'—':reais(total)}</strong>
     </div>
     {!somente&&<div className="comp-acoes"><button type="button" className="secondary-action" aria-label={(i.aberto?'Concluir item: ':'Editar item: ')+nome} aria-expanded={i.aberto} onClick={()=>R(r=>r&&{...r,itens:r.itens.map(x=>x.chave===i.chave?{...x,aberto:!x.aberto}:x)})}>{i.aberto?'Concluir':'Editar'}</button><button type="button" className="secondary-action comp-excluir" aria-label={'Excluir item: '+nome} onClick={()=>mexer(r=>({...r,itens:r.itens.filter(x=>x.chave!==i.chave)}))}>Excluir</button></div>}
     {i.aberto&&!somente&&<div className="comp-campos">
      <label>Categoria<select value={i.category_id} onChange={e=>mudar(i.chave,{category_id:e.target.value,category_name:dados.categories.find(x=>x.id===e.target.value)?.name??''})}><option value="">Selecione</option>{opcoes.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="comp-largo">Descrição<input value={i.description} maxLength={200} onChange={e=>mudar(i.chave,{description:e.target.value})}/></label>
      <label>Quantidade<input inputMode="decimal" value={i.quantity} onChange={e=>mudar(i.chave,{quantity:e.target.value})}/></label>
      <label>Unidade<select value={i.unit} onChange={e=>mudar(i.chave,{unit:e.target.value})}>{UNIDADES.map(u=><option key={u}>{u}</option>)}</select></label>
      <label>Valor unitário de cobrança (R$)<input inputMode="decimal" placeholder="0,00" value={i.unit_value} onChange={e=>mudar(i.chave,{unit_value:e.target.value})}/></label>
      <label>Custo interno unitário (R$, opcional)<input inputMode="decimal" placeholder="0,00" value={i.cost_value} onChange={e=>mudar(i.chave,{cost_value:e.target.value})}/></label>
      <label className="comp-largo">Observação (opcional)<input value={i.note} maxLength={500} onChange={e=>mudar(i.chave,{note:e.target.value})}/></label>
     </div>}
    </li>})}</ul>}
   {!somente&&<div className="comp-acoes">
    <button type="button" className="secondary-action" onClick={adicionar}>+ Adicionar item</button>
    {semNada&&origem&&<button type="button" className="secondary-action" onClick={()=>mexer(r=>({...r,itens:origem.map(i=>paraItem({...i,id:''}))}))}>Copiar composição do agendamento</button>}
    <button type="button" className="comp-discreto" aria-expanded={categorias} onClick={()=>Cats(!categorias)}>Categorias</button>
   </div>}
   {categorias&&!somente&&<Categorias db={db} lista={dados.categories} mudou={lista=>D(d=>d&&{...d,categories:lista})}/>}
   {!semNada&&<>
    {!somente&&<div className="comp-campos comp-desconto">
     <label>Desconto em<select value={rascunho.tipo} onChange={e=>mexer(r=>({...r,tipo:e.target.value as Rascunho['tipo'],desconto:''}))}><option value="reais">Reais (R$)</option><option value="percent">Percentual (%)</option></select></label>
     <label>Desconto<input inputMode="decimal" placeholder="0" value={rascunho.desconto} onChange={e=>mexer(r=>({...r,desconto:e.target.value}))}/></label>
    </div>}
    <dl className="comp-resumo"><div><dt>Subtotal</dt><dd>{reais(c.subtotal)}</dd></div><div><dt>Desconto</dt><dd>{reais(c.desconto)}</dd></div><div className="comp-destaque"><dt>Total</dt><dd>{reais(c.total)}</dd></div></dl>
    <dl className="comp-resumo comp-rentabilidade" aria-label="Rentabilidade (uso interno)"><div><dt>Cobrado</dt><dd>{reais(c.total)}</dd></div><div><dt>Custo interno</dt><dd>{reais(c.custo)}</dd></div><div><dt>Resultado bruto</dt><dd>{reais(c.resultado)}</dd></div><div><dt>Margem</dt><dd>{c.margem===null?'—':c.margem.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%'}</dd></div></dl>
    {c.semValor>0&&<p className="muted">{c.semValor} item(ns) sem valor não entram no total.</p>}
    {c.semCusto>0&&c.custo>0&&<p className="muted">{c.semCusto} item(ns) sem custo informado: o resultado considera só os custos lançados.</p>}
   </>}
   {msg&&<p role="alert">{msg} {msg.includes('Recarregue')&&<button type="button" className="secondary-action" onClick={recarregar}>Recarregar</button>}</p>}
   {aviso&&<p role="status">{aviso}</p>}
   {alterada&&!somente&&<div className="comp-acoes comp-salvar"><button type="submit" className="report-primary" disabled={busy}>{busy?'Salvando…':'Salvar composição'}</button><button type="button" className="secondary-action" disabled={busy} onClick={()=>{M('');A('');R(paraRascunho(dados))}}>Descartar alterações</button></div>}
   </section>
  </form>
  {cobranca?.({charge:dados.charge,locked:dados.locked,total:salvo.conta.total,temItens:dados.items.length>0,alterada,recarregar:()=>V(n=>n+1)})}
 </div>;
}

/** Cadastro simples de categorias. Inativar não apaga nem muda o que já foi lançado. */
function Categorias({db,lista,mudou}:{db:SupabaseClient;lista:Categoria[];mudou:(l:Categoria[])=>void}){
 const [nova,N]=useState(''),[erro,E]=useState(''),[busy,B]=useState(false),[nomes,Ns]=useState<Record<string,string>>({});
 async function gravar(id:string|null,name:string,active:boolean){
  if(busy)return;B(true);E('');
  try{const r=await db.rpc('pcm_save_category',{p_id:id,p_name:name,p_active:active});if(r.error){E(r.error.message);return}
   const item={id:id??String(r.data),name:name.trim(),active};mudou(id?lista.map(x=>x.id===id?item:x):[...lista,item]);if(!id)N('');
  }catch(e){E((e as Error).message)}finally{B(false)}
 }
 return <div className="comp-categorias" role="group" aria-label="Categorias de cobrança" onInput={e=>e.stopPropagation()} onChange={e=>e.stopPropagation()}>
  <div className="comp-linha"><input aria-label="Nova categoria" placeholder="Nova categoria" maxLength={60} value={nova} onChange={e=>N(e.target.value)}/><button type="button" className="secondary-action" disabled={busy||!nova.trim()} onClick={()=>void gravar(null,nova,true)}>Cadastrar</button></div>
  {erro&&<p role="alert">{erro}</p>}
  <ul>{lista.map(c=>{const nome=nomes[c.id]??c.name;return <li key={c.id} className="comp-linha">
   <input aria-label={'Nome da categoria '+c.name} maxLength={60} value={nome} onChange={e=>Ns(n=>({...n,[c.id]:e.target.value}))}/>
   {nome.trim()!==c.name&&<button type="button" className="secondary-action" disabled={busy} onClick={()=>void gravar(c.id,nome,c.active)}>Salvar nome</button>}
   <button type="button" className="secondary-action" disabled={busy} onClick={()=>void gravar(c.id,c.name,!c.active)} aria-label={(c.active?'Inativar ':'Reativar ')+c.name}>{c.active?'Inativar':'Reativar'}</button>
  </li>})}</ul>
 </div>;
}
