import {useCallback,useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {criarApi,type Dados,type Resumo} from '../vendas/api';
import {dia,emAberto,reais,situacaoProposta,tarefas,valorPropostas,visiveis} from '../vendas/regras';
import {Cartao,type Detalhe} from './Lista';
import {StatGrid} from '../ui/index.ts';

type Tela='Início'|'Negócios'|'Propostas'|'Laudos';

/** Resumo de Vendas com as regras do próprio módulo. Só leitura. */
export function ResumoVendas({db,abrirVendas,detalhar}:{db:SupabaseClient;abrirVendas:(tela:Tela)=>void;detalhar:(d:Detalhe)=>void}){
 const [v,setV]=useState<{dados:Dados;resumo:Resumo;em:number}|null>(null),[falhou,setFalhou]=useState(false);
 const carregar=useCallback(()=>{setFalhou(false);const api=criarApi(db);Promise.all([api.carregar(),api.resumo()]).then(([dados,resumo])=>setV({dados,resumo,em:Date.now()}),()=>setFalhou(true))},[db]);
 useEffect(carregar,[carregar]);
 const cartoes=()=>{
  const {dados,resumo,em}=v!,hoje=dia(em);
  const negocios=dados.negocios.filter(emAberto),hojeFazer=tarefas(dados.negocios,dados.licitacoes,em),novas=visiveis(dados.licitacoes,dados.ajustes,em).filter(l=>l.situacao==='nova'),abertas=resumo.propostas.filter(p=>situacaoProposta(p,hoje)==='aberta');
  const abrir=(titulo:string,explicacao:string,linhas:Detalhe['grupos'][number]['linhas'],tela:Tela)=>()=>detalhar({titulo,explicacao,grupos:[{nome:titulo,linhas}],acao:'Abrir '+(tela==='Início'?'Vendas':tela),abrir:()=>abrirVendas(tela)});
  return <StatGrid>
   <Cartao titulo="Negócios para hoje" valor={hojeFazer.length} tom={hojeFazer.length>0} nota="Contatos e prazos vencidos ou de hoje" abrir={abrir('Negócios para hoje','Negócios em aberto com contato marcado até hoje ou prazo de licitação apertado.',hojeFazer.map(t=>({id:t.negocio.id,text:t.negocio.cliente+' · '+t.motivo,date:t.negocio.proximo_contato})),'Negócios')}/>
   <Cartao titulo="Negócios em aberto" valor={negocios.length} nota={reais(negocios.reduce((t,n)=>t+Number(n.valor??0),0))} abrir={abrir('Negócios em aberto','Tudo que não foi ganho nem perdido. A data é a do próximo contato.',negocios.map(n=>({id:n.id,text:n.cliente+' · '+n.servico+' · '+reais(n.valor),date:n.proximo_contato})),'Negócios')}/>
   <Cartao titulo="Propostas em aberto" valor={abertas.length} nota={valorPropostas(abertas)} abrir={abrir('Propostas em aberto','Numeradas, dentro da validade e sem resposta final.',abertas.map(p=>({id:p.id,text:p.number_seq?'Proposta nº '+p.number_seq:'Proposta sem número',date:p.data})),'Propostas')}/>
   <Cartao titulo="Licitações para olhar" valor={novas.length} abrir={abrir('Licitações para olhar','Novas, dentro do raio e dos serviços escolhidos. A data é o encerramento.',novas.map(l=>({id:l.id,text:l.orgao+' · '+l.objeto,date:l.encerra?dia(l.encerra):null})),'Início')}/>
  </StatGrid>;
 };
 return <section className="move-ai-bloco" aria-label="Vendas">
  <div className="move-ai-titulo"><h3>Vendas</h3><button type="button" className="secondary-action" onClick={()=>abrirVendas('Início')}>Abrir Vendas</button></div>
  {falhou?<p role="alert">Não foi possível consultar Vendas. <button type="button" onClick={carregar}>Tentar novamente</button></p>:!v?<p role="status">Consultando…</p>:cartoes()}
 </section>;
}
