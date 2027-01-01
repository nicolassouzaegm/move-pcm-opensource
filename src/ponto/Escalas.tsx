import {useRef,useState} from 'react'
import type {Dados,Jornada,Turno} from './modelo.ts'
import {alertasJornada,jornada,modeloMove,validarJornada} from './motor.ts'

type Props={dados:Dados,salvar:(tipo:string,payload:object)=>Promise<void>}
const dias=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado']
const ordem=[1,2,3,4,5,6,0]
const br=(data:string)=>data.split('-').reverse().join('/')
const dataLocal=(instante:string)=>new Date(instante).toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'})

function Semana({j,mudar}:{j:Jornada,mudar:(valor:Partial<Jornada>)=>void}){
  const atualizar=(dia:number,t:Turno|null)=>mudar({semana:j.semana.map((atual,i)=>i===dia?t:atual)})
  return <div className="pt-table"><table aria-label="Distribuição semanal">
    <thead><tr><th>Dia útil</th><th>Entrada</th><th>Intervalos</th><th>Saída</th></tr></thead>
    <tbody>{ordem.map(i=>{
      const t=j.semana[i]
      const dia=dias[i]
      const pausa=(n:number,pos:0|1,valor:string)=>{
        if(!t)return
        const intervalos=structuredClone(t.intervalos)
        intervalos[n][pos]=valor
        atualizar(i,{...t,intervalos})
      }
      return <tr key={dia}>
        <th scope="row"><label className="pt-actions">
          <input type="checkbox" checked={!!t} onChange={e=>atualizar(i,e.target.checked?{entrada:'08:00',saida:'17:00',intervalos:[['12:00','13:00']]}:null)}/>{dia}
        </label></th>
        {t?<><td><input aria-label={dia+' • entrada'} type="time" required value={t.entrada} onChange={e=>atualizar(i,{...t,entrada:e.target.value})}/></td>
          <td>{t.intervalos.map(([a,b],n)=><div key={n} className="pt-actions">
            <input aria-label={dia+' • início do intervalo '+(n+1)} type="time" required value={a} onChange={e=>pausa(n,0,e.target.value)}/>
            <span>às</span>
            <input aria-label={dia+' • retorno do intervalo '+(n+1)} type="time" required value={b} onChange={e=>pausa(n,1,e.target.value)}/>
            <button type="button" className="secondary-action" aria-label={dia+' • remover intervalo '+(n+1)}
              onClick={()=>atualizar(i,{...t,intervalos:t.intervalos.filter((_,k)=>n!==k)})}>Remover</button>
          </div>)}
          <button type="button" className="secondary-action" aria-label={dia+' • adicionar intervalo'}
            onClick={()=>atualizar(i,{...t,intervalos:[...t.intervalos,['','']]})}>+ Intervalo</button>
          </td>
          <td><input aria-label={dia+' • saída'} type="time" required value={t.saida} onChange={e=>atualizar(i,{...t,saida:e.target.value})}/></td></>
          :<td colSpan={3} className="pt-sub">Folga</td>}
      </tr>
    })}</tbody>
  </table></div>
}

