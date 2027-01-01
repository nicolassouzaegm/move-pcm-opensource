import {useCallback,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {useLocalDraft} from './useLocalDraft';
import {diaCivil} from './domain/calendario.mjs';
import {AprGuardadas,baixarApr} from './AprGuardadas';
import {alertasEquipe,AVISO,problemas,type Apr as Minuta,type Etapa} from './domain/apr.mjs';
import type {Classificado} from './domain/seguranca.mjs';

const etapa=():Etapa=>({id:crypto.randomUUID(),etapa:'',perigo:'',medidas:''});
const vazia=():Minuta=>({local:'',atividade:'',data:diaCivil(Date.now()),responsavel:'',emergencia:'',pessoas:[],outros:'',etapas:[etapa()],permissao:false,tipo:'',inicio:'',fim:'',autorizador:'',condicoes:''});
type Props={db:SupabaseClient;pessoas:{id:string;name:string;active:boolean}[];registros:Classificado[]};

export function Apr({db,pessoas,registros}:Props){
 const [m,setM]=useState<Minuta>(vazia),[erros,setErros]=useState<string[]>([]),[aviso,setAviso]=useState(''),[ocupado,setOcupado]=useState(false),[apagar,setApagar]=useState(false),[versao,setVersao]=useState(0);
 const restaurar=useCallback((v:Minuta)=>{if(v&&Array.isArray(v.etapas))setM({...vazia(),...v})},[]);
 const rascunho=useLocalDraft(db,'seguranca:apr',m,restaurar,false);
 if(!rascunho.ready)return rascunho.error?<p role="alert">Não foi possível abrir o rascunho deste aparelho.</p>:<p role="status">Carregando…</p>;
 const campo=<K extends keyof Minuta>(k:K,v:Minuta[K])=>{setM(x=>({...x,[k]:v}));setErros([]);setAviso('')};
 const mudar=(id:string,k:keyof Etapa,v:string)=>campo('etapas',m.etapas.map(e=>e.id===id?{...e,[k]:v}:e));
 const ativos=pessoas.filter(p=>p.active),alertas=alertasEquipe(m.pessoas,registros,ativos);
 const texto=(k:'local'|'atividade'|'responsavel'|'emergencia'|'tipo'|'autorizador',rotulo:string)=><label>{rotulo}<input value={m[k]} onChange={e=>campo(k,e.target.value)}/></label>;
 async function gerar(){
  const p=problemas(m,ativos);setErros(p);setAviso('');if(p.length)return;
  setOcupado(true);
  try{await baixarApr({apr:m,pessoas:ativos});setAviso('PDF gerado. Confira no local, colha as assinaturas e guarde a via assinada.')}
  catch{setAviso('Não foi possível gerar o PDF. Tente novamente.')}
  setOcupado(false);
 }
 async function guardar(){
  const p=problemas(m,ativos);setErros(p);setAviso('');if(p.length)return;
  setOcupado(true);
  const {error}=await db.rpc('pcm_save_apr',{p_content:{apr:m,pessoas:ativos.filter(x=>m.pessoas.includes(x.id)).map(({id,name,active})=>({id,name,active}))}});
  setAviso(!error?'APR guardada no sistema. A via assinada em papel continua sendo necessária.':error.code==='P0001'?error.message+'.':'Não foi possível guardar. Confira a conexão.');
  if(!error)setVersao(v=>v+1);
  setOcupado(false);
 }
 return <div className="apr">
  <p>{AVISO} O rascunho fica <b>somente neste aparelho</b> até você guardar no sistema ou salvar o PDF.</p>
  {rascunho.error&&<p role="alert">{rascunho.error}</p>}
  <div className="ferr-form">
   {texto('local','Cliente ou local')}{texto('atividade','Atividade')}
   <label>Data da atividade<input type="date" value={m.data} onChange={e=>campo('data',e.target.value)}/></label>
   {texto('responsavel','Responsável pela atividade')}{texto('emergencia','Contato e ponto de atendimento de emergência')}
  </div>
  <fieldset><legend>Quem vai executar</legend>
   <div className="apr-equipe">{ativos.map(p=><label key={p.id} className="plan-opcao"><input type="checkbox" checked={m.pessoas.includes(p.id)} onChange={e=>campo('pessoas',e.target.checked?[...m.pessoas,p.id]:m.pessoas.filter(x=>x!==p.id))}/>{p.name}</label>)}</div>
   <label className="apr-longo">Outros participantes (um por linha)<textarea rows={2} value={m.outros} onChange={e=>campo('outros',e.target.value)}/></label>
   {alertas.length>0&&<div className="plan-alerta" role="status"><p>Confira antes de liberar (não sai no PDF):</p><ul>{alertas.map(a=><li key={a}>{a}</li>)}</ul></div>}
  </fieldset>
  {m.etapas.map((e,i)=><fieldset key={e.id}><legend>Etapa {i+1}</legend>
   {([['etapa','O que será feito'],['perigo','Perigo e consequência'],['medidas','Medidas de controle e EPI']] as const).map(([k,r])=><label key={k} className="apr-longo">{r}<textarea rows={2} value={e[k]} onChange={x=>mudar(e.id,k,x.target.value)}/></label>)}
   {m.etapas.length>1&&<button type="button" className="secondary-action" onClick={()=>campo('etapas',m.etapas.filter(x=>x.id!==e.id))}>Remover etapa</button>}
  </fieldset>)}
  <button type="button" className="secondary-action" onClick={()=>campo('etapas',[...m.etapas,etapa()])}>Incluir etapa</button>
  <label className="plan-opcao"><input type="checkbox" checked={m.permissao} onChange={e=>campo('permissao',e.target.checked)}/>Incluir permissão de trabalho</label>
  {m.permissao&&<fieldset><legend>Permissão de trabalho</legend>
   <div className="ferr-form">
    {texto('tipo','Tipo de trabalho')}
    <label>Início<input type="time" value={m.inicio} onChange={e=>campo('inicio',e.target.value)}/></label>
    <label>Fim<input type="time" value={m.fim} onChange={e=>campo('fim',e.target.value)}/></label>
    {texto('autorizador','Quem autoriza')}
   </div>
   <label className="apr-longo">Condições a conferir antes de começar (uma por linha)<textarea rows={4} value={m.condicoes} onChange={e=>campo('condicoes',e.target.value)}/></label>
  </fieldset>}
  {!!erros.length&&<div role="alert"><p>Corrija antes de gerar:</p><ul>{erros.map(e=><li key={e}>{e}</li>)}</ul></div>}
  {aviso&&<p role="status">{aviso}</p>}
  <div className="plan-botoes">
   <button type="button" disabled={ocupado} onClick={()=>void gerar()}>Salvar APR em PDF</button>
   <button type="button" disabled={ocupado} onClick={()=>void guardar()}>Guardar no sistema</button>
   <button type="button" className="danger" disabled={ocupado} onClick={()=>setApagar(true)}>Nova APR</button>
  </div>
  {apagar&&<div role="alert"><p>Começar outra APR apaga o rascunho deste aparelho.</p><div className="plan-botoes"><button type="button" className="danger" onClick={()=>{setM(vazia());setApagar(false);setErros([]);setAviso('')}}>Apagar e começar</button><button type="button" onClick={()=>setApagar(false)}>Cancelar</button></div></div>}
  <AprGuardadas db={db} versao={versao}/>
 </div>;
}
