import {Ferramentas} from '../Ferramentas'
import {VencimentosEquipe} from '../VencimentosEquipe'
import {EpiAlert,EpiGestao} from '../Epi'
import {Seguranca} from '../Seguranca'
import {destino} from '../epi/destino'
import {Vehicles} from '../Vehicles'
import {PainelTeste} from '../ponto/PainelTeste';
import {useNoHistorico} from '../voltar';
import {lazy,Suspense,useCallback,useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {ModuloShell,realizarServico,type Conta} from '../ModuloShell';
import {FaixaPrioridades,IconeAgenda,IconeCadastros,IconeDocumento,IconeMoveAi,NaTopbar,ScopeBadge,StatGrid,type Prioridade} from '../ui/index.ts';
import {civilDate,isDenied,laudoSummary,operationalSummary,type LaudoRow,type OperationalSummary,type Row} from '../domain/move-ai.mjs';
import {AGENTES,ROTINAS} from './agentes';
import './estilo.css';
import {Cartao,Lista,type Detalhe} from './Lista';
import {ResumoFinanceiro} from './Financeiro';
import {ResumoVendas} from './Vendas';
import {Reajustes} from '../Reajustes';

const GestorPonto=lazy(()=>import('../ponto/Ponto'));
const TELAS=['Painel','Agentes','Áreas'] as const,ICONES={Painel:<IconeMoveAi/>,Agentes:<IconeDocumento/>,'Áreas':<IconeCadastros/>};
type Painel=typeof TELAS[number];
const gestao=['Segurança do trabalho','EPIs','Ferramentas','Veículos'] as const
type Tela=typeof gestao[number]|Painel|'Gestor de ponto';
const painel={nome:'Painel',icone:ICONES.Painel,itens:TELAS.map(t=>({id:t,nome:t==='Painel'?'Resumo':t,icone:ICONES[t]}))};
type Resumo={estado:'carregando'}|{estado:'negado'}|{estado:'erro';texto:string}|{estado:'ok';dados:OperationalSummary};
type Laudos={estado:'carregando'}|{estado:'erro'}|{estado:'ok';linhas:LaudoRow[];em:string};
const hora=(s:string)=>new Date(s).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});

/** Central gerencial somente leitura. O banco recusa a consulta para quem não é administrador ativo. */
export function MoveAi(props:{db:SupabaseClient;conta:Conta;abrirOperacional:(pagina:string)=>void;abrirManutencao:(pagina:string,status?:string)=>void;abrirFinanceiro?:()=>void;abrirVendas?:(tela:'Início'|'Negócios'|'Propostas'|'Laudos')=>void}){
  if(import.meta.env.VITE_PONTO_TESTE==='1')return <ModuloShell conta={props.conta} modulo="MOVE AI" rotulo="Menu do Administrador" titulo="Administrador"
    entradas={[{id:'Painel',nome:'Painel',icone:ICONES.Painel}]} atual="Painel" abrir={()=>{}}>
    <PainelTeste db={props.db} area="ia"/>
  </ModuloShell>;
  return <MoveAiOperacional {...props}/>;
}

