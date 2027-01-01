import {useNoHistorico} from '../voltar';
import {Filtros,filtrosAtivos} from '../ui/Filtros';
import {useState,type FormEvent} from 'react';
import type {Contexto} from './Vendas';
import type {Etapa,Negocio,NegocioEditavel} from './api';
import {dataCurta,emAberto,lerValor,porMotivo,porOrigem,prazo,reais,tarefas,whatsapp} from './regras';

const ETAPAS:[Etapa,string][]=[['novo','Novo'],['proposta','Proposta enviada'],['negociando','Negociando'],['ganho','Ganho'],['perdido','Perdido']];
const MOTIVOS=['Preço','Prazo','Escolheu outra empresa','Cliente desistiu','Sem resposta','Outro'];
const ORIGENS=['Indicação','Licitação','Site ou Google','Cliente antigo','Outro'];

export function Negocios({ctx,aberto}:{ctx:Contexto;aberto?:string}){
 const [editando,setEditando]=useState<string|null>(aberto??null),[busca,setBusca]=useNoHistorico('negocios-busca',''),[origem,setOrigem]=useNoHistorico('negocios-origem','');
 const {negocios}=ctx.dados,atual=negocios.find(n=>n.id===editando);
 if(editando==='novo'||atual)return <Ficha ctx={ctx} atual={atual} fechar={()=>setEditando(null)}/>;
 const pendencias=new Map(tarefas(negocios,ctx.dados.licitacoes,ctx.agora).map(t=>[t.negocio.id,t.motivo]));
 const texto=(s:string)=>s.normalize('NFD').replace(/\p{Mn}/gu,'').toLowerCase();
 const achados=negocios.filter(n=>(!origem||n.origem===origem)&&texto([n.cliente,n.servico,n.contato].join(' ')).includes(texto(busca)));
 return <>
  <div className="filtros"><button type="button" onClick={()=>setEditando('novo')}>Novo negócio</button>{negocios.length>0&&<Filtros ativos={filtrosAtivos(busca,origem)} limpar={()=>{setBusca('');setOrigem('')}}><label>Procurar<input type="search" value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Cliente ou serviço"/></label></Filtros>}</div>
  {!negocios.length&&<p className="bloco fraco">Nenhum negócio ainda. Cadastre aqui cada pedido de orçamento que chegar, inclusive os de indicação, para saber o que está em aberto e quando voltar a falar.</p>}
  {negocios.length>0&&<details className="bloco etapa"><summary>Resultado por origem</summary>
   <p className="fraco">Conversão = ganhos ÷ (ganhos + perdidos). Toque numa origem para ver só os negócios dela.</p>
   <ul className="lista">{porOrigem(negocios).map(o=><li key={o.origem}><div><b>{o.origem}</b><span className="fraco">{o.total} no total · {o.abertos} em aberto · {o.ganhos} ganhos · {o.perdidos} perdidos</span><span className="fraco">{o.taxa===null?'Conversão: nenhum encerrado ainda':`Conversão: ${o.taxa}% · ${reais(o.valorGanho)} ganhos`}</span></div><button type="button" className="leve" aria-pressed={origem===o.origem} onClick={()=>setOrigem(origem===o.origem?'':o.origem)}>{origem===o.origem?'Ver todas':'Ver negócios'}</button></li>)}</ul>
  </details>}
  {porMotivo(negocios).length>0&&<details className="bloco etapa"><summary>Por que perdemos</summary>
   <ul className="lista">{porMotivo(negocios).map(m=><li key={m.motivo}><div><b>{m.motivo}</b><span className="fraco">{m.total} {m.total===1?'negócio':'negócios'} · {reais(m.valor)}</span></div></li>)}</ul>
  </details>}
  {origem&&<p className="aviso">Mostrando só a origem “{origem}”. <button type="button" className="leve" onClick={()=>setOrigem('')}>Ver todas</button></p>}
  {ETAPAS.map(([id,nome])=>{const lista=achados.filter(n=>n.etapa===id);if(!lista.length)return null;
   return <details className="bloco etapa" key={id+origem} open={!!origem||(id!=='ganho'&&id!=='perdido')}><summary>{nome} ({lista.length})<span>{reais(lista.reduce((t,n)=>t+Number(n.valor??0),0))}</span></summary>
    <ul className="lista">{lista.map(n=>{const pendencia=pendencias.get(n.id);return <li key={n.id}><div><b>{n.cliente}</b><span className="fraco">{n.servico} · {n.valor===null?'sem valor':reais(n.valor)}{n.etapa==='perdido'&&n.motivo_perda?' · '+n.motivo_perda:''}</span>{emAberto(n)&&<span className={pendencia?'urgente':'fraco'}>{pendencia??(n.proximo_contato?'Próximo contato: '+dataCurta(n.proximo_contato):'Sem próximo contato marcado')}</span>}</div><button type="button" className="leve" onClick={()=>setEditando(n.id)}>Abrir</button></li>})}</ul>
   </details>})}
  {negocios.length>0&&!achados.length&&<p className="fraco">Nenhum negócio encontrado.</p>}
 </>;
}

function Ficha({ctx,atual,fechar}:{ctx:Contexto;atual?:Negocio;fechar:()=>void}){
 const {api,dados,agora,ocupado,fazer}=ctx;
 const [erro,setErro]=useState(''),[etapa,setEtapa]=useState<Etapa>(atual?.etapa??'novo');
 const licitacao=atual?.licitacao_id?dados.licitacoes.find(l=>l.id===atual.licitacao_id):undefined;
 const zap=atual&&whatsapp(atual.telefone);
 async function salvar(e:FormEvent<HTMLFormElement>){
  e.preventDefault();setErro('');
  const f=new FormData(e.currentTarget),t=(k:string)=>String(f.get(k)??'').trim();
  let valor:number|null;try{valor=lerValor(t('valor'))}catch(x){setErro((x as Error).message);return}
  const n:NegocioEditavel={cliente:t('cliente'),servico:t('servico'),contato:t('contato'),telefone:t('telefone'),email:t('email'),origem:t('origem'),valor,etapa,proximo_contato:t('proximo_contato')||null,observacoes:t('observacoes'),motivo_perda:etapa==='perdido'?t('motivo_perda'):''};
  if(await fazer(()=>atual?api.salvar(atual.id,n):api.criar(n),'Negócio salvo.'))fechar();
 }
 async function excluir(){if(atual&&window.confirm('Excluir este negócio? Não dá para desfazer.')&&await fazer(()=>api.excluir(atual.id),'Negócio excluído.'))fechar()}
 return <form className="bloco ficha" onSubmit={e=>void salvar(e)}>
  <h3>{atual?atual.cliente:'Novo negócio'}</h3>
  {licitacao&&<div className="origem"><p><b>{!licitacao.aberta?'Licitação suspensa ou cancelada':prazo(licitacao.encerra,agora).texto}</b></p><p className="objeto">{licitacao.objeto}</p><a href={licitacao.link} target="_blank" rel="noreferrer">Ver edital</a></div>}
  {atual&&(zap||atual.email)&&<div className="linha">{zap&&<a className="botao leve" href={zap} target="_blank" rel="noreferrer">Abrir WhatsApp</a>}{atual.email&&<a className="botao leve" href={'mailto:'+encodeURIComponent(atual.email).replace('%40','@')}>Escrever e-mail</a>}</div>}
  <div className="campos">
   <label>Cliente<input name="cliente" required maxLength={200} defaultValue={atual?.cliente}/></label>
   <label>Serviço<input name="servico" required maxLength={200} defaultValue={atual?.servico} placeholder="Ex.: laudo de para-raios"/></label>
   <label>Etapa<select value={etapa} onChange={e=>setEtapa(e.target.value as Etapa)}>{ETAPAS.map(([id,nome])=><option key={id} value={id}>{nome}</option>)}</select></label>
   {etapa!=='ganho'&&etapa!=='perdido'&&<label>Próximo contato<input name="proximo_contato" type="date" defaultValue={atual?.proximo_contato??''}/></label>}
   {etapa==='perdido'&&<label>Motivo da perda<select name="motivo_perda" defaultValue={atual?.motivo_perda??''}><option value="">Não informado</option>{MOTIVOS.map(m=><option key={m}>{m}</option>)}</select></label>}
   <label>Valor (R$)<input name="valor" inputMode="decimal" defaultValue={atual?.valor==null?'':Number(atual.valor).toLocaleString('pt-BR',{minimumFractionDigits:2})}/></label>
   <label>De onde veio<select name="origem" defaultValue={atual?.origem??'Indicação'}>{ORIGENS.map(o=><option key={o}>{o}</option>)}</select></label>
   <label>Pessoa de contato<input name="contato" maxLength={120} defaultValue={atual?.contato}/></label>
   <label>Telefone<input name="telefone" type="tel" maxLength={40} defaultValue={atual?.telefone}/></label>
   <label>E-mail<input name="email" type="email" maxLength={160} defaultValue={atual?.email}/></label>
   <label className="largo">Observações<textarea name="observacoes" rows={4} maxLength={4000} defaultValue={atual?.observacoes}/></label>
  </div>
  {erro&&<p className="aviso erro" role="alert">{erro}</p>}
  <div className="linha"><button disabled={ocupado}>{ocupado?'Salvando…':'Salvar'}</button><button type="button" className="leve" onClick={fechar}>Voltar</button>{atual&&<button type="button" className="texto perigo" disabled={ocupado} onClick={()=>void excluir()}>Excluir</button>}</div>
 </form>;
}
