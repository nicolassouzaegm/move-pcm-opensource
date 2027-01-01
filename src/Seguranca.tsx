import {useNoHistorico} from './voltar';
import {Filtros,filtrosAtivos} from './ui/Filtros';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {todas} from './Calendario';
import {diaCivil} from './domain/calendario.mjs';
import {classificar,dossie,filtrar,porConfirmar,SITUACOES,TIPOS,type Classificado,type Registro,type Situacao,type Tipo} from './domain/seguranca.mjs';
import {Ocorrencias} from './Ocorrencias';
import {Apr} from './Apr';
import {enviarAnexo,lerAnexos,VerAnexos,type Anexo} from './AnexosSeguranca';
import {documentName} from './domain/nome-arquivo.mjs';
import './calendario.css';

const br=(d:string)=>d.split('-').reverse().join('/');
type Dados={registros:Registro[];pessoas:{id:string;name:string;active:boolean}[]};

async function carregar(db:SupabaseClient):Promise<Dados>{
 const [registros,pessoas]=await Promise.all([
  todas((a,b)=>db.from('safety_records').select('id,profile_id,kind,title,issued_on,expires_on,reference,note,acknowledged_at,voided_at,void_reason').order('id').range(a,b)),
  todas((a,b)=>db.from('profiles').select('id,name,active').order('name').order('id').range(a,b)),
 ]);
 return {registros,pessoas};
}
const motivo=(e:{message?:string;code?:string})=>e.code==='23514'?'Confira as datas, a descrição e o motivo.':e.code==='P0001'?e.message!+'.':'Não foi possível gravar. Confira a conexão e tente de novo.';

