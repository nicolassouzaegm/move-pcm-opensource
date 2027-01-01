import {useCallback,useEffect,useMemo,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {apiSupabase} from '../financeiro/supabase.ts';
import type {DadosPainel} from '../financeiro/api.ts';
import {fechados,montarLivro,nomeDoMes,parte,recortar,recorte,resultado,type IdIndicador} from '../financeiro/painel.ts';
import {Detalhe} from '../financeiro/Detalhe.tsx';
import {formatarData,hojeEmBrasilia,somarDias} from '../../supabase/functions/financeiro/dominio/datas.ts';
import {formatarReais} from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import {resumoRadar,type ContaAPagar} from '../financeiro/radar.ts';
import {preverCaixa} from '../financeiro/previsao.ts';
import type {BasePrevisao} from '../financeiro/api.ts';
import {Cartao} from './Lista';
import {StatGrid} from '../ui/index.ts';

const reais=(centavos:number)=>(Math.round(centavos/100)||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0});

/** Contas do radar vencidas ou que vencem em 7 dias. Sem nenhuma, não ocupa espaço; falha na consulta aparece. */
function ContasDoRadar({db,hoje}:{db:SupabaseClient;hoje:string}){
 const [contas,setContas]=useState<ContaAPagar[]|'falha'|null>(null);
 useEffect(()=>{let vale=true;apiSupabase(db).aPagar.listar().then(c=>{if(vale)setContas(c)},()=>{if(vale)setContas('falha')});return()=>{vale=false}},[db]);
 // O alerta de caixa só existe quando o previsto fica negativo; falha na consulta é dita.
 const [base,setBase]=useState<BasePrevisao|'falha'|null>(null);
 const temContas=Array.isArray(contas)&&contas.length>0;
 useEffect(()=>{if(!temContas)return;let vale=true;apiSupabase(db).aPagar.basePrevisao().then(b=>{if(vale)setBase(b)},()=>{if(vale)setBase('falha')});return()=>{vale=false}},[db,temContas]);
 if(contas==='falha')return <p role="alert">Não foi possível consultar as contas a pagar anotadas.</p>;
 if(!contas)return null;
 const ate=somarDias(hoje,7),r=resumoRadar(contas,hoje,ate),lista=r.abertas.filter(c=>c.vencimento<=ate);
 const falta=base&&base!=='falha'?preverCaixa(contas,base.boletos,base.saldo,base.saldoEm,hoje).faixas.find(f=>f.saldo!==null&&f.saldo<0):undefined;
 const alerta=base==='falha'?<p role="alert">Não foi possível calcular o caixa previsto.</p>
  :falta?<p role="alert">Caixa previsto negativo até {formatarData(falta.ate)}: {formatarReais(falta.saldo!)}. Conta só o saldo, os boletos a vencer e o radar; confira em Financeiro › Conferir a pagar.</p>:null;
 if(!lista.length)return alerta;
 return <>{alerta}<details className="panel"><summary>Contas a pagar no radar: {r.vencidas.quantidade} vencida(s) ({formatarReais(r.vencidas.total)}) · {r.semana.quantidade} em até 7 dias ({formatarReais(r.semana.total)})</summary>
  <ul>{lista.map(c=><li key={c.id}>{formatarData(c.vencimento)}{c.vencimento<hoje&&' (vencida)'} · {c.beneficiario} · {c.valor_centavos==null?'sem valor':formatarReais(c.valor_centavos)}</li>)}</ul>
  <p className="muted">Anotadas em Financeiro › Conferir a pagar. “Paga” é o que foi marcado lá.</p>
 </details></>;
}

/** Resumo do Painel do Financeiro, com as mesmas contas. Só lê o que já está guardado: não consulta o banco Inter. */
export function ResumoFinanceiro({db,abrirFinanceiro}:{db:SupabaseClient;abrirFinanceiro:()=>void}){
 const [dados,setDados]=useState<DadosPainel|null>(null),[falhou,setFalhou]=useState(false),[aberto,setAberto]=useState<IdIndicador|null>(null);
 const carregar=useCallback(()=>{setFalhou(false);apiSupabase(db).painel.carregar().then(setDados,()=>setFalhou(true))},[db]);
 useEffect(carregar,[carregar]);
 const hoje=hojeEmBrasilia();
 const v=useMemo(()=>{
  if(!dados)return null;
  const livro=montarLivro(dados);if(!livro.meses.length)return {livro,mes:null};
  // Mesma escolha de abertura do Painel: nos primeiros dias, o mês que fechou.
  const prontos=fechados(livro,hoje),mes=Number(hoje.slice(8))<=7&&prontos.length?prontos.at(-1)!:livro.meses.at(-1)!;
  const r=recorte(livro,mes,hoje);
  return {livro,mes,r,contas:resultado(recortar(livro,r.atual))};
 },[dados,hoje]);
 const saldo=dados?.estado.saldo_centavos??null,margem=v?.contas?parte(v.contas.sobra,v.contas.recebido):null;
 return <section className="move-ai-bloco" aria-label="Financeiro">
  <div className="move-ai-titulo"><h3>Financeiro{v?.mes?' · '+nomeDoMes(v.mes):''}</h3><button type="button" className="secondary-action" onClick={abrirFinanceiro}>Abrir Financeiro</button></div>
  <ContasDoRadar db={db} hoje={hoje}/>
  {falhou?<p role="alert">Não foi possível consultar o financeiro. <button type="button" onClick={carregar}>Tentar novamente</button></p>
  :!v?<p role="status">Consultando…</p>
  :!v.contas?<p className="muted">Ainda não há movimentações para mostrar.</p>
  :<>
   <StatGrid>
    <Cartao titulo="Entrou de clientes" valor={reais(v.contas.recebido)} abrir={()=>setAberto('recebido')}/>
    <Cartao titulo="Custos da empresa" valor={reais(v.contas.custos)} abrir={()=>setAberto('custos')}/>
    <Cartao titulo="Sobra da operação" valor={reais(v.contas.sobra)} tom={v.contas.sobra<0} nota={margem===null?'Sem entradas no período':'Margem de '+Math.round(margem*100)+'%'} abrir={()=>setAberto('sobra')}/>
    <Cartao titulo="Dinheiro no banco" valor={saldo===null?null:reais(saldo)} nota={dados!.estado.saldo_em?'Inter em '+new Date(dados!.estado.saldo_em).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}):'Saldo não informado'} abrir={()=>setAberto('saldo')}/>
   </StatGrid>
   {aberto&&<div className="fin"><Detalhe id={aberto} livro={v.livro} periodo={v.r.atual} hoje={hoje} saldo={saldo} fechar={()=>setAberto(null)}/></div>}
  </>}
 </section>;
}
