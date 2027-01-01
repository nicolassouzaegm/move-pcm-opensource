import {useNoHistorico} from '../voltar';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {ModuloShell,type Conta} from '../ModuloShell';
import {IconeAdministracao,IconeCadastros,IconeDocumento,IconeMoveAi,IconeVendas} from '../ui/index.ts';
import {Aviso} from '../Aviso';
import {criarApi,type Api,type Dados} from './api';
import {visiveis} from './regras';
import {Inicio} from './Inicio';
import {Licitacoes} from './Licitacoes';
import {Negocios} from './Negocios';
import {Propostas} from './Propostas';
import {Ajustes} from './Ajustes';
import {Laudos,useClientesParaAvisar} from '../Laudos';
import type {LaudoStatus} from '../domain/laudos.mjs';
import './estilo.css';

const TELAS=['Início','Propostas','Laudos','Licitações'] as const,ICONES={'Início':<IconeMoveAi/>,Propostas:<IconeDocumento/>,Laudos:<IconeCadastros/>,'Licitações':<IconeVendas/>};
export type Tela=typeof TELAS[number]|'Ajustes'|'Negócios';
export type Contexto={
 api:Api;dados:Dados;agora:number;ocupado:boolean;
 /** Faz a gravação, recarrega e mostra o resultado. Devolve se deu certo. */
 fazer:(acao:()=>Promise<unknown>,aviso:string)=>Promise<boolean>;
 /** O alvo é o negócio a abrir ou, em Laudos, a situação a filtrar. */
 abrir:(tela:Tela,alvo?:string)=>void;
 novaProposta:()=>void;
};

/** Módulo Vendas: licitações encontradas pelo radar, negócios em andamento e propostas comerciais. Não usa dados da Manutenção nem do Financeiro; a tabela de laudos é a mesma, separada pela marca `hotel`. */
export function Vendas({db,conta,telaInicial='Início'}:{db:SupabaseClient;conta:Conta;telaInicial?:Tela}){
 const api=useMemo(()=>criarApi(db),[db]);
 const [dados,setDados]=useState<Dados|null>(null),[agora,setAgora]=useState(Date.now),[erro,setErro]=useState(''),[aviso,setAviso]=useState(''),[ocupado,setOcupado]=useState(false),[erroCarga,setErroCarga]=useState('');
 const pedido=useRef(0);
 const [tela,setTela]=useNoHistorico<Tela>('vendas',telaInicial,'tela'),[alvo,setAlvo]=useState<string>(),[nova,setNova]=useState(0);
 // A falha de leitura fica separada dos avisos: continua à vista ao trocar de tela. Resposta antiga é ignorada.
 const tentar=useCallback(async()=>{const n=++pedido.current;try{const d=await api.carregar();if(n===pedido.current){setDados(d);setAgora(Date.now());setErroCarga('')}return true}catch(e){if(n===pedido.current)setErroCarga(e instanceof Error?e.message:'Não foi possível carregar.');return false}},[api]);
 useEffect(()=>{void tentar()},[tentar]);
 const buscando=!!dados?.buscas[0]&&!dados.buscas[0].concluida_em;
 useEffect(()=>{if(!buscando)return;const t=setInterval(()=>void tentar(),30000);return()=>clearInterval(t)},[buscando,tentar]);
 const fazer:Contexto['fazer']=async(acao,texto)=>{
  setOcupado(true);setErro('');setAviso('');
  try{await acao();setAviso(await tentar()?texto:texto+' A tela não foi atualizada; não repita a operação.');return true}
  catch(e){setErro(e instanceof Error?e.message:'Não foi possível salvar.');return false}
  finally{setOcupado(false)}
 };
 const abrir=(t:Tela,id?:string)=>{setTela(t);setAlvo(id);setAviso('');setErro('');window.scrollTo(0,0)};
 const novaProposta=()=>{abrir('Propostas');setNova(n=>n+1)};
 const paraAvisar=useClientesParaAvisar(db,tela);
 const contador:Partial<Record<Tela,number>>={'Laudos':paraAvisar,...(dados?{'Licitações':visiveis(dados.licitacoes,dados.ajustes,agora).filter(l=>l.situacao==='nova').length}:{})};
 const ctx=dados&&{api,dados,agora,ocupado,fazer,abrir,novaProposta};
 const entradas=[...TELAS.map(t=>({id:t,nome:t,icone:ICONES[t],contador:contador[t]})),...(tela==='Licitações'||tela==='Ajustes'?[{id:'Ajustes',nome:'Ajustes do radar',icone:<IconeAdministracao/>}]:[])];
 return <ModuloShell conta={conta} modulo="Vendas" rotulo="Menu de Vendas" titulo={tela==='Ajustes'?'Ajustes do radar':tela} entradas={entradas} atual={tela} abrir={t=>abrir(t as Tela)}>
  <Propostas db={db} visivel={tela==='Propostas'} nova={nova}/>{tela==='Laudos'&&<Laudos db={db} hotel={false} filtro={alvo as LaudoStatus|undefined}/>}<div className="vnd" hidden={tela==='Propostas'||tela==='Laudos'}>
   {erroCarga&&<Aviso erro texto={'Não foi possível '+(dados?'atualizar':'carregar')+' os dados de Vendas. '+erroCarga}><button type="button" className="leve" onClick={()=>{setErroCarga('');void tentar()}}>Tentar de novo</button></Aviso>}
   <Aviso erro texto={erro}/>
   <Aviso texto={aviso}/>
   {!ctx?!erroCarga&&<p role="status">Carregando…</p>:tela==='Início'?<Inicio ctx={ctx}/>:tela==='Licitações'?<Licitacoes ctx={ctx}/>:tela==='Negócios'?<Negocios key={alvo??''} ctx={ctx} aberto={alvo}/>:<Ajustes ctx={ctx}/>}
  </div></ModuloShell>;
}
