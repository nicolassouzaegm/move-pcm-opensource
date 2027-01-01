import {useState} from 'react';
import {numero} from './domain/viagem.mjs';
import {limiteDoAviso,percentual,reajustar} from './domain/reajuste.mjs';
import {diaCivil} from './domain/calendario.mjs';

const reais=(v:number)=>(v/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const br=(d:string)=>d.split('-').reverse().join('/');

/** Conta feita na hora: não altera contrato, não cobra e não envia. */
export function Reajuste(){
 const [valor,setValor]=useState(''),[indice,setIndice]=useState(''),[nomeIndice,setNomeIndice]=useState(''),[vigencia,setVigencia]=useState(''),[dias,setDias]=useState(''),[aviso,setAviso]=useState('');
 const atual=numero(valor),pct=percentual(indice),antecedencia=/^\d{1,3}$/.test(dias.trim())?Number(dias):null;
 const erro=(atual!=null&&Number.isNaN(atual))||(indice.trim()!==''&&pct==null)||(dias.trim()!==''&&antecedencia==null);
 const centavos=atual!=null&&!Number.isNaN(atual)?Math.round(atual*100):null;
 const r=centavos&&pct!=null?reajustar(centavos,pct):null;
 const limite=vigencia&&antecedencia!=null?limiteDoAviso(vigencia,antecedencia):'';
 const texto=r&&vigencia?`Informamos que, a partir de ${br(vigencia)}, o valor mensal do contrato de manutenção passa de ${reais(centavos!)} para ${reais(r.novo)}, reajuste de ${String(pct).replace('.',',')}%${nomeIndice.trim()?' ('+nomeIndice.trim()+')':''}, conforme previsto em contrato.`:'';
 const campo=(rotulo:string,v:string,mudar:(v:string)=>void,extra:{type?:string;inputMode?:'decimal'|'numeric'|'text'}={})=><label>{rotulo}<input {...extra} value={v} onChange={e=>{mudar(e.target.value);setAviso('')}}/></label>;
 return <details className="panel custo-viagem reajuste">
  <summary>Simular o reajuste de um contrato</summary>
  <p className="muted">O índice e o prazo de aviso são os do contrato assinado. Nada é gravado, cobrado ou enviado.</p>
  <div className="cv-campos">
   {campo('Valor mensal atual (R$)',valor,setValor,{inputMode:'decimal'})}
   {campo('Índice acumulado (%)',indice,setIndice,{inputMode:'text'})}
   {campo('Nome do índice (opcional)',nomeIndice,setNomeIndice)}
   {campo('Novo valor vale a partir de',vigencia,setVigencia,{type:'date'})}
   {campo('Antecedência do aviso (dias)',dias,setDias,{inputMode:'numeric'})}
  </div>
  {erro&&<p role="alert">Há um campo que não é número. Use, por exemplo, 1.250,00 e 4,62.</p>}
  {!erro&&r&&<div role="status">
   <p>Novo valor: <b>{reais(r.novo)}</b> ({r.diferenca<0?'redução':'aumento'} de {reais(Math.abs(r.diferenca))} por mês).</p>
   {r.diferenca<0&&<p>Índice negativo: confira no contrato se o valor pode diminuir.</p>}
   {limite&&<p>Avisar o cliente até <b>{br(limite)}</b>.{limite<diaCivil(Date.now())&&' Esse prazo já passou: confira no contrato a partir de quando o reajuste pode valer.'}</p>}
   {texto&&<><label>Texto do aviso, para conferir e copiar<textarea readOnly rows={4} value={texto}/></label>
    <button type="button" className="secondary-action" onClick={()=>void navigator.clipboard.writeText(texto).then(()=>setAviso('Texto copiado.'),()=>setAviso('Selecione o texto e copie.'))}>Copiar texto</button> {aviso}</>}
  </div>}
 </details>;
}
