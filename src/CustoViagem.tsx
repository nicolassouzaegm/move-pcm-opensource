import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {ViagensGuardadas} from './ViagensGuardadas';
import {custoViagem,numero} from './domain/viagem.mjs';

const reais=(v:number)=>(v/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const CAMPOS=[['km','Distância total, ida e volta (km)'],['kmPorLitro','Consumo (km por litro)'],['litro','Preço do litro (R$)'],['desgasteKm','Manutenção e desgaste por km (R$)'],['horasViagem','Horas na estrada'],['pedagio','Pedágios (R$)'],['alimentacao','Alimentação (R$)'],['hospedagem','Hospedagem (R$)'],['outros','Outros (R$)']] as const;
type Linha={nome:string;horas:string;receita:string;cliente:string};
const nova=():Linha=>({nome:'',horas:'',receita:'',cliente:''});

/** Conta feita na hora; só é gravada se a pessoa mandar guardar. */
export function CustoViagem({db}:{db:SupabaseClient}){
 const [campos,setCampos]=useState<Record<string,string>>({}),[equipe,setEquipe]=useState(['']),[linhas,setLinhas]=useState<Linha[]>([nova()]);
 const [aberto,setAberto]=useState(false),[clientes,setClientes]=useState<{id:string;name:string}[]|'falha'>([]);
 useEffect(()=>{if(!aberto)return;let vale=true;void db.from('clients').select('id,name').order('name').limit(1000).then(x=>{if(vale)setClientes(x.error?'falha':(x.data??[]))});return()=>{vale=false}},[db,aberto]);
 const lidos=Object.fromEntries(CAMPOS.map(([id])=>[id,numero(campos[id]??'')])) as Record<typeof CAMPOS[number][0],number|null>;
 const custos=equipe.map(numero),atendimentos=linhas.map((l,i)=>({nome:l.nome.trim()||(Array.isArray(clientes)?clientes.find(c=>c.id===l.cliente)?.name:'')||'Atendimento '+(i+1),horas:numero(l.horas),receita:numero(l.receita)}));
 const invalido=[...Object.values(lidos),...custos,...atendimentos.flatMap(a=>[a.horas,a.receita])].some(v=>Number.isNaN(v));
 const comecou=Object.values(campos).some(v=>v.trim())||equipe.some(v=>v.trim());
 const r=!invalido&&comecou?custoViagem({...lidos,custosHora:custos.filter((v):v is number=>v!=null),atendimentos}):null;
 const mudar=(i:number,campo:keyof Linha,valor:string)=>setLinhas(linhas.map((l,n)=>n===i?{...l,[campo]:valor}:l));
 const campo=(rotulo:string,valor:string,aoMudar:(v:string)=>void,texto=false)=><label key={rotulo}>{rotulo}<input inputMode={texto?'text':'decimal'} value={valor} onChange={e=>aoMudar(e.target.value)}/></label>;
 return <details className="panel custo-viagem" onToggle={e=>setAberto(e.currentTarget.open)}>
  <summary>Calcular o custo de uma viagem</summary>
  <p className="muted">Estimativa a partir do que você digitar. Só é gravada se você guardar a viagem; o custo por hora de cada pessoa não é salvo.</p>
  <div className="cv-campos">{CAMPOS.map(([id,rotulo])=>campo(rotulo,campos[id]??'',v=>setCampos({...campos,[id]:v})))}</div>
  <h4>Equipe</h4>
  <div className="cv-campos">{equipe.map((v,i)=>campo('Custo por hora da pessoa '+(i+1)+' (R$)',v,x=>setEquipe(equipe.map((y,n)=>n===i?x:y))))}</div>
  <button type="button" className="secondary-action" onClick={()=>setEquipe([...equipe,''])}>Adicionar pessoa</button>
  <h4>Atendimentos da viagem</h4>
  {linhas.map((l,i)=><fieldset key={i} className="cv-campos"><legend>Atendimento {i+1}</legend>
   {Array.isArray(clientes)&&clientes.length>0&&<label>Cliente do atendimento {i+1} (opcional)<select value={l.cliente} onChange={e=>mudar(i,'cliente',e.target.value)}><option value="">Sem cliente escolhido</option>{clientes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
   {campo('Cliente ou OS do atendimento '+(i+1),l.nome,v=>mudar(i,'nome',v),true)}
   {campo('Horas de execução do atendimento '+(i+1),l.horas,v=>mudar(i,'horas',v))}
   {campo('Valor cobrado no atendimento '+(i+1)+' (R$, opcional)',l.receita,v=>mudar(i,'receita',v))}
  </fieldset>)}
  <button type="button" className="secondary-action" onClick={()=>setLinhas([...linhas,nova()])}>Adicionar atendimento</button>
  {clientes==='falha'&&<p role="alert">Não foi possível listar os clientes. A viagem pode ser guardada sem vincular.</p>}
  {invalido&&<p role="alert">Há um campo que não é número. Use, por exemplo, 1.250,50.</p>}
  {r&&<div role="status">
   {(r.faltando.length>0||r.semHoras)&&<p><strong>Conta incompleta.</strong> Falta: {[...r.faltando,...(r.semHoras?['horas de execução']:[])].join(', ')}. O que falta entra como zero e o custo real é maior.</p>}
   <h4>Custo da viagem: {reais(r.viagem)}</h4>
   <ul>{r.linhas.filter(([,v])=>v>0).map(([n,v])=><li key={n}>{n}: {reais(v)}</li>)}</ul>
   <h4>Por atendimento</h4>
   <ul>{r.itens.map((i,n)=><li key={n}><b>{i.nome}</b>: {reais(i.total)} (viagem {reais(i.viagem)} + execução {reais(i.execucao)}){i.margem!=null&&<>. {i.completo?'Margem':'Margem antes dos custos que faltam'}: <b>{reais(i.margem)}</b></>}</li>)}</ul>
   <p className="muted">Combustível = km ÷ consumo × preço do litro. Equipe = horas × soma dos custos por hora. A viagem é dividida na proporção das horas de execução; sem horas, em partes iguais. Não inclui peças, impostos nem custos fixos da empresa.</p>
  </div>}
  <ViagensGuardadas db={db} resultado={r&&{...r,itens:r.itens.map((i,n)=>({...i,cliente:linhas[n]?.cliente||undefined}))}}/>
 </details>;
}
