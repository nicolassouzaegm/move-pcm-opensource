import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {custoDoItem,custoMaoDeObra,horasPorCliente,porEquipamento,MAXIMO_HORAS,type Item} from './domain/fechamento.mjs';
import {deslocamentoPorCliente,numero,type ViagemDoMes} from './domain/viagem.mjs';
import {formatarReais} from '../supabase/functions/financeiro/dominio/dinheiro.ts';

const horas=(h:number)=>h.toLocaleString('pt-BR',{maximumFractionDigits:2})+' h';

/** Custo de mão de obra do mês por cliente. Os valores digitados ficam só na tela. */
export function HorasCusto({db,itens,pessoas,viagens}:{db:SupabaseClient;itens:Item[];pessoas:Map<string,string>;viagens:ViagemDoMes[]|'falha'}){
 // null: carregando ou o banco sem a função.
 const [mensal,setMensal]=useState<Map<string,number>|'falha'|null>(null);
 useEffect(()=>{let vale=true;void db.rpc('pcm_contract_prices').then(r=>{if(vale)setMensal(r.error?(['PGRST202','42883'].includes(r.error.code)?null:'falha'):new Map(((r.data??[]) as {client_id:string;monthly_cents:number}[]).map(p=>[p.client_id,Number(p.monthly_cents)])))});return()=>{vale=false}},[db]);
 const cadastrado=(id:string)=>mensal instanceof Map?mensal.get(id):undefined;
 const cobrado=(id:string)=>receitas[id]??(cadastrado(id)?(cadastrado(id)!/100).toLocaleString('pt-BR',{minimumFractionDigits:2}):'');
 const [custos,setCustos]=useState<Record<string,string>>({}),[receitas,setReceitas]=useState<Record<string,string>>({});
 const grupos=horasPorCliente(itens).sort((a,b)=>b.horas-a.horas||a.cliente.localeCompare(b.cliente,'pt-BR'));
 const ids=[...new Set(grupos.flatMap(g=>g.pessoas.map(([p])=>p)))].sort((a,b)=>(pessoas.get(a)??'').localeCompare(pessoas.get(b)??'','pt-BR'));
 const lidos=Object.fromEntries(ids.map(id=>[id,numero(custos[id]??'')]));
 const invalido=[...Object.values(custos),...Object.values(receitas)].some(v=>Number.isNaN(numero(v)));
 const algum=Object.values(lidos).some(v=>v!=null);
 const desloc=deslocamentoPorCliente(viagens==='falha'?[]:viagens);
 const semAtendimento=[...desloc.porCliente].filter(([id])=>!grupos.some(g=>g.id===id)).reduce((n,[,v])=>n+v,0);
 if(!grupos.length)return <section className="panel">Nenhum atendimento neste mês.</section>;
 return <section className="panel horas-custo" aria-label="Horas e custo">
  <p className="muted">Digite o custo por hora de cada pessoa. O valor cobrado vem do valor mensal cadastrado em Contratos e pode ser trocado aqui. Nada é gravado. A margem desconta a mão de obra e o deslocamento das viagens guardadas com o cliente escolhido; não desconta peças, impostos nem custos fixos.</p>
  {mensal==='falha'&&<p role="alert">Não foi possível consultar os valores mensais dos contratos.</p>}
  {viagens==='falha'&&<p role="alert">Não foi possível consultar as viagens guardadas: a margem abaixo está sem o deslocamento.</p>}
  {desloc.semCliente>0&&<p className="muted">Viagens do mês sem cliente escolhido: {formatarReais(desloc.semCliente)}, fora das margens.</p>}
  {semAtendimento>0&&<p className="muted">Viagens para clientes sem atendimento neste mês: {formatarReais(semAtendimento)}.</p>}
  {ids.length>0&&<div className="cv-campos">{ids.map(id=><label key={id}>Custo por hora de {pessoas.get(id)??'pessoa não informada'} (R$)<input inputMode="decimal" value={custos[id]??''} onChange={e=>setCustos({...custos,[id]:e.target.value})}/></label>)}</div>}
  {invalido&&<p role="alert">Há um campo que não é número. Use, por exemplo, 1.250,50.</p>}
  <ul>{grupos.map(g=>{
   const receita=numero(cobrado(g.id)),r=invalido?null:custoMaoDeObra(g,lidos,receita),viagem=desloc.porCliente.get(g.id)??0;
   return <li key={g.id}><span><b>{g.cliente}</b> · {g.atendimentos} atendimento(s) · {horas(g.horas)}</span>
    {g.pessoas.length>0&&<small>{g.pessoas.map(([p,h])=>(pessoas.get(p)??'Não informado')+' '+horas(h)).join(' · ')}</small>}
    {g.repetidos>0&&<small>{g.repetidos} registro(s) importado(s) no mesmo dia e equipamento de um do Move Gestão: as horas dos dois estão somadas, confira.</small>}
    {viagem>0&&<small>Deslocamento (viagens guardadas): <b>{formatarReais(viagem)}</b></small>}
    {r&&algum&&<small>Mão de obra: <b>{formatarReais(r.custo)}</b></small>}
    <details><summary>Por equipamento e atendimento</summary>
     <ul>{porEquipamento(g,invalido?{}:lidos).map(e=><li key={e.id}><span>{e.nome}: {e.atendimentos} atendimento(s) · {horas(e.horas)}{!invalido&&algum&&' · '+formatarReais(e.custo)}</span></li>)}</ul>
     <ul>{g.itens.map(i=>{const c=invalido?null:custoDoItem(i,lidos);return <li key={i.id}><span>{i.dia.split('-').reverse().join('/')} · {i.servico} · {i.equipamentos.join(', ')||'Sem equipamento'}: {i.horas===null?'sem horário utilizável':horas(i.horas)}{c!==null&&' · '+formatarReais(c)}</span></li>})}</ul>
     <p className="muted">Atendimento com mais de um equipamento é dividido em partes iguais entre eles.</p>
    </details>
    <label>Valor cobrado (R$, opcional)<input aria-label={'Valor cobrado de '+g.cliente+' (R$, opcional)'} inputMode="decimal" value={cobrado(g.id)} onChange={e=>setReceitas({...receitas,[g.id]:e.target.value})}/></label>
    {receitas[g.id]===undefined&&cadastrado(g.id)?<small>Valor mensal cadastrado hoje em Contratos; em meses anteriores pode ter sido outro.</small>:mensal instanceof Map&&!cadastrado(g.id)&&<small>Sem valor mensal cadastrado em Contratos.</small>}
    {r&&algum&&r.margem!=null&&<small>{r.falta.length?'Margem antes do que falta':viagem?'Margem de mão de obra e deslocamento':'Margem de mão de obra'}: <b>{formatarReais(r.margem-viagem)}</b></small>}
    {r&&r.falta.some(f=>algum||!f.includes('sem custo'))&&<small>Conta incompleta: {r.falta.filter(f=>algum||!f.includes('sem custo')).join(', ')}.</small>}
   </li>})}</ul>
  <p className="muted">Horas = fim menos início de cada atendimento. Sem horário, com duração zero ou acima de {MAXIMO_HORAS} h, fica fora da soma e é apontado. Atendimento do Move Gestão conta só o técnico que o registrou.</p>
 </section>;
}
