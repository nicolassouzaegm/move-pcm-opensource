import {useState,type FormEvent} from 'react';
import type {Contexto} from './Vendas';
import {dataHora} from './regras';
import {SERVICOS} from '../../supabase/functions/vendas-radar/filtro';

const RAIOS=[50,100,150,200,300,400,600];

export function EstadoRadar({ctx}:{ctx:Contexto}){
 const {api,dados,ocupado,fazer}=ctx,atual=dados.buscas[0],ultima=dados.buscas.find(b=>b.concluida_em),andando=!!atual&&!atual.concluida_em;
 return <section className="bloco"><h3>Radar de licitações</h3>
  <p>O radar lê o portal nacional de compras e o portal do Sesi e do Senai de Minas, de segunda a sexta, às 6h, e separa só os serviços da Move, em todos os estados que a distância escolhida alcança.</p>
  <p className="fraco">{andando?`Procurando agora. Já leu ${atual.lidas.toLocaleString('pt-BR')} compras. Costuma levar de meia hora a uma hora.`:ultima?`Última busca: ${dataHora(ultima.concluida_em!)}. Leu ${ultima.lidas.toLocaleString('pt-BR')} compras e achou ${ultima.novas} nova${ultima.novas===1?'':'s'}.`:'O radar ainda não fez nenhuma busca.'}</p>
  {!andando&&!!ultima?.falhas&&<p className="urgente">O portal falhou em {ultima.falhas} parte{ultima.falhas===1?'':'s'} da busca, então pode faltar alguma licitação. A próxima busca tenta de novo.</p>}
  <button type="button" className="leve" disabled={ocupado||andando} onClick={()=>void fazer(api.buscar,'Busca iniciada. Pode sair desta tela que ela continua.')}>Buscar agora</button>
 </section>;
}

export function Ajustes({ctx}:{ctx:Contexto}){
 const {api,dados:{ajustes},ocupado,fazer}=ctx;
 const [raio,setRaio]=useState(String(ajustes.raio_km??'')),[ocultos,setOcultos]=useState(ajustes.servicos_ocultos);
 const salvar=(e:FormEvent)=>{e.preventDefault();void fazer(()=>api.ajustar({raio_km:raio?Number(raio):null,servicos_ocultos:ocultos}),'Ajustes salvos. As listas já mudaram.')};
 const opcoes=[...new Set([...RAIOS,...(ajustes.raio_km?[ajustes.raio_km]:[])])].sort((a,b)=>a-b);
 return <>
  <form className="bloco ficha" onSubmit={salvar}><h3>O que aparece nas licitações</h3>
   <label>Distância de Governador Valadares, em linha reta<select value={raio} onChange={e=>setRaio(e.target.value)}>{opcoes.map(r=><option key={r} value={r}>Até {r} km</option>)}<option value="">Minas Gerais inteira</option></select></label>
   <fieldset><legend>Serviços</legend>{SERVICOS.map(s=><label className="marcar" key={s}><input type="checkbox" checked={!ocultos.includes(s)} onChange={e=>setOcultos(e.target.checked?ocultos.filter(x=>x!==s):[...ocultos,s])}/>{s}</label>)}</fieldset>
   <div className="linha"><button disabled={ocupado}>Salvar ajustes</button></div>
  </form>
  <EstadoRadar ctx={ctx}/>
 </>;
}
