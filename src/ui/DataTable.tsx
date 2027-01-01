import {useMemo,useState,type ReactNode} from 'react';
import {ordenar,type Ordem} from '../financeiro/ordem.ts';
import './ui.css';

export type ColunaTabela<T>={
 id:string;titulo:string;celula:(linha:T)=>ReactNode;
 /** "numero" alinha à direita. "numero" e "data" não quebram linha. */
 tipo?:'texto'|'numero'|'data';
 /** Valor cru para ordenar (número, ou data em aaaa-mm-dd). Sem isto a coluna não ordena. */
 ordem?:(linha:T)=>string|number|null;
};
type Props<T>={
 /** Nome da tabela para leitor de tela. */
 rotulo:string;
 colunas:readonly ColunaTabela<T>[];linhas:readonly T[];chave:(linha:T)=>string;
 ordemInicial?:Ordem<string>;
 vazio?:string;carregando?:boolean;erro?:string;tentar?:()=>void;
 /** Em quadro estreito: cartões (padrão) ou rolagem dentro do quadro. */
 estreito?:'cartoes'|'rolagem';
};

export function DataTable<T>({rotulo,colunas,linhas,chave,ordemInicial,vazio='Nenhum registro neste recorte.',carregando=false,erro,tentar,estreito='cartoes'}:Props<T>){
 const [ordem,setOrdem]=useState<Ordem<string>|null>(ordemInicial??null);
 const ordenaveis=colunas.filter(c=>c.ordem);
 const lista=useMemo(()=>{
  const valor=colunas.find(c=>c.id===ordem?.coluna)?.ordem;
  return ordem&&valor?ordenar([...linhas],{[ordem.coluna]:valor},ordem):linhas;
 },[linhas,colunas,ordem]);
 if(erro)return <div className="mv-tabela-quadro"><p className="mv-tabela-estado" role="alert">{erro}{tentar&&<button type="button" className="mv-botao mv-botao-leve" onClick={tentar}>Tentar de novo</button>}</p></div>;
 if(!linhas.length)return <div className="mv-tabela-quadro"><p className="mv-tabela-estado" role="status">{carregando?'Carregando…':vazio}</p></div>;
 return <div className="mv-tabela-quadro" aria-busy={carregando||undefined}>
  {/* Nos cartões não há cabeçalho para tocar; a ordenação fica neste campo. */}
  {estreito==='cartoes'&&ordenaveis.length>0&&<label className="mv-tabela-ordem">Ordenar por<select className="mv-campo" value={ordem?ordem.coluna+(ordem.desc?':desc':':asc'):''} onChange={e=>{const [coluna,sentido]=e.target.value.split(':');setOrdem(coluna?{coluna,desc:sentido==='desc'}:null)}}>
   <option value="">Ordem original</option>
   {ordenaveis.flatMap(c=>[<option key={c.id+'a'} value={c.id+':asc'}>{c.titulo} (crescente)</option>,<option key={c.id+'d'} value={c.id+':desc'}>{c.titulo} (decrescente)</option>])}
  </select></label>}
  {/* Os papéis são explícitos porque o display dos cartões apaga a semântica nativa da tabela. */}
  <div className="mv-tabela-rolagem" {...(estreito==='rolagem'?{tabIndex:0,role:'region','aria-label':rotulo+', role para o lado'}:{})}><table className="mv-tabela" role="table" aria-label={rotulo} data-estreito={estreito}>
   <thead role="rowgroup"><tr role="row">{colunas.map(c=>{const ativa=ordem?.coluna===c.id?ordem:null;return <th key={c.id} role="columnheader" scope="col" data-tipo={c.tipo} aria-sort={ativa?(ativa.desc?'descending':'ascending'):undefined}>
    {c.ordem?<button type="button" className="mv-ordenar" onClick={()=>setOrdem({coluna:c.id,desc:ativa?!ativa.desc:false})}>{c.titulo}<span aria-hidden="true">{ativa?(ativa.desc?'▼':'▲'):'↕'}</span></button>:c.titulo}
   </th>})}</tr></thead>
   <tbody role="rowgroup">{lista.map(l=><tr key={chave(l)} role="row">{colunas.map(c=><td key={c.id} role="cell" data-tipo={c.tipo} data-titulo={c.titulo}>{c.celula(l)}</td>)}</tr>)}</tbody>
  </table></div>
 </div>;
}
