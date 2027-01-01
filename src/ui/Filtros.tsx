import {useId,useRef,useState,type ReactNode} from 'react';
import {useCamada} from '../voltar';
import {IconeFiltro} from './Icones';

/** Quantos filtros estão valendo: conta os valores preenchidos ou fora do padrão. */
export const filtrosAtivos=(...valores:unknown[])=>valores.filter(Boolean).length;

/**
 * Todos os filtros de uma tela atrás de um botão. Os campos continuam montados com o painel fechado,
 * e cada escolha vale na hora: "Aplicar" e "Fechar" só recolhem o painel.
 */
export function Filtros({ativos,limpar,children,rotulo='Filtros'}:{ativos:number;limpar:()=>void;children:ReactNode;rotulo?:string}){
 const [aberto,A]=useState(false),id=useId(),botao=useRef<HTMLButtonElement>(null);
 const fechar=()=>{A(false);botao.current?.focus()};
 useCamada(aberto,()=>A(false));
 return <div className="mv-filtros">
  <button ref={botao} type="button" className="mv-filtros-botao" aria-expanded={aberto} aria-controls={id} onClick={()=>A(!aberto)}><IconeFiltro/>{rotulo}{ativos>0?' ('+ativos+')':''}</button>
  <div id={id} className="mv-filtros-painel" hidden={!aberto} role="group" aria-label={rotulo==='Filtros'?'Filtros desta tela':rotulo} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();fechar()}}}>
   <div className="mv-filtros-campos">{children}</div>
   <div className="mv-filtros-acoes">
    <button type="button" onClick={fechar}>Aplicar filtros</button>
    <button type="button" className="secondary-action" disabled={!ativos} onClick={limpar}>Limpar filtros</button>
    <button type="button" className="secondary-action" onClick={fechar}>Fechar</button>
   </div>
  </div>
 </div>;
}
