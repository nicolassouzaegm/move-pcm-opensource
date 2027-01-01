import {Filtros,filtrosAtivos} from '../ui/Filtros';
import {useCamada} from '../voltar';
import {useEffect,useRef,useState} from 'react';
import type {Row} from '../domain/move-ai.mjs';
import {DataTable,StatCard,type ColunaTabela} from '../ui/index.ts';

export type Detalhe={titulo:string;explicacao:string;grupos:{nome:string;linhas:Row[]}[];acao:string;abrir:()=>void};
const dia=(s:string|null)=>s?s.slice(0,10).split('-').reverse().join('/'):'sem data';
const COLUNAS:ColunaTabela<Row>[]=[{id:'texto',titulo:'Registro',celula:l=>l.text,ordem:l=>l.text},{id:'data',titulo:'Data',celula:l=>dia(l.date),tipo:'data',ordem:l=>l.date?.slice(0,10)??null}];
const simples=(t:string)=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

/** Registros que formam um indicador. Abre sobre a tela: ao fechar, a posição é a mesma. */
export function Lista({detalhe,fechar}:{detalhe:Detalhe;fechar:()=>void}){
 const janela=useRef<HTMLDialogElement>(null),[busca,setBusca]=useState('');
 useCamada(true,fechar);
 useEffect(()=>{const d=janela.current!;d.showModal();return()=>d.close()},[]);
 const termo=simples(busca.trim());
 return <dialog ref={janela} className="move-ai-lista" aria-labelledby="titulo-lista" onClose={fechar} onClick={e=>{if(e.target===e.currentTarget)fechar()}}>
  <header>
   <div><h3 id="titulo-lista">{detalhe.titulo}</h3><button type="button" className="secondary-action" onClick={fechar}>Voltar</button></div>
   <p className="muted">{detalhe.explicacao}</p>
   <Filtros ativos={filtrosAtivos(busca)} limpar={()=>setBusca('')}><input type="search" aria-label="Filtrar lista" placeholder="Filtrar" value={busca} onChange={e=>setBusca(e.target.value)}/></Filtros>
   <button type="button" onClick={detalhe.abrir}>{detalhe.acao}</button>
  </header>
  <div className="move-ai-lista-corpo">{detalhe.grupos.map(g=>{const linhas=termo?g.linhas.filter(l=>simples(l.text+' '+dia(l.date)).includes(termo)):g.linhas;
   return <section key={g.nome} aria-label={g.nome}><h4>{g.nome}: {g.linhas.length}{termo&&' · no filtro: '+linhas.length}</h4>
    <DataTable rotulo={g.nome} colunas={COLUNAS} linhas={linhas} chave={l=>l.id} vazio="Nenhum registro." estreito="rolagem"/></section>})}</div>
 </dialog>;
}

/** Cartão compacto: abre os registros que formam o número. Fica vermelho só quando há o que resolver. */
export function Cartao({titulo,valor,nota,tom,abrir}:{titulo:string;valor:string|number|null;nota?:string;tom?:boolean;abrir:()=>void}){
 return tom?<StatCard variante="alert" nivel="cuidado" titulo={titulo} valor={valor} nota={nota} abrir={abrir}/>:<StatCard variante="compact" titulo={titulo} valor={valor} nota={nota} abrir={abrir}/>;
}