export function Seguranca({db,entregarEpi}:{db:SupabaseClient;entregarEpi:()=>void}){
 const hoje=diaCivil(Date.now());
 const [dados,setDados]=useState<Dados|null>(null),[falha,setFalha]=useState(false),[tentativa,setTentativa]=useState(0);
 const [apr,setApr]=useState(false);
 const [pessoa,setPessoa]=useNoHistorico('seguranca-pessoa',''),[tipo,setTipo]=useNoHistorico('seguranca-tipo',''),[situacao,setSituacao]=useNoHistorico('seguranca-situacao',''),[aviso,setAviso]=useState(''),[ocupado,setOcupado]=useState(false);
 const pedido=useRef(0);
 const [anexos,setAnexos]=useState<Anexo[]|'falha'|null>(null);
 const relerAnexos=()=>lerAnexos(db).then(setAnexos,()=>setAnexos('falha'));
 useEffect(()=>{void relerAnexos()},[db,tentativa]);
 const ler=()=>{const n=++pedido.current;setFalha(false);return carregar(db).then(d=>{if(n===pedido.current)setDados(d)},()=>{if(n===pedido.current){setDados(null);setFalha(true)}})};
 useEffect(()=>{void ler()},[db,tentativa]);
 if(falha)return <section className="panel"><p role="alert">Não foi possível consultar os registros de segurança.</p><button type="button" onClick={()=>setTentativa(n=>n+1)}>Tentar novamente</button></section>;
 if(!dados)return <p role="status">Carregando…</p>;
 const nomes=new Map(dados.pessoas.map(p=>[p.id,p.name]));
 // Quem saiu da equipe continua no histórico, mas não gera cobrança de vencimento.
 const ativos=new Set(dados.pessoas.filter(p=>p.active).map(p=>p.id));
 const todos=classificar(dados.registros,hoje);
 const daEquipe=todos.filter(r=>ativos.has(r.profile_id)||pessoa===r.profile_id);
 const lista=filtrar(daEquipe,{pessoa,tipo,situacao},nomes);
 const contar=(s:string)=>filtrar(daEquipe,{pessoa,tipo,situacao:s},nomes).length;
 const gravar=async(funcao:string,args:Record<string,unknown>,feito:string)=>{
  setOcupado(true);
  const {error}=await db.rpc(funcao,args);
  setAviso(error?motivo(error):feito);await ler();setOcupado(false);return !error;
 };
 const lancar=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const form=e.currentTarget,d=new FormData(form),texto=(n:string)=>String(d.get(n)??'').trim();
  if(await gravar('pcm_add_safety_record',{p_profile:texto('profile'),p_kind:texto('kind'),p_title:texto('title'),p_issued:texto('issued'),p_expires:texto('expires')||null,p_reference:texto('reference'),p_note:texto('note')},'Registro lançado.'))form.reset();
 };
 const anexar=async(r:Classificado,arquivo:File)=>{
  setOcupado(true);setAviso('Enviando o anexo…');
  try{await enviarAnexo(db,r.id,arquivo);setAviso('Anexo guardado.')}catch(e){setAviso((e as Error).message)}
  await relerAnexos();setOcupado(false);
 };
 const anular=(r:Classificado)=>{const m=window.prompt('Motivo para anular "'+r.title+'" (o registro continua no histórico):')?.trim();if(m)void gravar('pcm_void_safety_record',{p_id:r.id,p_reason:m},'Registro anulado.')};
 const baixar=()=>{
  const url=URL.createObjectURL(new Blob([dossie(lista,nomes)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
  a.href=url;a.download=pessoa?'dossie-seguranca.csv':'seguranca-do-trabalho.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 // A ficha de EPI sai com todas as entregas da pessoa, sem depender dos filtros.
 const emitirFicha=async()=>{
  if(!pessoa)return;
  setOcupado(true);setAviso('');
  try{
   const {baixarFichaEpi}=await import('./fichaPdf');
   await baixarFichaEpi(db,pessoa,nome=>documentName('Ficha de EPI',nome,hoje));
   setAviso('Ficha gerada.');
  }catch(e){setAviso((e as Error).message==='Nenhuma entrega de EPI registrada.'?(e as Error).message:'Não foi possível gerar a ficha. Tente novamente.')}
  setOcupado(false);
 };
 return <div className="calendario planejamento ferramentas">
  {aviso&&<p role="status">{aviso}</p>}
  {anexos==='falha'&&<p role="alert">Não foi possível consultar os anexos.</p>}
  <div className="list-tools"><button type="button" className="secondary-action" onClick={entregarEpi}>Entregar EPI para assinatura</button></div>
  <p className="muted">EPI é entregue por este botão: a pessoa recebe o aviso no acesso dela e assina.</p>
  <details className="cal-dia"><summary>+ Lançar registro</summary><form className="ferr-form" onSubmit={lancar}>
   <label>Pessoa<select name="profile" required defaultValue=""><option value="">Escolha</option>{dados.pessoas.filter(p=>p.active).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   <label>Tipo<select name="kind">{Object.entries(TIPOS).filter(([v])=>v!=='epi').map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
   <label>Descrição<input name="title" required maxLength={120} placeholder="Ex.: NR-35, ASO periódico"/></label>
   <label>Data<input type="date" name="issued" required max={hoje}/></label>
   <label>Validade (se houver)<input type="date" name="expires"/></label>
   <label>CA, certificado ou documento<input name="reference" maxLength={80}/></label>
   <label>Observação<input name="note" maxLength={500}/></label>
   <button type="submit" disabled={ocupado}>Lançar</button>
  </form><p className="muted">Do ASO, informe só a data e a validade: não escreva resultado nem dado de saúde.</p></details>
  <details className="cal-dia" onToggle={e=>{if(e.currentTarget.open)setApr(true)}}><summary>+ APR e permissão de trabalho (PDF)</summary>{apr&&<Apr db={db} pessoas={dados.pessoas} registros={todos}/>}</details>
  <Filtros ativos={filtrosAtivos(pessoa,tipo)} limpar={()=>{setPessoa('');setTipo('')}}>
   <select aria-label="Filtrar por pessoa" value={pessoa} onChange={e=>setPessoa(e.target.value)}><option value="">Toda a equipe ativa</option>{dados.pessoas.filter(p=>p.active||todos.some(r=>r.profile_id===p.id)).map(p=><option key={p.id} value={p.id}>{p.name}{!p.active&&' (inativa)'}</option>)}</select>
   <select aria-label="Filtrar por tipo" value={tipo} onChange={e=>setTipo(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(TIPOS).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select>
  </Filtros>
  <div className="list-tools">
   <button type="button" className="secondary-action" disabled={!lista.length} onClick={baixar}>Baixar planilha (CSV)</button>
   <button type="button" className="secondary-action" disabled={!pessoa||ocupado} onClick={()=>void emitirFicha()}>Ficha de EPI (PDF)</button>
  </div>
  <div className="fec-cartoes" role="group" aria-label="Situação">{([['','Todos'],['vencido','Vencidos'],['vencendo','Vencem em 30 dias'],['confirmar','Sem confirmação'],['valido','Em dia']] as const).map(([s,n])=><button key={s} type="button" className="secondary-action" aria-pressed={situacao===s} onClick={()=>setSituacao(s)}><span>{n}</span><strong>{contar(s)}</strong></button>)}</div>
  {lista.map(r=><section key={r.id} className="cal-dia" aria-label={r.title+' — '+(nomes.get(r.profile_id)??'')}>
   <h4>{r.title} <small>{TIPOS[r.kind as Tipo]}</small></h4>
   <p>{nomes.get(r.profile_id)??'Pessoa não identificada'} · {br(r.issued_on)}{r.expires_on&&' · válido até '+br(r.expires_on)}{r.reference&&' · '+r.reference}</p>
   <p className={r.situacao==='vencido'||r.situacao==='vencendo'?'plan-alerta':'muted'}>{SITUACOES[r.situacao as Situacao]}{r.void_reason&&': '+r.void_reason}{porConfirmar(r)?' · a pessoa ainda não confirmou':r.acknowledged_at?' · confirmado pela pessoa':''}</p>
   {r.note&&<p className="muted">{r.note}</p>}
   {Array.isArray(anexos)&&<VerAnexos db={db} anexos={anexos.filter(a=>a.record_id===r.id)}/>}
   {Array.isArray(anexos)&&!r.voided_at&&<label>Anexar certificado ou ASO (PDF ou foto)<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={ocupado} onChange={e=>{const a=e.target.files?.[0];e.target.value='';if(a)void anexar(r,a)}}/></label>}
   {!r.voided_at&&<button type="button" className="secondary-action" disabled={ocupado} onClick={()=>anular(r)}>Anular</button>}
  </section>)}
  {!lista.length&&<section className="panel">{dados.registros.length?'Nenhum registro com este filtro.':'Nenhum registro lançado.'}</section>}
  <Ocorrencias db={db} gestor nomes={nomes}/>
  <p className="muted cal-nota">Registro errado é anulado com motivo, nunca apagado. Renovação é um novo lançamento com a mesma descrição. A APR e a permissão saem em PDF para assinar; a via assinada continua valendo. O anexo fica visível à gestão e à própria pessoa e não é apagado.</p>
 </div>;
}
