import {Planilha} from './Planilha'
import {Assinatura} from './Assinatura'
import {Previa} from './Previa'
import {useEffect,useMemo,useState} from 'react'
import {StatCard,StatGrid} from '../ui'
import {campos,civil,data,download,duracao,hora,momento,nome,somar,titulos,type Acoes} from './comum'
import {calcular,jornada} from './motor'
import {somarDias} from '../domain/calendario.mjs'
import {documento} from './documentos'
import type {Dados,Dia} from './modelo'

type Params=Acoes&{filtrado?:boolean,tela:string,inicio:string,fim:string,perfil:string,abrir:(tela:string)=>void}
type Linha={id:string,pessoa:string,dia:Dia}
const teste=import.meta.env.VITE_PONTO_TESTE==='1'
const ambiente='Move Ponto'
const fonte={P:'Pré-assinalado',O:'Original',I:'Tratamento'}
const status=['Em jornada','Em intervalo','Sem marcação','Férias','Afastado']
const indicadores=[...status,'Faltas','Atrasos','Horas extras','Banco de horas','Solicitações pendentes','Inconsistências']
const dias=(d:Dados,id:string,inicio:string,fim:string)=>{
 const fechados=new Map(d.fechamentos.filter(f=>f.perfil===id&&!f.reaberto&&f.inicio<=fim&&f.fim>=inicio).flatMap(f=>f.dias.map(d=>[d.data,d] as const)))
 return calcular(d,id,inicio,fim).map(dia=>fechados.get(dia.data)??dia)
}
// A situação em tempo real pode pertencer à escala que começou na véspera.
// Para totais e exportações cada dia continua na data original da jornada.
export function diaEmCurso(ds:Dia[],referencia:string){
 const i=ds.findIndex(d=>d.data===referencia)
 const atual=ds[i],anterior=ds[i-1]
 return anterior&&['Em jornada','Em intervalo'].includes(anterior.estado)&&!atual.marcas.some(m=>m.tipo!=='D')?anterior:atual
}
function exportar(linhas:Linha[],inicio:string,fim:string){
 const csv=([['Ambiente','Funcionário','Dia','Estado',...titulos,'Percentuais de extras','Afastamento','Alertas'],
 ...linhas.map(({pessoa,dia:d})=>[ambiente,pessoa,d.data,d.estado,...campos.map(c=>duracao(d[c])),faixas([d]),d.ausencia||'',d.avisos.join(' · ')])])
 .map(row=>row.map(v=>'"'+v.replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"').join(';')).join('\r\n')
 download(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}),'Move-Ponto-'+inicio+'-'+fim+'.csv')
}
function faixas(ds:Dia[]){
 const totais=new Map<number,number>()
 for(const d of ds)for(const f of d.faixas??[])totais.set(f.percentual,(totais.get(f.percentual)??0)+f.segundos)
 return [...totais].map(([p,s])=>duracao(s)+' a '+p+'%').join(' · ')
}
export function Apuracao(props:Params){
 const {db,dados:d,tela,inicio,fim,perfil,salvar,executar,abrir}=props
 const [pdf,ver]=useState<Blob>()
 const controle=tela==='Controle de ponto'
 const [filtro,F]=useState(''),[busca,Q]=useState('')
 const hoje=civil(d.agora),referencia=hoje>=inicio&&hoje<=fim?hoje:fim
 const visao=tela==='Visão geral',fechar=tela==='Fechamento mensal',pessoal=tela==='Espelho mensal',rel=tela==='Relatórios'
 const equipe=useMemo(()=>d.pessoas.filter(p=>(perfil?p.id===perfil:p.ativo)).map(p=>{
  const j=jornada(d,p.id,referencia)
  const banco=j.banco&&j.vencimento&&referencia<=j.vencimento&&referencia<=hoje
  const desde=[inicio,somarDias(referencia,-1),banco?j.inicio:inicio].sort()[0]
  const todos=dias(d,p.id,desde,fim)
  const movimentos=banco?todos.filter(x=>x.bancoAtivo&&x.data>=j.inicio&&x.data<=referencia&&jornada(d,p.id,x.data).id===j.id):[]
  return {...p,dias:todos.filter(x=>x.data>=inicio),situacao:diaEmCurso(todos,referencia),movimentos,desde:j.inicio}
 }),[d,perfil,inicio,fim,referencia,hoje])
 const saldos=equipe.filter(p=>p.movimentos.length)
 const saldo=saldos.reduce((s,p)=>s+somar(p.movimentos,'banco'),0)
 const linhas=equipe.flatMap(p=>p.dias.map(dia=>({id:p.id,pessoa:p.nome,dia})))
 const pendentes=d.pedidos.filter(p=>p.status==='pendente'&&p.data>=inicio&&p.data<=fim&&(!perfil||p.perfil===perfil))
 function filtrar(k:string){
  if(status.includes(k))return equipe.filter(p=>p.situacao.estado===k).map(p=>({id:p.id,pessoa:p.nome,dia:p.situacao}))
  if(k==='Banco de horas'&&visao)return saldos.flatMap(p=>p.movimentos.map(dia=>({id:p.id,pessoa:p.nome,dia})))
  return linhas.filter(({dia,id})=>
   k==='Faltas'?dia.falta>0:k==='Atrasos'?dia.atraso>0:k==='Horas extras'?dia.extra>0:k==='Banco de horas'?dia.bancoAtivo:
   k==='Inconsistências'?dia.avisos.length:k==='Solicitações pendentes'?pendentes.some(p=>p.perfil===id&&p.data===dia.data):true)
 }
 const limite=tela==='Horas extras'||tela==='Banco de horas'?tela:filtro
 const exibidas=filtrar(limite).filter(l=>!busca||l.pessoa.toLowerCase().includes(busca.toLowerCase()))
 const ativos=linhas.some(l=>l.dia.bancoAtivo)
 const todos=linhas.map(l=>l.dia)
 // Um CPF preenchido depois da batida não pode completar um registro anterior.
 const semCpf=useMemo(()=>new Set(teste?[]:d.marcas.filter(m=>!/^\d{11}$/.test(m.cpf)).map(m=>m.nsr)),[d])
 const incompleto=(ds:Dia[])=>ds.some(x=>x.marcas.some(m=>m.fonte==='O'&&m.nsr!=null&&semCpf.has(m.nsr)))
 const afdIncompleto=d.marcas.some(m=>semCpf.has(m.nsr)&&civil(m.instante)>=inicio&&civil(m.instante)<=fim)
 const emitir=(tipo:'afd'|'aej'|'espelho'|'comprovante',id=perfil,nsr?:number,de=inicio,ate=fim)=>executar(()=>documento(db,tipo,d,id,de,ate,nsr))
 const vigentes=d.fechamentos.filter(f=>!f.reaberto&&(!perfil||f.perfil===perfil)&&f.inicio<=fim&&f.fim>=inicio)
 const versoes=vigentes.map(f=>f.id+(f.ciencia??'')).join(',')
 useEffect(()=>ver(undefined),[versoes])
 const abertos=equipe.filter(p=>!vigentes.some(f=>f.perfil===p.id))
 const confirmar=(ids:string[])=>{if(window.confirm('Fechar e enviar para assinatura de '+ids.length+' participante(s)? Confira os alertas e as horas antes de publicar.'))void salvar('fechar',{perfis:ids,inicio,fim}).catch(()=>{})}
 return <>
 {visao&&<>
 <div className="pt-between"><h2>Equipe em {data(referencia)}</h2><small>Totais e pendências no período selecionado</small></div>
 <StatGrid>{indicadores.map(k=>{
  const r=filtrar(k),tempo=k==='Horas extras'||k==='Banco de horas'
  const v=k==='Solicitações pendentes'?pendentes.length:k==='Banco de horas'?saldos.length?duracao(saldo):'Inativo':tempo?duracao(somar(todos,'extra')):r.length
  return <StatCard key={k} variante="compact" titulo={k} valor={v} nota={status.includes(k)?'Pessoas':k==='Banco de horas'?'Saldo dos acordos vigentes':tempo?'Horas no período':k==='Solicitações pendentes'?'Aguardando decisão':'Dias por pessoa'} expandido={k===filtro} abrir={()=>{F(filtro===k?'':k);Q('');document.getElementById('pt-detalhe')?.scrollIntoView({behavior:'smooth'})}}/>
 })}</StatGrid></>}
 {!equipe.length&&<section className="pt-card"><h2>Habilite o Meu Ponto</h2><p>Selecione um funcionário e habilite a participação em Meu Ponto.</p>{d.gestor&&<button onClick={()=>abrir('Configurações')}>Configurar participantes</button>}</section>}
 {!teste&&(pessoal||rel||fechar||semCpf.size>0)&&<p className="pt-sub">AFD e AEJ exigem CPF nas marcações. Os comprovantes sinalizam a falta de CPF. O registro do ponto continua disponível sem CPF.</p>}
 {tela==='Banco de horas'&&!ativos&&<p className="pt-warn">Banco desabilitado. É necessário configurar um acordo vigente em Jornadas de trabalho.</p>}
 {(fechar||rel||pessoal||limite==='Banco de horas'||limite==='Horas extras')&&equipe.length>0&&<section className="pt-card">
 <h2>{pessoal?'Meu espelho':'Resumo do período'}</h2>
 {saldos.length>0&&<><h3>Saldo do banco em {data(referencia)} · {duracao(saldo)}</h3>
 <ul className="pt-list">{saldos.map(p=><li key={p.id}><span>{p.nome} · Desde {data(p.desde)}</span><b>{duracao(somar(p.movimentos,'banco'))}</b></li>)}</ul></>}
 <div className="pt-totais">{campos.map((k,n)=>k!=='banco'||ativos?<div key={k}><small>{k==='banco'?'Movimento no período':titulos[n]}</small><strong>{duracao(somar(todos,k))}</strong></div>:null)}</div>
 <p>{faixas(todos)}</p><p className="pt-sub">{pendentes.length} pedidos pendentes · {todos.filter(x=>x.ausencia).length} dias de ausência · {todos.filter(x=>x.avisos.length).length} dias com alertas</p>
 <div className="pt-actions">
 {pessoal?<><button onClick={()=>pdf?ver(undefined):void executar(()=>documento(db,'espelho',d,perfil,inicio,fim,undefined,ver))}>{pdf?'Ocultar PDF':'Visualizar PDF'}</button><button onClick={()=>void emitir('espelho')}>Baixar PDF</button></>:<>
 <button onClick={()=>exportar(linhas,inicio,fim)}>Exportar CSV</button>
 <button className="secondary-action" onClick={()=>window.print()}>Imprimir consolidado</button>
 {fechar&&abertos.length>0&&<button disabled={pendentes.length>0} onClick={()=>confirmar(abertos.map(p=>p.id))}>Fechar e enviar para assinatura ({abertos.length})</button>}
 </>}
 </div>
 {pdf&&<Previa blob={pdf}/>}
 {(fechar||rel)&&<>
 <div className="pt-table"><table><thead><tr><th>Funcionário</th><th>Normais</th><th>Trabalhadas</th><th>Extras por adicional</th><th>Banco</th><th>Espelho</th></tr></thead>
 <tbody>{equipe.map(p=><tr key={p.id}><td>{p.nome}</td><td>{duracao(somar(p.dias,'normal'))}</td><td>{duracao(somar(p.dias,'trabalhado'))}</td><td>{faixas(p.dias)||'—'}</td><td>{duracao(somar(p.dias,'banco'))}</td><td><button className="secondary-action" onClick={()=>void emitir('espelho',p.id)}>PDF</button></td></tr>)}</tbody></table></div>
 <p className="pt-warn">O AFD contém todo o estabelecimento no período.</p>
 <div className="pt-actions"><button className="secondary-action" disabled={afdIncompleto} onClick={()=>void emitir('afd','')}>AFD 004</button><button className="secondary-action" disabled={incompleto(todos)} onClick={()=>void emitir('aej')}>AEJ 002</button></div></>}
 </section>}
 {(fechar||pessoal)&&<section className="pt-card"><h2>Espelhos e assinaturas</h2>
 {!vigentes.length&&<p className="pt-sub">Nenhum fechamento vigente neste período.</p>}
 {d.fechamentos.filter(f=>(!perfil||perfil===f.perfil)&&f.inicio<=fim&&f.fim>=inicio).map(f=><article key={f.id} className="pt-row">
 <b>{nome(d,f.perfil)} · {data(f.inicio)} a {data(f.fim)}</b>
 <p>Publicado {momento(f.criado)} · {f.ciencia?(f.assinado?'Assinado em ':'Ciência em ')+momento(f.ciencia):f.reaberto?'Cancelado':'Aguardando assinatura'}</p>
 {!teste&&(!f.ciencia||f.assinado)&&<Assinatura f={f} {...props}/>}
 {f.reaberto?<p>Reaberto em {momento(f.reaberto)} · {f.motivo}</p>:<div className="pt-actions">
 {pessoal&&<button onClick={()=>void executar(()=>documento(db,'espelho',d,f.perfil,f.inicio,f.fim,undefined,b=>{ver(b);document.querySelector('.pt-filters')?.scrollIntoView()}))}>Visualizar espelho publicado</button>}
 <button className="secondary-action" onClick={()=>void emitir('espelho',f.perfil,undefined,f.inicio,f.fim)}>Espelho publicado</button>
 {teste&&f.perfil===d.eu&&!f.ciencia&&<button onClick={()=>void salvar('ciencia',{referencia:f.id}).catch(()=>{})}>Registrar ciência</button>}
 {fechar&&<button className="secondary-action" onClick={()=>{const motivo=window.prompt('Justificativa para reabrir');if(motivo?.trim())void salvar('reabrir',{referencia:f.id,motivo}).catch(()=>{})}}>Reabrir</button>}
 </div>}</article>)}</section>}
 {(controle||visao)&&<input type="search" placeholder="Buscar funcionário" aria-label="Buscar funcionário" value={busca} onChange={e=>Q(e.target.value)}/>}
 {!!equipe.length&&(!(controle||visao)||perfil||limite||busca.trim()||props.filtrado)&&<section className="pt-card" id="pt-detalhe">
 <div className="pt-between"><h2>{limite||'Jornadas do período'}</h2>
 {filtro&&<button className="secondary-action" onClick={()=>F('')}>Limpar indicador</button>}
 {d.gestor&&!pessoal&&!controle&&!visao&&<input type="search" placeholder="Buscar funcionário" aria-label="Buscar funcionário" value={busca} onChange={e=>Q(e.target.value)}/>}</div>
 {filtro==='Solicitações pendentes'&&<button onClick={()=>abrir('Solicitações de correção')}>Analisar solicitações</button>}
 <p className="pt-sub">O · Original　 P · Pré-assinalado　 I · Incluído　 D · Desconsiderado</p>
 {(controle||pessoal)&&exibidas.length>0&&<Planilha linhas={exibidas} dados={d} salvar={salvar} editar={controle&&d.gestor&&!teste}/>}
 {(controle||pessoal)&&<details><summary>Detalhes, alertas e recibos</summary>{detalhes()}</details>}
 {!controle&&!pessoal&&detalhes()}
 </section>}
 </>
 function detalhes(){return !exibidas.length?<p>Nenhum registro para este filtro.</p>:<div className="pt-table"><table>
 <thead><tr><th>Dia</th><th>Funcionário</th><th>Situação</th><th>Marcações e recibos</th>{titulos.map((t,i)=>i!==10||ativos?<th key={t}>{t}</th>:null)}<th>Descanso</th></tr></thead>
 <tbody>{exibidas.map(({dia:x,pessoa,id})=><tr key={id+x.data}>
 <td>{data(x.data)}</td><td>{pessoa}</td><td>{x.estado}{x.avisos.map(a=><small key={a} className="pt-alerta">{a}</small>)}</td>
 <td>{x.marcas.map((m,i)=>{
 const label=hora(m.instante)+' '+m.fonte+(m.tipo==='D'?' · D':'')
 return m.nsr&&m.fonte==='O'?<button key={i} className="pt-receipt" title={'Baixar comprovante NSR '+m.nsr} onClick={()=>void emitir('comprovante',id,m.nsr)}>{label}</button>:<span key={i} className="pt-mark" title={fonte[m.fonte]}>{label}</span>})}</td>
 {campos.map(k=>k!=='banco'||ativos?<td key={k}>{duracao(x[k])}</td>:null)}<td>{x.descanso==null?'—':duracao(x.descanso)}</td></tr>)}</tbody>
 </table></div>}
}