function MoveAiOperacional({db,conta,abrirOperacional,abrirManutencao,abrirFinanceiro,abrirVendas}:Parameters<typeof MoveAi>[0]){
 const [tela,setTela]=useNoHistorico<Tela>('move-ai','Painel','tela'),[resumo,setResumo]=useState<Resumo>({estado:'carregando'}),[laudos,setLaudos]=useState<Laudos>({estado:'carregando'});
 const pedido=useRef(0);
 const carregar=useCallback(async()=>{
  const atual=++pedido.current;setResumo({estado:'carregando'});setLaudos({estado:'carregando'});
  let dados:OperationalSummary;
  try{const r=await db.rpc('pcm_management_snapshot');if(r.error)throw r.error;dados=operationalSummary(r.data)}
  catch(e){if(atual===pedido.current)setResumo(isDenied(e)?{estado:'negado'}:{estado:'erro',texto:'Não foi possível consultar os indicadores. Verifique a conexão e tente novamente.'});return}
  if(atual!==pedido.current)return;setResumo({estado:'ok',dados});
  try{const linhas:LaudoRow[]=[];for(let n=0;;n+=1000){const r=await db.from('laudos').select('id,hotel,client_name,service,due_on').order('id').range(n,n+999);if(r.error)throw r.error;linhas.push(...r.data as LaudoRow[]);if(r.data.length<1000)break}
   if(atual===pedido.current)setLaudos({estado:'ok',linhas,em:new Date().toISOString()})}
  catch{if(atual===pedido.current)setLaudos({estado:'erro'})}
 },[db]);
 useEffect(()=>{void carregar();return()=>{pedido.current++}},[carregar]);
 const servico=realizarServico(navigator.onLine);
 const ir=(t:Tela)=>{setTela(t);window.scrollTo(0,0)};
 if(tela==='Gestor de ponto')return <Suspense fallback={<p>Carregando Gestor de ponto…</p>}>
  <GestorPonto db={db} conta={conta} painel={painel} voltarPainel={t=>ir(t as Painel)}/>
 </Suspense>;
 return <ModuloShell conta={conta} modulo="MOVE AI" rotulo="Menu do Administrador" titulo={tela==='Painel'?'Administrador':'Administrador — '+tela}
  entradas={[painel,servico,{nome:"Segurança e patrimônio",icone:ICONES.Áreas,itens:gestao.map(id=>({id,nome:id}))},{id:'Gestor de ponto',nome:'Gestor de ponto',icone:<IconeAgenda/>}]} atual={tela} abrir={t=>t===servico.id?abrirOperacional(t):ir(t as Tela)}>
  <div className="move-ai">
   {tela==='Painel'&&resumo.estado==='ok'&&<><EpiAlert db={db} open={()=>ir('EPIs')}/><VencimentosEquipe db={db} abrir={p=>ir(p as Tela)}/><Reajustes db={db}/></>}
   {resumo.estado==='negado'?<section className="panel" role="alert"><h3>Sem acesso</h3><p>Esta central é exclusiva de administradores ativos.</p></section>
   :tela==='Segurança do trabalho'?<Seguranca db={db} entregarEpi={()=>{destino.aba='Nova entrega';ir('EPIs')}}/>
   :tela==='EPIs'?<EpiGestao db={db}/>
   :tela==='Ferramentas'?<Ferramentas db={db}/>
   :tela==='Veículos'?<Vehicles db={db}/>
   :tela==='Painel'?<Painel db={db} resumo={resumo} laudos={laudos} vendas={!!abrirVendas} carregar={carregar} abrirManutencao={abrirManutencao} abrirFinanceiro={abrirFinanceiro} abrirVendas={abrirVendas}/>
   :tela==='Agentes'?<>
     <section className="panel"><p>A conversa com os agentes acontece no <b>Claude</b>, em outra aba e com a sua conta Claude. O Move Gestão não envia dados a eles e não tem chat próprio.</p></section>
     <section className="panel"><h3>Projetos</h3><div className="move-ai-links">{AGENTES.map(([nome,url])=><a key={url} href={url} target="_blank" rel="noopener noreferrer"><b>{nome}</b><small>Abrir no Claude ↗</small></a>)}</div></section>
     <section className="panel"><h3>Rotinas agendadas</h3><div className="move-ai-links">{ROTINAS.map(([nome,url])=><a key={url} href={url} target="_blank" rel="noopener noreferrer"><b>{nome}</b><small>Abrir no Claude ↗</small></a>)}</div></section></>
   :<>
     <section className="panel"><h3>Engenharia</h3><div className="move-ai-links">{['Laudos','Planos de manutenção','Prontuário','Indicadores'].map(p=><button key={p} type="button" onClick={()=>abrirManutencao(p)}>{p==='Laudos'?'Laudos Hotéis':p}</button>)}</div></section>
     <section className="panel"><h3>Comercial e propostas</h3>{abrirVendas?<div className="move-ai-links">{(['Início','Negócios','Propostas','Laudos'] as const).map(t=><button key={t} type="button" onClick={()=>abrirVendas(t)}>{t==='Início'?'Vendas':t}</button>)}</div>:<p className="muted">Seu usuário não tem acesso ao módulo Vendas.</p>}</section>
     <section className="panel"><h3>Financeiro</h3>{abrirFinanceiro?<div className="move-ai-links"><button type="button" onClick={abrirFinanceiro}>Abrir Financeiro</button></div>:<p className="muted">Seu usuário não tem acesso ao módulo Financeiro.</p>}</section></>}
  </div></ModuloShell>;
}

