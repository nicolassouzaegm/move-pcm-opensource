import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {StatCard,StatGrid} from '../ui/StatCard';
import {useNoHistorico} from '../voltar';
import {resumoEstoque} from '../domain/epi.mjs';
import {eTeste,useAcao,useDados,type Pedido} from './dados';
import {NovaEntrega,type Inicio} from './NovaEntrega';
import {Aguardando,ComFuncionarios,Devolucoes,Solicitacoes} from './Entregas';
import {Estoque} from './Estoque';
import {Catalogo,Fichas,Historico} from './Cadastros';
import {destino} from './destino';
import './epi.css';

const ABAS=['Visão geral','Solicitações','Nova entrega','Aguardando assinatura','Devoluções pendentes','EPIs com funcionários','Estoque','Histórico','EPIs cadastrados','Fichas de EPI'];

export function EpiGestao({db}:{db:SupabaseClient}){
 const dados=useDados(db),{erro,carregando,carregar}=dados;
 const {agir,ocupado,aviso,setAviso}=useAcao(db,carregar);
 const [aba,setAba]=useNoHistorico('epi-aba',destino.aba??'Visão geral','tela');
 const [demo,setDemo]=useState(false),[inicio,setInicio]=useState<Inicio|null>(null),[situacao,setSituacao]=useState('');
 useEffect(()=>{if(destino.aba){setAba(destino.aba);destino.aba=undefined}},[setAba]);
 const nomes=new Map(dados.pessoas.map(p=>[p.id,p.name]));
 const nome=(id:string|null)=>id?nomes.get(id)??'Não identificado':'Gestão';
 const pedidos=dados.pedidos.filter(p=>eTeste(p.profile_id)===demo);
 const ids=new Set(pedidos.map(p=>p.id));
 // Saldos e unidades são da empresa inteira: o resumo usa todas as entregas, sem o recorte de homologação.
 const estoque=resumoEstoque(dados.catalogo,dados.saldos,dados.unidades,dados.pedidos,dados.devolucoes);
 const soma=(s:'inspection'|'cleaning')=>estoque.reduce((n,r)=>n+r[s],0);
 const conta={
  'Solicitações':pedidos.filter(p=>p.status==='requested'||p.status==='waiting_stock').length,
  'Aguardando assinatura':pedidos.filter(p=>p.status==='delivered'||p.status==='disputed').length,
  'Devoluções pendentes':dados.devolucoes.filter(d=>d.status==='pending'&&ids.has(d.request_id)).length,
 } as Record<string,number>;
 const divergencias=pedidos.filter(p=>p.status==='disputed').length;
 const ir=(a:string)=>{setAba(a);setAviso('');if(a!=='Nova entrega')setInicio(null)};
 const novaEntrega=(i:Inicio|null)=>{setInicio(i);setAba('Nova entrega');setAviso('')};
 const atender=(p:Pedido)=>novaEntrega({pessoa:p.profile_id,pedido:p});
 const comum={dados,pedidos,agir,ocupado,nome};
 return <section className="panel epi-panel epi-manager" aria-label="Gestão de EPI">
  <div className="epi-topo"><button type="button" className="epi-nova-botao" onClick={()=>novaEntrega(null)}>+ Nova entrega de EPI</button><button type="button" className="secondary-action" disabled={carregando} onClick={()=>void carregar()}>{carregando?'Atualizando…':'Atualizar'}</button><label className="epi-demo"><input type="checkbox" checked={demo} onChange={e=>{setDemo(e.target.checked);setInicio(null)}}/> Homologação</label></div>
  <div className="epi-filters" role="group" aria-label="Áreas de EPI">{ABAS.map(a=><button type="button" key={a} aria-pressed={aba===a} onClick={()=>ir(a)}>{a}{conta[a]>0&&<b> {conta[a]}</b>}</button>)}</div>
  {aviso&&<p role="status">{aviso}</p>}
  {erro?<p role="alert">Não foi possível consultar os EPIs. {erro}</p>:carregando&&!dados.catalogo.length?<p role="status">Carregando…</p>:<>
   {aba==='Visão geral'&&<StatGrid>
    <StatCard variante="compact" navega titulo="Solicitações em aberto" valor={conta['Solicitações']} abrir={()=>ir('Solicitações')}/>
    <StatCard variante="compact" navega titulo="Entregas aguardando assinatura" valor={conta['Aguardando assinatura']} nota={divergencias?divergencias+' com divergência':undefined} abrir={()=>ir('Aguardando assinatura')}/>
    <StatCard variante="compact" navega titulo="Devoluções aguardando confirmação" valor={conta['Devoluções pendentes']} abrir={()=>ir('Devoluções pendentes')}/>
    <StatCard variante="compact" navega titulo="Aguardando inspeção" valor={soma('inspection')} abrir={()=>{setSituacao('inspection');ir('Estoque')}}/>
    <StatCard variante="compact" navega titulo="Aguardando higienização" valor={soma('cleaning')} abrir={()=>{setSituacao('cleaning');ir('Estoque')}}/>
   </StatGrid>}
   {aba==='Solicitações'&&<Solicitacoes {...comum} atender={atender}/>}
   {aba==='Nova entrega'&&<NovaEntrega key={(inicio?.pedido?.id??'')+':'+demo} dados={dados} inicio={inicio} demo={demo} agir={agir} ocupado={ocupado} verCadastrados={()=>ir('EPIs cadastrados')} enviado={()=>{setInicio(null);setAba('Aguardando assinatura')}}/>}
   {aba==='Aguardando assinatura'&&<Aguardando {...comum}/>}
   {aba==='Devoluções pendentes'&&<Devolucoes db={db} {...comum}/>}
   {aba==='EPIs com funcionários'&&<ComFuncionarios {...comum}/>}
   {aba==='Estoque'&&<Estoque db={db} dados={dados} agir={agir} ocupado={ocupado} nome={nome} situacao={situacao} setSituacao={setSituacao}/>}
   {aba==='Histórico'&&<Historico db={db} dados={dados} demo={demo} nome={nome} eDemo={eTeste}/>}
   {aba==='EPIs cadastrados'&&<Catalogo dados={dados} agir={agir} ocupado={ocupado}/>}
   {aba==='Fichas de EPI'&&<Fichas db={db} dados={dados} demo={demo} nome={nome} eDemo={eTeste}/>}
  </>}
 </section>;
}
