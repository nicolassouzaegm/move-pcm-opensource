import type {ReactNode} from 'react';
import './ui.css';

/** Um bloco só no lugar de vários cartões vazios. Os nomes quebram linha; nunca são cortados. */
export function EmptyMetricState({titulo='Indicadores em coleta',descricao='Aparecem aqui quando houver registros suficientes.',indicadores,acao}:{
 titulo?:string;descricao?:string;indicadores:readonly {nome:string;/** O que falta para calcular. */falta?:string}[];acao?:ReactNode;
}){
 return <section className="mv-coleta" aria-label={titulo}>
  <h3 className="mv-coleta-titulo">{titulo}</h3><p>{descricao}</p>
  {indicadores.length>0&&<ul>{indicadores.map(i=><li key={i.nome}>{i.nome}{i.falta&&<span>{i.falta}</span>}</li>)}</ul>}
  {acao}
 </section>;
}
