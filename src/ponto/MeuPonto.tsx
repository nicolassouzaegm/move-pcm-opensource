import {piloto,ponto} from './ambiente'
import React,{useEffect,useMemo,useRef,useState} from 'react'
import {civil,data,hora,type Acoes} from './comum'
import {calcular,jornada,pausaAutomatica} from './motor'
import type {Marca} from './modelo'
import {documento} from './documentos'
import {diaEmCurso} from './Apuracao'
import {somarDias} from '../domain/calendario.mjs'
export function MeuPonto({dados,db,salvar,executar,recarregar}:Acoes&{recarregar:()=>Promise<void>}){
 const [agora,T]=useState(Date.parse(dados.agora)),[online,O]=useState(navigator.onLine),[ocupado,B]=useState(false)
 const [aviso,V]=useState(''),trava=useRef(false)
 const key=ponto.bucket+'.pendente.'+dados.eu
 useEffect(()=>{
  let vivo=true,base=Date.parse(dados.agora),ref=performance.now()
  const sync=async()=>{
   O(navigator.onLine)
   if(!navigator.onLine)return
   const t=performance.now(),r=await db.rpc(ponto.hora)
   if(vivo&&!r.error&&r.data){ref=(performance.now()+t)/2;base=Date.parse(r.data)}
  }
  const tick=setInterval(()=>T(base+performance.now()-ref),500),timer=setInterval(sync,60000)
  void sync()
  window.addEventListener('online',sync);window.addEventListener('offline',sync);document.addEventListener('visibilitychange',sync)
  return ()=>{vivo=false;clearInterval(tick);clearInterval(timer);window.removeEventListener('online',sync);window.removeEventListener('offline',sync);document.removeEventListener('visibilitychange',sync)}
 },[dados.agora,db])
 const instante=new Date(agora).toISOString(),hoje=civil(instante)
 const minuto=Math.floor(agora/60000)
 const semana=useMemo(()=>calcular(dados,dados.eu,somarDias(hoje,-7),hoje,new Date(minuto*60000).toISOString()),[dados,hoje,minuto])
 const dia=diaEmCurso(semana,hoje),j=jornada(dados,dados.eu,dia.data)
 const pausas=j.semana[new Date(dia.data).getUTCDay()]?.intervalos??[]
 const auto=pausaAutomatica(dados,dados.eu,dia.data,j)
 const n=dia.marcas.filter(m=>m.tipo!=='D'&&m.fonte!=='P').length
 const proxima=auto||n>2*pausas.length?(n%2?'Saída':'Entrada'):!n?'Entrada':n%2?'Saída para intervalo':'Retorno do intervalo'
 const lembretes=semana.filter(d=>d.data<hoje&&d.data!==dia.data&&!d.ausencia&&
   d.avisos.some(a=>/ausente/i.test(a))&&
   !dados.pedidos.some(p=>p.perfil===dados.eu&&p.data===d.data&&p.status==='pendente')&&
   !dados.fechamentos.some(f=>f.perfil===dados.eu&&!f.reaberto&&f.inicio<=d.data&&f.fim>=d.data))
 const lista=dados.marcas.filter(m=>m.perfil===dados.eu&&Date.parse(m.instante)>=agora-48*3600000)
   .sort((a,b)=>Date.parse(b.instante)-Date.parse(a.instante))
 const habilitado=dados.pessoas.some(p=>p.id===dados.eu&&p.ativo)
 async function marcar(){
  if(trava.current||!navigator.onLine)return
  trava.current=true;B(true)
  try{
   const chave=localStorage.getItem(key)??crypto.randomUUID()
   localStorage.setItem(key,chave)
   const {data:r,error}=await db.rpc(ponto.registrar,{chave})
   if(error||!r?.nsr)throw new Error(error?.message)
   localStorage.removeItem(key)
   V('Marcação confirmada às '+hora((r as Marca).instante)+' · NSR '+r.nsr)
   await recarregar()
  }catch{V('Confira o histórico. Se a confirmação não chegou, use o botão novamente com conexão. A mesma tentativa será conferida antes de gravar.')}
  finally{trava.current=false;B(false)}
 }
 return <>
 <div className="pt-face">
 <section className="pt-card pt-watch">
 <div className="pt-eyebrow">{data(hoje)} · Brasília</div>
 <time dateTime={instante}>{hora(instante)}</time>
 <p>{online?'Relógio do servidor':'Sem conexão · Hora aproximada'}</p>
 {habilitado?<button disabled={ocupado||!online} onClick={()=>void marcar()}>{ocupado?'Confirmando…':proxima}</button>:<p className="pt-warn">Habilite o vínculo em Configurações.</p>}
 {!online&&<p role="alert">A marcação exige internet. Solicite uma correção se necessário.</p>}
 {aviso&&<p role="status">{aviso}</p>}
 </section>
 <section className="pt-card"><h2>Marcações e recibos · 48 horas</h2>
 <p>{dia.estado} · {j.nome}{dia.data!==hoje&&' · Início em '+data(dia.data)}</p>
 {!piloto&&habilitado&&pausas.length>0&&<label className="pt-check"><input type="checkbox" checked={auto} disabled={!online||dia.data!==hoje} onChange={e=>void salvar('pausa',{ativo:e.target.checked}).catch(()=>{})}/> Intervalo automático a partir de hoje • {pausas.map(p=>p.join(' – ')).join(', ')}</label>}
 {auto&&pausas.length>0&&<p className="pt-sub">Pausa pré-assinalada. Se o intervalo mudar, informe o horário efetivo.</p>}
 {!lista.some(m=>civil(m.instante)===hoje)&&<p className="pt-sub">Nenhuma marcação registrada hoje.</p>}
 <ul className="pt-list">{lista.map(m=><li key={m.nsr}><span>{civil(m.instante)===hoje?'Hoje':data(civil(m.instante))} · <b>{hora(m.instante)}</b> · NSR {m.nsr}</span><button className="secondary-action" onClick={()=>void executar(()=>documento(db,'comprovante',dados,dados.eu,civil(m.instante),civil(m.instante),m.nsr))}>Comprovante</button></li>)}</ul>
 {dia.avisos.map(a=><p className="pt-warn" key={a}>{a}</p>)}
 </section></div>
 {habilitado&&lembretes.length>0&&<section className="pt-card"><h2>Confira os últimos sete dias</h2>
 <p className="pt-sub">Se faltou uma marcação, abra Correções e justificativas para informar o horário.</p>
 <ul className="pt-list">{lembretes.map(d=><li key={d.data}><b>{data(d.data)}</b><span>{d.avisos.filter(a=>/ausente/i.test(a)).join(' · ')}</span></li>)}</ul>
 </section>}
 <section className="pt-card"><h2>Minhas férias e ausências</h2>
 {dados.ausencias.filter(x=>x.perfil===dados.eu).map(x=><p key={x.id}>{x.tipo} · {data(x.inicio)} a {data(x.fim)}</p>)}
 {!dados.ausencias.some(x=>x.perfil===dados.eu)&&<p className="pt-sub">Sem períodos cadastrados.</p>}</section>
 </>
}
