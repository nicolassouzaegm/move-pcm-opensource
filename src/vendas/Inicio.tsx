import {useCallback,useEffect,useState,type FormEvent,type ReactNode} from 'react';
import type {Contexto} from './Vendas';
import type {Resumo} from './api';
import {ScopeBadge,StatCard,StatGrid} from '../ui/index.ts';
import {dataCurta,dia,emAberto,reais,RETORNOS,retornos,situacaoProposta,valorPropostas,visiveis} from './regras';
import {laudoNoControle,laudoStatus} from '../domain/laudos.mjs';

function Cartao({nome,total,detalhe,tom,onClick}:{nome:string;total:number|null|undefined;detalhe:string;tom?:'cuidado'|'atencao';onClick:()=>void}){
 const base={titulo:nome,valor:total===undefined?'…':total,nota:detalhe,abrir:onClick,navega:true};
 return tom&&total?<StatCard variante="alert" nivel={tom} {...base}/>:<StatCard variante="compact" {...base}/>;
}
const Quadro=({titulo,recorte,acao,children}:{titulo:string;recorte?:string;acao?:ReactNode;children:ReactNode})=><section className="resumo" aria-label={titulo}><header><h3>{titulo}</h3>{recorte&&<ScopeBadge>{recorte}</ScopeBadge>}{acao}</header><StatGrid>{children}</StatGrid></section>;

/** Os três prazos valem para todos os aparelhos. O banco só aceita números crescentes, de 1 a 365. */
function Prazos({ctx,atuais}:{ctx:Contexto;atuais:number[]}){
 const [v,setV]=useState(atuais.map(String)),[erro,setErro]=useState('');
 const salvar=(e:FormEvent)=>{
  e.preventDefault();const n=v.map(Number);
  if(!(n.every(x=>Number.isInteger(x)&&x>=1&&x<=365)&&n[0]<n[1]&&n[1]<n[2])){setErro('Informe três números de dias, do menor para o maior, entre 1 e 365.');return}
  setErro('');void ctx.fazer(()=>ctx.api.ajustar({retorno_dias:n}),'Prazos de retorno salvos.');
 };
 return <details><summary>Ajustar prazos</summary><form onSubmit={salvar} noValidate>
  <div className="campos">{['1º retorno (dias)','2º retorno (dias)','3º retorno (dias)'].map((r,i)=><label key={r}>{r}<input type="number" inputMode="numeric" min={1} max={365} value={v[i]} onChange={e=>setV(v.map((x,j)=>j===i?e.target.value:x))}/></label>)}</div>
  {erro&&<p className="aviso erro" role="alert">{erro}</p>}
  <div className="linha"><button type="submit" style={{whiteSpace:'nowrap'}} disabled={ctx.ocupado}>Salvar prazos</button></div>
 </form></details>;
}

export function Inicio({ctx}:{ctx:Contexto}){
 const {api,dados,agora,abrir,novaProposta}=ctx,hoje=dia(agora),mes=hoje.slice(0,7);
 const [resumo,setResumo]=useState<Resumo>(),[falhou,setFalhou]=useState(false);
 const carregar=useCallback(()=>{setFalhou(false);api.resumo().then(setResumo,()=>setFalhou(true))},[api]);
 useEffect(carregar,[carregar]);
 const novas=visiveis(dados.licitacoes,dados.ajustes,agora).filter(l=>l.situacao==='nova'),abertos=dados.negocios.filter(emAberto);
 const ganhos=dados.negocios.filter(n=>n.etapa==='ganho'&&n.fechado_em&&dia(n.fechado_em).slice(0,7)===mes);
 const soma=(l:{valor:number|null}[])=>reais(l.reduce((t,n)=>t+Number(n.valor??0),0));
 const semDado=falhou?null:undefined;
 const laudos=(s:'late'|'wait'|'ok')=>resumo?.laudos.filter(l=>laudoNoControle(l.due_on,hoje)&&laudoStatus(l.due_on,hoje)===s).length;
 const propostas=(s:ReturnType<typeof situacaoProposta>)=>resumo?.propostas.filter(p=>situacaoProposta(p,hoje)===s);
 const abertas=propostas('aberta'),aceitas=propostas('aceita'),vencidas=propostas('vencida')?.length;
 const prazos=dados.ajustes?.retorno_dias??RETORNOS;
 const esperando=resumo?retornos(resumo.propostas,resumo.envios,hoje,prazos):[];
 return <>
  {falhou&&<p className="aviso erro" role="alert">Não foi possível carregar o resumo de laudos e propostas.<button type="button" className="leve" onClick={carregar}>Tentar de novo</button></p>}
  <Quadro titulo="Propostas" acao={<button type="button" className="mv-botao mv-botao-destaque" onClick={novaProposta}>+ Nova proposta</button>}>
   <Cartao nome="Rascunhos" total={propostas('rascunho')?.length??semDado} detalhe="Continuar" onClick={()=>abrir('Propostas')}/>
   <Cartao nome="Em aberto" total={abertas?.length??semDado} detalhe={(abertas?valorPropostas(abertas):'')+(vencidas?` · mais ${vencidas} vencida${vencidas===1?'':'s'}`:'')} onClick={()=>abrir('Propostas')}/>
   <Cartao nome="Aceitas" total={aceitas?.length??semDado} detalhe={aceitas?valorPropostas(aceitas):''} onClick={()=>abrir('Propostas')}/>
  </Quadro>
  {resumo&&<section className="bloco" aria-label="Retornos de propostas">
   <h3>Propostas sem resposta ({esperando.length})</h3>
   <p className="fraco">Procure o cliente {prazos[0]}, {prazos[1]} e {prazos[2]} dias depois do envio. Ao marcar como aceita ou recusada, a proposta sai daqui.</p>
   {esperando.length===0?<p className="fraco">Nenhuma proposta esperando retorno.</p>:
   <ul className="lista">{esperando.map(r=><li key={r.id}><div><b>{r.cliente}</b><span className="fraco">{r.titulo} · enviada em {dataCurta(r.enviada)}</span><span className="urgente">{r.retorno}º retorno · há {r.dias} dias</span></div><button type="button" className="leve" onClick={()=>abrir('Propostas')}>Abrir propostas</button></li>)}</ul>}
   <Prazos key={prazos.join()} ctx={ctx} atuais={prazos}/>
  </section>}
  <Quadro titulo="Controle de laudos" recorte="Clientes de Vendas, sem hotéis">
   <Cartao nome="Vencidos" tom="cuidado" total={laudos('late')??semDado} detalhe="Nos últimos 90 dias" onClick={()=>abrir('Laudos','late')}/>
   <Cartao nome="Vencendo" tom="atencao" total={laudos('wait')??semDado} detalhe="Nos próximos 30 dias" onClick={()=>abrir('Laudos','wait')}/>
   <Cartao nome="A vencer" total={laudos('ok')??semDado} detalhe="Daqui a mais de 30 dias" onClick={()=>abrir('Laudos','ok')}/>
  </Quadro>
  <Quadro titulo="Licitações">
   <Cartao nome="Licitações para olhar" total={novas.length} detalhe="Ver licitações" onClick={()=>abrir('Licitações')}/>
   <Cartao nome="Negócios em aberto" total={abertos.length} detalhe={soma(abertos)} onClick={()=>abrir('Negócios')}/>
   <Cartao nome="Ganhos neste mês" total={ganhos.length} detalhe={soma(ganhos)} onClick={()=>abrir('Negócios')}/>
  </Quadro>
 </>;
}