export function Escalas({dados,salvar}:Props){
  const hoje=dataLocal(dados.agora)
  const [j,setJ]=useState<Jornada>(()=>({...jornada(dados,'',hoje),inicio:hoje,fim:''}))
  const [feriado,setFeriado]=useState({data:'',nome:''})
  const [ocupado,setOcupado]=useState(false)
  const [aviso,setAviso]=useState('')
  const formulario=useRef<HTMLFormElement>(null)
  const erros=validarJornada(j)
  const nome=(id:string)=>id?dados.pessoas.find(p=>p.id===id)?.nome??'Funcionário inativo':'Equipe inteira'
  const versoes=[...dados.jornadas].sort((a,b)=>b.inicio.localeCompare(a.inicio)||Date.parse(b.criado)-Date.parse(a.criado))
  const mudar=(valor:Partial<Jornada>)=>{setAviso('');setJ(atual=>({...atual,...valor}))}
  const carregar=(valor:Jornada,perfil=valor.perfil)=>{
    setAviso('')
    setJ({...valor,inicio:hoje,fim:'',perfil})
    formulario.current?.scrollIntoView({block:'start'})
  }
  const registrar=async(tipo:string,payload:object)=>{
    if(ocupado)return
    setOcupado(true)
    setAviso('')
    try{
      await salvar(tipo,payload)
      if(tipo==='feriado')setFeriado({data:'',nome:''})
      setAviso(tipo==='jornada'?'Nova versão de jornada salva.':'Calendário atualizado.')
    }catch{/* A tela de Departamento Pessoal apresenta o erro da operação. */}
    finally{setOcupado(false)}
  }
  function numero(campo:'horas'|'tolerancia'|'limite'|'extra'|'extraFeriado'|'noturno',texto:string,min:number,max?:number){
    return <label>{texto}<input type="number" step="any" min={min} max={max} required
      value={Number.isFinite(j[campo])?j[campo]:''} onChange={e=>mudar({[campo]:e.target.valueAsNumber})}/></label>
  }
  const vigente=j.inicio?jornada(dados,j.perfil,j.inicio):null
  return <>
    <section className="pt-card">
      <h3>Jornadas de trabalho</h3>
      <p className="pt-sub">A escala individual tem prioridade. Quando uma versão temporária termina, volta a valer a versão anterior aplicável.</p>
      <form ref={formulario} onSubmit={e=>{
        e.preventDefault()
        if(!erros.length)void registrar('jornada',{...j,nome:j.nome.trim(),acordo:j.acordo.trim(),
          modalidade:j.banco?j.modalidade:undefined,vencimento:j.banco?j.vencimento:undefined})
      }}>
        <div className="pt-grid">
          <label>Aplicar a<select value={j.perfil} onChange={e=>{
            const perfil=e.target.value
            carregar(jornada(dados,perfil,hoje),perfil)
          }}>
            <option value="">Equipe inteira</option>
            {dados.pessoas.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}
          </select></label>
          <label>Nome da jornada<input required value={j.nome} onChange={e=>mudar({nome:e.target.value})}/></label>
          <label>Início da vigência<input type="date" required value={j.inicio} onChange={e=>mudar({inicio:e.target.value})}/></label>
          <label>Fim, se temporária<input type="date" min={j.inicio} value={j.fim??''} onChange={e=>mudar({fim:e.target.value})}/></label>
          {numero('horas','Horas semanais',0.01,44)}
        </div>
        <div className="pt-actions">
          <button className="secondary-action" type="button" onClick={()=>carregar(modeloMove(hoje),j.perfil)}>Usar modelo Move de 44 h</button>
          {vigente&&<span className="pt-sub">Na data escolhida, a escala atual é {vigente.nome}.</span>}
        </div>
        <Semana j={j} mudar={mudar}/>
        <p className="pt-sub">Uma saída anterior à entrada termina no dia seguinte. Informe as pausas em ordem cronológica.</p>
        <div className="pt-actions">
          <label><input type="checkbox" checked={j.compensar} onChange={e=>mudar({compensar:e.target.checked})}/> Compensar sábado</label>
          <label><input type="checkbox" checked={j.pre} onChange={e=>mudar({pre:e.target.checked})}/> Pré-assinalar intervalos</label>
        </div>
        <h4>Tolerâncias e adicionais</h4>
        <div className="pt-grid">
          {numero('tolerancia','Minutos por marcação',0,5)}
          {numero('limite','Limite diário em minutos',0,10)}
          {numero('extra','Hora extra (%)',50)}
          {numero('extraFeriado','Feriado sem compensação (%)',100)}
          {numero('noturno','Noturno urbano (%)',20)}
        </div>
        <h4>Compensação e banco de horas</h4>
        <div className="pt-grid">
          <label>Identificação do acordo<input value={j.acordo} required={j.banco} onChange={e=>mudar({acordo:e.target.value})}/></label>
          <label><input type="checkbox" checked={j.banco} onChange={e=>mudar({banco:e.target.checked})}/> Habilitar banco de horas</label>
          {j.banco&&<>
            <label>Modalidade<select required value={j.modalidade??''} onChange={e=>mudar({modalidade:e.target.value as Jornada['modalidade']})}>
              <option value="">Selecione o acordo</option>
              <option value="individual">Individual escrito • até 6 meses</option>
              <option value="coletivo">Coletivo • até 1 ano</option>
            </select></label>
            <label>Vencimento do acordo<input type="date" min={j.inicio} required value={j.vencimento??''} onChange={e=>mudar({vencimento:e.target.value})}/></label>
          </>}
        </div>
        <div aria-live="polite">
          {[...erros,...alertasJornada(j)].map(t=><p className="pt-warn" key={t}>{t}</p>)}
          {aviso.startsWith('Nova')&&<p role="status">{aviso}</p>}
        </div>
        <div className="pt-actions"><button type="submit" disabled={ocupado||!!erros.length}>Salvar nova versão</button>
          <span className="pt-sub">Versões anteriores e marcações originais ficam preservadas.</span>
        </div>
      </form>
    </section>
    <section className="pt-card">
      <h3>Histórico de jornadas</h3>
      {!versoes.length&&<p className="pt-sub">Sem versões personalizadas. A equipe segue o modelo Move de 44 h.</p>}
      <ul className="pt-list">{versoes.map(v=><li key={v.id}>
        <details>
          <summary>{v.nome} · {nome(v.perfil)} · {br(v.inicio)} {v.fim?'a '+br(v.fim):'em diante'}</summary>
          <p>{v.horas} h semanais · {v.pre?'Pausas pré-assinaladas':'Pausas manuais'} · Tolerância de {v.tolerancia} min por marcação e {v.limite} min ao dia</p>
          <p>Extras de {v.extra}% e feriados de {v.extraFeriado}% · Adicional noturno de {v.noturno}% · {v.compensar?'Com':'Sem'} compensação do sábado</p>
          <p>{v.acordo||'Sem acordo identificado'} · {v.banco&&v.vencimento?'Banco '+v.modalidade+' até '+br(v.vencimento):'Banco desabilitado'}</p>
          {ordem.map(i=>{
            const t=v.semana[i]
            return <div key={i}>{dias[i]} · {t?[t.entrada,...t.intervalos.flat(),t.saida].join(' / '):'Folga'}</div>
          })}
          <small>Versão criada em {new Date(v.criado).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</small>
        </details>
        <button className="secondary-action" type="button" onClick={()=>carregar(v)}>Usar como modelo</button>
      </li>)}</ul>
    </section>
    <section className="pt-card">
      <h3>Calendário de feriados</h3>
      <p className="pt-sub">Informe as datas da localidade aplicável à equipe. Uma nova descrição substitui a anterior na mesma data.</p>
      <form onSubmit={e=>{e.preventDefault();if(feriado.nome.trim())void registrar('feriado',{...feriado,nome:feriado.nome.trim()})}}>
        <div className="pt-grid">
          <label>Data do feriado<input type="date" required value={feriado.data} onChange={e=>setFeriado({...feriado,data:e.target.value})}/></label>
          <label>Nome do feriado<input required value={feriado.nome} onChange={e=>setFeriado({...feriado,nome:e.target.value})}/></label>
        </div>
        <div className="pt-actions"><button type="submit" disabled={ocupado||!feriado.nome.trim()||!feriado.data}>Salvar feriado</button>
          {aviso.startsWith('Calendário')&&<span role="status">{aviso}</span>}</div>
      </form>
      <ul className="pt-list">{[...dados.feriados].sort((a,b)=>a.data.localeCompare(b.data)).map(f=><li key={f.data}>
        <span>{br(f.data)} · {f.nome}</span>
        <div className="pt-actions">
          <button className="secondary-action" type="button" onClick={()=>setFeriado(f)}>Editar</button>
          <button className="secondary-action" type="button" disabled={ocupado} onClick={()=>{
            if(confirm('Retirar '+f.nome+' do dia '+br(f.data)+'? A alteração afeta os cálculos do período.'))
              void registrar('feriado',{data:f.data,nome:''})
          }}>Retirar</button>
        </div>
      </li>)}</ul>
    </section>
  </>
}