function Painel({db,resumo,laudos,vendas,carregar,abrirManutencao,abrirFinanceiro,abrirVendas}:{db:SupabaseClient;resumo:Exclude<Resumo,{estado:'negado'}>;laudos:Laudos;vendas:boolean;carregar:()=>Promise<void>;abrirManutencao:(pagina:string,status?:string)=>void;abrirFinanceiro?:()=>void;abrirVendas?:(tela:'Início'|'Negócios'|'Propostas'|'Laudos')=>void}){
 const [detalhe,setDetalhe]=useState<Detalhe|null>(null);
 if(resumo.estado==='carregando')return <section className="panel" role="status">Consultando indicadores…</section>;
 if(resumo.estado==='erro')return <section className="panel"><p role="alert">{resumo.texto}</p><button type="button" onClick={()=>void carregar()}>Tentar novamente</button></section>;
 const d=resumo.dados,l=laudos.estado==='ok'?laudoSummary(laudos.linhas,civilDate(laudos.em),vendas):null;
 const itens=(n:number)=>n+' item(ns) do plano';
 const lista=(titulo:string,explicacao:string,grupos:[string,Row[]][],acao:string,abrir:()=>void):Detalhe=>({titulo,explicacao,grupos:grupos.map(([nome,linhas])=>({nome,linhas})),acao,abrir});
 const programacao=(status?:string)=>()=>abrirManutencao('Programação preventiva',status);
 const escopo=vendas?'Hotéis e Vendas':'Somente hotéis';
 const todos={
  ativos:lista('Equipamentos ativos','Cadastrados, sem desmontados e inativos.',[['Ativos',d.equipment.rows],['Condição não confirmada',d.equipment.unconfirmedRows]],'Abrir indicadores',()=>abrirManutencao('Indicadores')),
  vencidas:lista('Preventivas vencidas','Uma preventiva é um equipamento em um mês, com prazo anterior a hoje.',[['Preventivas',d.overdue.rows]],'Abrir programação',programacao('overdue')),
  proximas:lista('Preventivas nos próximos 7 dias','Ciclos abertos que vencem de hoje até sete dias.',[['Preventivas',d.nextDays.rows]],'Abrir programação',programacao()),
  abertas:lista('Pendências técnicas abertas','Pendências não resolvidas de atendimentos reais.',[['Abertas',d.pending.rows]],'Abrir pendências',()=>abrirManutencao('Pendências')),
  bloqueantes:lista('Pendências bloqueantes',d.pending.blocking.length+' marcadas como bloqueantes entre '+d.pending.total+' abertas; '+d.pending.unclassified+' sem classificação.',[['Bloqueantes',d.pending.blocking]],'Abrir pendências',()=>abrirManutencao('Pendências')),
  parados:lista('Equipamentos parados','A data é o início da parada, quando confirmado.',[['Parados',d.stopped]],'Abrir alertas',()=>abrirManutencao('Central de alertas')),
  contratosVencidos:lista('Contratos vencidos','Vigência passada e ainda marcados como ativos.',[['Contratos',d.contracts.expired]],'Abrir contratos',()=>abrirManutencao('Contratos')),
  contratosVencendo:lista('Contratos vencendo em 30 dias','Ativos com fim de vigência de hoje até 30 dias.',[['Contratos',d.contracts.expiring]],'Abrir contratos',()=>abrirManutencao('Contratos')),
  aniversarios:lista('Contratos completando 12 meses','Aniversário do início da vigência nos próximos 60 dias. Confira no contrato o índice e o prazo de aviso do reajuste.',[['Contratos',d.contracts.anniversaries]],'Abrir contratos',()=>abrirManutencao('Contratos')),
  ...(l&&{
   laudosVencidos:lista('Laudos vencidos',escopo+'. Inclui sem data.',[['Laudos',l.late]],'Abrir laudos hotéis',()=>abrirManutencao('Laudos')),
   laudosVencendo:lista('Laudos vencendo em 30 dias',escopo+'.',[['Laudos',l.wait]],vendas?'Abrir laudos de Vendas':'Abrir laudos hotéis',()=>abrirVendas?abrirVendas('Laudos'):abrirManutencao('Laudos'))}),
 };
 const ver=(x:Detalhe)=>()=>setDetalhe(x);
 // As três primeiras ficam sempre à vista; as outras, só quando há o que resolver.
 const recorteLaudos=<ScopeBadge rotulo="Laudos">{escopo}</ScopeBadge>;
 const prioridades:Prioridade[]=[
  {nome:'Laudos vencidos',total:laudos.estado==='erro'?null:l?.late.length,nivel:'cuidado',escopo:recorteLaudos,abrir:()=>{if(todos.laudosVencidos)setDetalhe(todos.laudosVencidos)}},
  {nome:'Equipamentos parados',total:d.stopped.length,nivel:'cuidado',abrir:ver(todos.parados)},
  {nome:'Preventivas próximas (7 dias)',total:d.nextDays.preventives,nivel:'atencao',abrir:ver(todos.proximas)},
  ...([['Pendências bloqueantes',d.pending.blocking.length,todos.bloqueantes],['Preventivas vencidas',d.overdue.preventives,todos.vencidas],['Contratos vencidos',d.contracts.expired.length,todos.contratosVencidos]] as const).filter(p=>p[1]>0).map(([nome,total,x]):Prioridade=>({nome,total,nivel:'cuidado',abrir:ver(x)})),
 ];
 return <>
  <div className="move-ai-titulo"><p>Posição de <b>{hora(d.asOf)}</b> (Brasília). Para gestão: <b>não são liberação técnica</b>.</p></div>
  <NaTopbar><button type="button" className="mv-botao mv-botao-leve" onClick={()=>void carregar()}>Atualizar</button></NaTopbar>
  <FaixaPrioridades itens={prioridades}/>
  <section className="move-ai-bloco" aria-label="Manutenção"><div className="move-ai-titulo"><h3>Manutenção</h3><ScopeBadge>Geral, todos os clientes</ScopeBadge></div>
   <StatGrid>
    <Cartao titulo="Equipamentos ativos" valor={d.equipment.active} nota={d.equipment.unconfirmed+' com condição não confirmada'} abrir={ver(todos.ativos)}/>
    <Cartao titulo="Preventivas vencidas" valor={d.overdue.preventives} tom={d.overdue.preventives>0} nota={itens(d.overdue.items)} abrir={ver(todos.vencidas)}/>
    <Cartao titulo="Preventivas nos próximos 7 dias" valor={d.nextDays.preventives} nota={itens(d.nextDays.items)+' · inclui hoje'} abrir={ver(todos.proximas)}/>
    <Cartao titulo="Pendências técnicas abertas" valor={d.pending.total} abrir={ver(todos.abertas)}/>
    <Cartao titulo="Pendências bloqueantes" valor={d.pending.blocking.length} tom={d.pending.blocking.length>0} nota={d.pending.unclassified?'Atenção: '+d.pending.unclassified+' aberta(s) sem classificação de bloqueio':'Todas as abertas estão classificadas'} abrir={ver(todos.bloqueantes)}/>
    <Cartao titulo="Equipamentos parados" valor={d.stopped.length} tom={d.stopped.length>0} abrir={ver(todos.parados)}/>
   </StatGrid></section>
  <section className="move-ai-bloco" aria-label="Contratos e laudos"><div className="move-ai-titulo"><h3>Contratos e laudos</h3><span className="mv-recortes"><ScopeBadge rotulo="Contratos">Geral</ScopeBadge>{recorteLaudos}</span></div>
   <StatGrid>
    <Cartao titulo="Contratos vencidos" valor={d.contracts.expired.length} tom={d.contracts.expired.length>0} nota="Ainda ativos no cadastro" abrir={ver(todos.contratosVencidos)}/>
    <Cartao titulo="Contratos vencendo em 30 dias" valor={d.contracts.expiring.length} abrir={ver(todos.contratosVencendo)}/>
    <Cartao titulo="Contratos completando 12 meses" valor={d.contracts.anniversaries.length} nota="Próximos 60 dias · conferir reajuste" abrir={ver(todos.aniversarios)}/>
    {l?<><Cartao titulo="Laudos vencidos" valor={l.late.length} tom={l.late.length>0} nota={l.total?escopo:'Nenhum laudo cadastrado.'} abrir={ver(todos.laudosVencidos!)}/>
     <Cartao titulo="Laudos vencendo em 30 dias" valor={l.wait.length} nota={escopo} abrir={ver(todos.laudosVencendo!)}/></>
    :<section className="panel move-ai-card" aria-label="Laudos"><small>Laudos</small>{laudos.estado==='erro'?<><p role="alert">Não foi possível consultar os laudos.</p><button type="button" onClick={()=>void carregar()}>Tentar novamente</button></>:<p role="status">Consultando…</p>}</section>}
   </StatGrid></section>
  {abrirFinanceiro&&<ResumoFinanceiro db={db} abrirFinanceiro={abrirFinanceiro}/>}
  {abrirVendas&&<ResumoVendas db={db} abrirVendas={abrirVendas} detalhar={setDetalhe}/>}
  <p className="move-ai-fonte muted">Fonte: dados do Move Gestão; manutenção pela consulta <code>pcm_management_snapshot</code> em {hora(d.asOf)}{laudos.estado==='ok'&&<> e laudos em {hora(laudos.em)}</>}. Registros de homologação ficam de fora. O que não foi lançado no sistema não aparece aqui.</p>
  {detalhe&&<Lista detalhe={detalhe} fechar={()=>setDetalhe(null)}/>}
 </>;
}
