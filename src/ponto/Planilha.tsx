import {useState} from 'react'
import {civil,data,duracao,hora,type Acoes} from './comum'
import type {Dia} from './modelo'
import {jornada} from './motor'

type Linha={dia:Dia,pessoa:string,id:string}
type Marca=Dia['marcas'][number]
const colunas=['Trabalhado','Total HE','Faltas','HE 50% dia','HE 50% noite','HE 100% dia','HE 100% noite']
function valores(d:Dia){
 const extras=[50,100].flatMap(percentual=>{
  const faixas=d.faixas?.filter(f=>f.percentual===percentual)??[]
  const noite=faixas.reduce((n,f)=>n+f.noturnos,0)
  return [faixas.reduce((n,f)=>n+f.segundos,0)-noite,noite]
 })
 return [d.trabalhado,d.extra,d.falta,...extras]
}
export function Planilha({linhas,dados,salvar,editar}:{linhas:Linha[],editar:boolean}&Pick<Acoes,'dados'|'salvar'>){
 const [alvo,set]=useState<{linha:Linha,m?:Marca}>()
 const totais=colunas.map(()=>0)
 for(const l of linhas)valores(l.dia).forEach((v,i)=>totais[i]+=v)
 const pausa=alvo?.m?.pausa
 const par=alvo?.linha.dia.marcas.filter(m=>m.pausa)
 const original=alvo?.m?.nsr
 return <>
 {alvo&&<form className="pt-card" key={alvo.linha.id+alvo.linha.dia.data+alvo.m?.instante} onSubmit={e=>{
  e.preventDefault()
  const f=new FormData(e.currentTarget),motivo=f.get('motivo')
  void salvar('ajustar',{perfil:alvo.linha.id,data:alvo.m&&!pausa?civil(alvo.m.instante):alvo.linha.dia.data,
   acao:pausa?'intervalo':original?f.has('remover')?'desconsiderar':'substituir':'incluir',
   substitui:alvo.m?.inclusao,nsr:original,hora:f.get('hora'),retorno:f.get('retorno')??undefined,motivo,justificativa:motivo}).then(()=>set(undefined)).catch(()=>{})
 }}>
 <h3>{alvo.linha.pessoa} · {data(alvo.linha.dia.data)}</h3>
 <div className="pt-grid">
 <label>{pausa?'Saída para intervalo':'Horário'}<input name="hora" required type="time" defaultValue={alvo.m?hora(pausa?par![0].instante:alvo.m.instante).slice(0,5):''}/></label>
 {pausa&&<label>Retorno<input name="retorno" required type="time" defaultValue={hora(par![1].instante).slice(0,5)}/></label>}
 {original&&<label><input type="checkbox" name="remover"/> Desconsiderar batida</label>}
 <label>Justificativa<input required maxLength={150} name="motivo"/></label></div>
 <div className="pt-actions"><button>Salvar ajuste</button><button type="button" onClick={()=>set(undefined)}>Cancelar</button></div></form>}
 <div className="pt-table"><table>
 <thead><tr>{['Data','Funcionário','Jornada','Entrada','Saída intervalo','Retorno intervalo','Saída',...colunas].map(c=><th key={c}>{c}</th>)}</tr></thead>
 <tbody>{linhas.map(l=>{
  const {dia:d,id}=l,t=jornada(dados,id,d.data).semana[new Date(d.data).getUTCDay()]
  const aberto=editar&&!dados.fechamentos.some(f=>f.perfil===id&&!f.reaberto&&f.inicio<=d.data&&f.fim>=d.data)
  const ms=d.marcas.filter(m=>m.tipo!=='D')
  const fim=ms.length%2===0?ms.at(-1):undefined
  const meio=ms.slice(1,fim?-1:undefined)
  const grupos=[[ms[0]],meio.filter((_,i)=>i%2===0),meio.filter((_,i)=>i%2===1),[fim]]
  function celula(m?:Marca){
   const texto=m?hora(m.instante).slice(0,5)+(m.fonte==='O'?'':' '+m.fonte):'—'
   if(!aberto||m&&(!m.nsr&&!m.inclusao&&!m.pausa||m.pausa&&ms.filter(x=>x.pausa).length!==2))return texto
   return <button className="pt-receipt" title={m?'Editar marcação':'Incluir marcação'} onClick={()=>{set({linha:l,m});document.getElementById('pt-detalhe')?.scrollIntoView()}}>{m?texto:'+'}</button>
  }
  return <tr key={id+d.data}><td>{data(d.data)}</td><td>{l.pessoa}</td><td>{t?[t.entrada,...t.intervalos.flat(),t.saida].join(' · '):'Folga'}</td>
  {grupos.map((g,i)=><td key={i}>{g.length?g.map((m,k)=><div key={k}>{celula(m)}</div>):celula()}</td>)}
  {valores(d).map((v,i)=><td key={i}>{duracao(v)}</td>)}</tr>
 })}</tbody>
 <tfoot><tr><th colSpan={2}>Total</th><th>{duracao(linhas.reduce((s,l)=>s+l.dia.previsto,0))}</th><th colSpan={4}/>{totais.map((v,i)=><th key={i}>{duracao(v)}</th>)}</tr></tfoot>
 </table></div>
 </>
}
