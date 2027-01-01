import {useNoHistorico} from '../voltar';
import {Filtros,filtrosAtivos} from '../ui/Filtros';
import {useState} from 'react';
import type {Contexto} from './Vendas';
import {dataHora,prazo,reais,visiveis} from './regras';

const ABAS=[['nova','Para olhar'],['interesse','Com interesse'],['descartada','Descartadas']] as const;
const LIMITE=30;

export function Licitacoes({ctx}:{ctx:Contexto}){
 const {api,dados,agora,ocupado,fazer,abrir}=ctx;
 const [aba,setAba]=useNoHistorico<typeof ABAS[number][0]>('licitacoes-aba','nova'),[servico,setServico]=useNoHistorico('licitacoes-servico',''),[ordem,setOrdem]=useNoHistorico('licitacoes-ordem','prazo'),[ate,setAte]=useNoHistorico('licitacoes-ate',LIMITE);
 const dentro=visiveis(dados.licitacoes,dados.ajustes,agora);
 // O que já teve interesse continua na lista mesmo depois do prazo ou fora do raio.
 const daAba=(a:string)=>a==='interesse'?dados.licitacoes.filter(l=>l.situacao==='interesse'):dentro.filter(l=>l.situacao===a);
 const base=daAba(aba),servicos=[...new Set(base.flatMap(l=>l.servicos))].sort();
 const lista=base.filter(l=>!servico||l.servicos.includes(servico)).sort((a,b)=>ordem==='prazo'?(a.encerra??'9').localeCompare(b.encerra??'9'):ordem==='perto'?(a.km??9999)-(b.km??9999):Number(b.valor??0)-Number(a.valor??0));
 const trocar=(a:typeof aba)=>{setAba(a);setServico('');setAte(LIMITE)};
 return <>
  <div className="abas" role="group" aria-label="Situação">{ABAS.map(([id,nome])=><button key={id} type="button" aria-pressed={aba===id} onClick={()=>trocar(id)}>{nome} ({daAba(id).length})</button>)}</div>
  <div className="filtros">
   <Filtros ativos={filtrosAtivos(servicos.includes(servico)&&servico)} limpar={()=>{setServico('');setAte(LIMITE)}}><label>Serviço<select value={servicos.includes(servico)?servico:''} onChange={e=>{setServico(e.target.value);setAte(LIMITE)}}><option value="">Todos</option>{servicos.map(s=><option key={s}>{s}</option>)}</select></label></Filtros>
   <label>Ordenar<select value={ordem} onChange={e=>setOrdem(e.target.value)}><option value="prazo">Prazo mais curto</option><option value="perto">Mais perto</option><option value="valor">Maior valor</option></select></label>
   <p className="fraco">{dados.ajustes.raio_km?`Até ${dados.ajustes.raio_km} km de Valadares.`:'Minas Gerais inteira.'} <button type="button" className="texto" onClick={()=>abrir('Ajustes')}>Mudar</button></p>
  </div>
  {!lista.length&&<p className="bloco fraco">{aba==='nova'?'Nenhuma licitação nova para olhar.':aba==='interesse'?'Toque em "Tenho interesse" em uma licitação para acompanhar aqui.':'Nenhuma licitação descartada com prazo aberto.'}</p>}
  {lista.slice(0,ate).map(l=>{const p=prazo(l.encerra,agora);const negocio=dados.negocios.find(n=>n.licitacao_id===l.id);return <article className="bloco licitacao" key={l.id}>
   <div className="linha"><span className={p.urgente?'selo urgente':'selo'}>{l.aberta?p.texto:'Suspensa ou cancelada'}</span>{l.servicos.map(s=><span className="selo servico" key={s}>{s}</span>)}</div>
   <h3>{l.orgao}</h3>
   <p className="objeto">{l.objeto}</p>
   <dl><div><dt>Cidade</dt><dd>{l.municipio||'Não informada'}{l.km!==null&&` · ${l.km} km`}</dd></div><div><dt>Valor estimado</dt><dd>{reais(l.valor)}</dd></div><div><dt>Propostas até</dt><dd>{l.encerra?dataHora(l.encerra):'Não informado'}</dd></div><div><dt>Tipo</dt><dd>{l.modalidade}</dd></div></dl>
   <div className="linha">
    {negocio?<button type="button" onClick={()=>abrir('Negócios',negocio.id)}>Abrir negócio</button>:<button type="button" disabled={ocupado} onClick={()=>void fazer(()=>api.interesse(l.id),'Pronto. O negócio foi criado em Negócios.')}>Tenho interesse</button>}
    <a className="botao leve" href={l.link} target="_blank" rel="noreferrer">Ver edital</a>
    {l.situacao==='nova'&&<button type="button" className="leve" disabled={ocupado} onClick={()=>void fazer(()=>api.situacao(l.id,'descartada'),'Licitação descartada. Ela fica em Descartadas até o prazo acabar.')}>Descartar</button>}
    {l.situacao==='descartada'&&<button type="button" className="leve" disabled={ocupado} onClick={()=>void fazer(()=>api.situacao(l.id,'nova'),'A licitação voltou para a lista.')}>Voltar para a lista</button>}
   </div>
  </article>})}
  {lista.length>ate&&<button type="button" className="leve" onClick={()=>setAte(ate+LIMITE)}>Mostrar mais ({lista.length-ate})</button>}
 </>;
}
