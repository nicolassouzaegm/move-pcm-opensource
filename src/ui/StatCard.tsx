import {useState,type ReactNode} from 'react';
import {StatusBadge,type Nivel} from './Selos.tsx';

type Base={titulo:string;/** Já formatado. `null` mostra "Sem dados"; zero é um valor e deve vir como "0". */valor:string|number|null;nota?:ReactNode;escopo?:ReactNode;/** Torna o cartão inteiro clicável. */abrir?:()=>void;/** Explicação que abre no botão "?". */ajuda?:string;/** O clique abre um trecho nesta mesma tela: diz se está aberto. */expandido?:boolean;/** O clique leva a outra tela, em vez de abrir uma janela. */navega?:boolean};
type Props=Base&({variante:'hero'|'compact';nivel?:Nivel}|{variante:'alert';nivel:'atencao'|'cuidado'});

export function StatCard({titulo,valor,nota,escopo,abrir,ajuda,expandido,navega,variante,nivel}:Props){
 const [explicar,setExplicar]=useState(false);
 const vazio=valor===null;
 const texto=vazio?'Sem dados':valor;
 // Sem valor não há o que alertar: o cartão fica neutro.
 const estado=vazio?undefined:nivel;
 return <section className="mv-stat" data-variante={variante} data-nivel={variante==='alert'?estado:undefined} aria-label={titulo}>
  <div className="mv-stat-topo"><h3 className="mv-stat-titulo">{titulo}</h3>{ajuda&&<button type="button" className="mv-stat-ajuda" aria-expanded={explicar} aria-label={'O que é '+titulo} title="O que é isso?" onClick={()=>setExplicar(!explicar)}><span aria-hidden="true">?</span></button>}</div>
  <div className="mv-stat-linha"><p className="mv-stat-valor" data-vazio={vazio||undefined}>{abrir?<button type="button" className="mv-stat-abrir" aria-label={titulo+': '+texto+(navega?'. Abrir':'. Ver detalhe')} aria-expanded={expandido} aria-haspopup={navega||expandido!==undefined?undefined:'dialog'} onClick={abrir}>{texto}</button>:texto}</p>{estado&&estado!=='neutro'&&<StatusBadge nivel={estado}/>}</div>
  {nota&&<p className="mv-stat-nota">{nota}</p>}
  {escopo&&<div>{escopo}</div>}
  {explicar&&<p className="mv-stat-explicacao">{ajuda}</p>}
 </section>;
}

/** Dois heróis lado a lado: o primeiro, maior, é o principal. No celular ficam empilhados. */
export function StatDestaque({children}:{children:ReactNode}){return <div className="mv-stat-destaque">{children}</div>}

/** Grade padrão: o hero ocupa a linha toda; os demais dividem a largura (2 por linha no celular). */
export function StatGrid({children}:{children:ReactNode}){return <div className="mv-stat-grade">{children}</div>}
