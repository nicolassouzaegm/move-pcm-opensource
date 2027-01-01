import type {ReactNode} from 'react';
import './ui.css';

export type Prioridade={nome:string;/** `null`: consulta falhou. `undefined`: ainda carregando. Zero é um valor. */total:number|null|undefined;nivel:'cuidado'|'atencao';/** Recorte do número (ScopeBadge), quando difere do da tela. */escopo?:ReactNode;abrir:()=>void};

/** Números que pedem ação, clicáveis. A cor só aparece quando há o que resolver. */
export function FaixaPrioridades({itens}:{itens:readonly Prioridade[]}){
 return <div className="mv-prioridades" role="group" aria-label="Prioridades">{itens.map(i=>{
  const texto=i.total===null?'Sem dados':i.total===undefined?'…':String(i.total);
  return <button key={i.nome} type="button" data-nivel={i.total?i.nivel:undefined} onClick={i.abrir}>
   <strong>{!!i.total&&<span aria-hidden="true">! </span>}{texto}</strong><span>{i.nome}</span>{i.escopo}
  </button>})}</div>;
}
