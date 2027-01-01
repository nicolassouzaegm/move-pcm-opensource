import type {ReactNode} from 'react';
import {IconeFechar} from './Icones.tsx';
import './ui.css';

export type Nivel='positivo'|'atencao'|'cuidado'|'neutro';
const TEXTO:Record<Nivel,string>={positivo:'Bom',atencao:'Atenção',cuidado:'Cuidado',neutro:'Sem dados'};

/** O estado sempre tem texto; a cor só reforça. */
export function StatusBadge({nivel,children}:{nivel:Nivel;children?:ReactNode}){
 return <span className="mv-selo" data-nivel={nivel}>{(nivel==='atencao'||nivel==='cuidado')&&<b aria-hidden="true">!</b>}{children??TEXTO[nivel]}</span>;
}

/** Diz qual recorte gerou os números ao lado. Ex.: <ScopeBadge rotulo="Período">dez/2026</ScopeBadge> */
export function ScopeBadge({rotulo='Recorte',children,limpar}:{rotulo?:string;children:ReactNode;limpar?:()=>void}){
 return <span className="mv-escopo"><span><b>{rotulo}:</b> {children}</span>{limpar&&<button type="button" className="mv-escopo-limpar" aria-label={'Limpar filtro '+rotulo} onClick={limpar}><IconeFechar/></button>}</span>;
}
