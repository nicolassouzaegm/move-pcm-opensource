import {Users} from '../Users'
import {piloto,ponto} from './ambiente'
import type {NavGrupo} from '../ui'
import {useCallback,useEffect,useRef,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {ModuloShell,type Conta} from '../ModuloShell'
import {IconeAdministracao,IconeAgenda,IconeDocumento,IconeMoveAi,IconeCadastros} from '../ui'
import type {Dados} from './modelo'
import {data,civil,download,msg,ultimoDia,type Acoes} from './comum'
import {Configuracoes} from './Configuracoes'
import {MeuPonto} from './MeuPonto'
import {Pedidos} from './Pedidos'
import {Apuracao} from './Apuracao'
import {Escalas} from './Escalas'
import {Ausencias} from './Ausencias'
import {Integracoes} from './Integracoes'
import './ponto.css'

const paginas=['Visão geral','Controle de ponto','Jornadas de trabalho','Horas extras','Banco de horas','Férias','Afastamentos','Solicitações de correção','Fechamento mensal','Relatórios','Configurações','Meu Ponto','Funcionários']
const abas=['Meu Ponto','Espelho mensal','Correções e justificativas']
const entradas=paginas.map((nome,i)=>({id:nome,nome,icone:i===0?<IconeMoveAi/>:i===10?<IconeAdministracao/>:i===1||i===2||i===11?<IconeAgenda/>:i===5||i===6?<IconeCadastros/>:<IconeDocumento/>}))
export default function Ponto({db,conta,painel,voltarPainel}:{db:SupabaseClient,conta?:Conta,painel?:NavGrupo,voltarPainel?:(t:string)=>void}){
 const [tela,abrir]=useState(conta?paginas[0]:abas[0]),[dados,D]=useState<Dados|null>(),[erro,E]=useState(''),[aviso,V]=useState(''),[busy,B]=useState(false)
 const [filtrado,filtrar]=useState(false)
 const [perfil,P]=useState(''),[inicio,I]=useState(''),[fim,F]=useState('')
 const pessoal=abas.includes(tela),direto=tela==='Meu Ponto'
 const alerta=useRef<HTMLDivElement>(null),ultima=useRef(0)
 const recarregar=useCallback(async()=>{
  const n=++ultima.current
  const r=await db.rpc(ponto.dados)
  if(n!==ultima.current)return
  if(r.error){if(['42501','PGRST301'].includes(r.error.code))D(null);throw Error(r.error.message)}
  const d:Dados|null=r.data
  E(e=>e.startsWith('Conecte-se à internet')?'':e)
  D(d)
  if(d){
   const hoje=civil(d.agora)
   I(i=>i||hoje.slice(0,8)+'01');F(f=>f||hoje)
  }
 },[db])
 useEffect(()=>{
  const buscar=()=>{if(!navigator.onLine){E('Conecte-se à internet para acessar o ponto.');return}if(!document.hidden)void recarregar().catch(e=>E(msg(e)))}
  buscar()
  const timer=setInterval(buscar,60000)
  document.addEventListener('visibilitychange',buscar);window.addEventListener('online',buscar)
  return ()=>{ultima.current++;clearInterval(timer);document.removeEventListener('visibilitychange',buscar);window.removeEventListener('online',buscar)}
 },[recarregar])
 const mudar=(t:string)=>{filtrar(false);abrir(t);V('');E('');alerta.current?.scrollIntoView({block:'start'})}
 const mostrar=(e:unknown)=>{E(msg(e));alerta.current?.scrollIntoView({block:'start'})}
 const executar=async(fn:()=>Promise<unknown>,ok='')=>{
  E('');V('');B(true)
  try{await fn();V(ok)}catch(e){mostrar(e)}finally{B(false)}
 }
 const salvar=async(acao:string,payload:object)=>{
  B(true);E('');V('')
  try{
   const r=acao==='fechar'?await db.functions.invoke(ponto.fechar,{body:payload}):await db.rpc(!piloto&&['pausa','ficha','ajustar'].includes(acao)?'ponto_gestao':ponto.salvar,{acao,payload})
   if(r.error){
    const razao=await (r.error as {context?:Response}).context?.json?.().catch(()=>null)
    throw Error(razao?.error||r.error.message)
   }
   await recarregar()
   if(acao!=='leitura')V(acao==='fechar'?'Espelho enviado para assinatura.':'Alteração registrada.')
  }catch(e){mostrar(e);throw e}finally{B(false)}
 }
 const anexar=async(f:File)=>{
  const ext=({'image/png':'png','image/jpeg':'jpg','application/pdf':'pdf'} as Record<string,string>)[f.type]
  try{
   if(!dados||!ext||!f.size||f.size>5242880)throw Error('Use PDF, PNG ou JPEG de até 5 MB.')
   const path=dados.eu+'/'+crypto.randomUUID()+'.'+ext
   const r=await db.storage.from(ponto.bucket).upload(path,f,{upsert:false,cacheControl:'0'})
   if(r.error)throw Error(r.error.message)
   return path
  }catch(e){mostrar(e);throw e}
 }
 const baixar=(arquivo:string)=>executar(async()=>{
  await salvar('leitura',{arquivo})
  const r=await db.storage.from(ponto.bucket).download(arquivo)
  if(r.error)throw Error(r.error.message)
  download(r.data,'Anexo-ponto.'+arquivo.split('.').pop())
 })
 const acoes=dados?{db,dados,salvar,executar,anexar,baixar} satisfies Acoes:null
 const alvo=pessoal?dados?.eu||'':perfil
 const periodo=!['Funcionários','Configurações','Jornadas de trabalho','Férias','Afastamentos','Meu Ponto'].includes(tela)
 const valido=!!inicio&&!!fim&&inicio<=fim&&Date.parse(fim)-Date.parse(inicio)<=365*86400000
 const conteudo=<div className="pt-root">
  <div ref={alerta} className="pt-notice"><span>Move Ponto</span>
   <button className="secondary-action" onClick={()=>void executar(recarregar,'Dados atualizados.')} disabled={busy}>Atualizar</button>
  </div>
  {erro&&<p role="alert" className="pt-warn">{erro}</p>}
  {busy?<p role="status">Processando…</p>:aviso&&<p className="pt-ok" role="status">{aviso}</p>}
  {dados===undefined&&!erro&&<p>Consultando vínculo…</p>}
  {dados===null&&<p className="pt-card">Meu Ponto ainda não foi habilitado para esta conta. Fale com o Departamento Pessoal.</p>}
  {dados&&acoes&&(!conta||dados.gestor)&&<>
   {pessoal&&dados.fechamentos.filter(f=>f.perfil===dados.eu&&!f.ciencia&&!f.reaberto).map(f=><button key={f.id} onClick={()=>{I(f.inicio);F(f.fim);mudar('Espelho mensal')}}>Conferir e assinar · {data(f.inicio)} a {data(f.fim)}</button>)}
   {pessoal&&<div className="pt-tabs">{abas.map(t=><button key={t} className={t===tela?'':'secondary-action'} onClick={()=>mudar(t)} aria-pressed={t===tela}>{t}</button>)}</div>}
   {periodo&&<section className="pt-grid pt-filters" onChangeCapture={e=>{if((e.target as HTMLElement).tagName==="INPUT")filtrar(true)}}>
    {!pessoal&&<label>Funcionário<select value={perfil} onChange={e=>P(e.target.value)}><option value="">Todos os participantes</option>{dados.pessoas.filter(p=>p.ativo||p.cpf).map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>}
    <label>Mês<input type="month" value={inicio.slice(0,7)} onChange={e=>{const mes=e.target.value;if(/^\d{4}-\d\d$/.test(mes)){I(mes+'-01');F(ultimoDia(mes))}}}/></label>
    <label>De<input type="date" value={inicio} onChange={e=>I(e.target.value)}/></label>
    <label>Até<input type="date" value={fim} onChange={e=>F(e.target.value)}/></label>
   </section>}
   {periodo&&!valido?<p className="pt-warn">Selecione um período válido de até 366 dias.</p>:
    <fieldset className="pt-body" disabled={busy}>
    {direto?<MeuPonto {...acoes} recarregar={recarregar}/>:
    tela==='Funcionários'?<>{!piloto&&<details className="pt-card"><summary>Adicionar funcionário e gerenciar acessos</summary><Users db={db} me={dados.eu} onChange={recarregar}/></details>}<Configuracoes {...acoes} ficha/></>:
    tela==='Configurações'?<Configuracoes {...acoes}/>:
    tela==='Jornadas de trabalho'?<Escalas {...acoes}/>:
    tela==='Férias'||tela==='Afastamentos'?<Ausencias {...acoes} ferias={tela==='Férias'}/>:
    tela==='Solicitações de correção'||tela===abas[2]?<Pedidos key={alvo} {...acoes} gestao={!pessoal} perfil={alvo} inicio={inicio} fim={fim}/>:
    <Apuracao filtrado={filtrado} key={tela+inicio+fim+alvo} {...acoes} perfil={alvo} inicio={inicio} fim={fim} tela={tela} abrir={mudar}/>}
    {tela==='Relatórios'&&<Integracoes {...acoes} inicio={inicio} fim={fim} perfil={alvo}/>}
    </fieldset>}
  </>}
 </div>
 if(conta&&painel&&voltarPainel)return <ModuloShell conta={conta} modulo="MOVE AI" rotulo="Menu do Administrador" titulo={'Gestor de ponto · '+tela}
  entradas={[painel,{nome:'Gestor de ponto',icone:<IconeAgenda/>,itens:entradas}]} atual={tela}
  abrir={t=>painel.itens.some(i=>i.id===t)?voltarPainel(t):mudar(t)}>{conteudo}</ModuloShell>
 return conta?<ModuloShell conta={conta} modulo="Departamento Pessoal" rotulo="Departamento Pessoal" titulo={tela} entradas={entradas} atual={tela} abrir={mudar}>{conteudo}</ModuloShell>:conteudo
}
