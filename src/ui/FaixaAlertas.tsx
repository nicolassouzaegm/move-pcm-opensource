import {useState} from 'react';
import {StatusBadge} from './Selos.tsx';

export type Alerta={nivel:'cuidado'|'atencao';texto:string};
const NOME={cuidado:'Cuidado',atencao:'Atenção'} as const;

/** Faixa recolhível. Fechada, ainda diz quantos alertas há de cada nível. Sem alertas, não aparece. */
export function FaixaAlertas({alertas}:{alertas:readonly Alerta[]}){
 const [aberta,setAberta]=useState(true);
 if(!alertas.length)return null;
 const niveis=(['cuidado','atencao'] as const).map(n=>({nivel:n,itens:alertas.filter(a=>a.nivel===n)})).filter(g=>g.itens.length);
 return <details className="mv-alertas" data-nivel={niveis[0].nivel} open={aberta} onToggle={e=>setAberta(e.currentTarget.open)}>
  <summary><b>Alertas</b>{niveis.map(g=><StatusBadge key={g.nivel} nivel={g.nivel}>{NOME[g.nivel]}: {g.itens.length}</StatusBadge>)}</summary>
  <ul>{niveis.flatMap(g=>g.itens).map(a=><li key={a.texto}><StatusBadge nivel={a.nivel}/><span>{a.texto}</span></li>)}</ul>
 </details>;
}
