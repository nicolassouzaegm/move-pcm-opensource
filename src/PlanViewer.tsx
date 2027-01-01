import {useCamada} from './voltar';
import React,{Fragment,useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Logo} from './Logo';
import {byCode} from './domain/plan-import.mjs';
import {frequencyName,savePlan,FREQUENCIES} from './ExcelImport';

type Use={plan_version_id:string;equipment:{name:string;asset_code:string|null}|null};
type Activity={code:string;subsystem:string;description:string;interval_months:number;acceptance_criteria:string};

const toActivity=(i:any):Activity=>({code:i.code,subsystem:i.subsystem??'',description:i.description,interval_months:i.interval_months,acceptance_criteria:i.acceptance_criteria??''});
const tone=(n:number)=>'freq f'+([1,2,3,4,6,12].includes(n)?n:24);

// Edição em tabela, uma linha por vez. Cada gravação cria uma nova versão do plano e mantém o cronograma dos equipamentos.
function PlanTable({db,plan,list,editable,onSaved}:{db:SupabaseClient;plan:any;list:Activity[];editable:boolean;onSaved:(id:string,equipment:number)=>Promise<void>}){
 const [draft,D]=useState<{row:number;value:Activity}|null>(null),[busy,B]=useState(false),[error,E]=useState('');
 const groups=[...new Set(list.map(r=>r.subsystem).filter(Boolean))];
 const set=(change:Partial<Activity>)=>D(d=>d&&{...d,value:{...d.value,...change}});
 function nextCode(){const used=new Set(list.map(r=>r.code));let n=Math.max(0,...list.map(r=>parseInt(r.code,10)||0))+1;while(used.has(String(n)))n++;return String(n)}
 async function persist(rows:Activity[],question:string){
  B(true);E('');
  try{const saved=await savePlan(db,plan.type_id,plan.title,'Editado no sistema',rows,question);if(saved){D(null);await onSaved(saved.plan,saved.equipment)}}
  catch(e){E(e instanceof Error?e.message:'Não foi possível salvar.')}finally{B(false)}
 }
 async function save(){
  if(!draft||busy)return;
  const value={...draft.value,code:draft.value.code.trim(),description:draft.value.description.trim(),subsystem:draft.value.subsystem.trim(),acceptance_criteria:draft.value.acceptance_criteria.trim()};
  if(!value.description){E('Escreva a atividade.');return}
  if(!value.code)value.code=nextCode();
  if(list.some((r,n)=>n!==draft.row&&r.code===value.code)){E('Já existe o item '+value.code+' neste plano.');return}
  await persist(draft.row<0?[...list,value]:list.map((r,n)=>n===draft.row?value:r),'Salvar a atividade '+value.code+'? Vale para todos os equipamentos desta categoria.');
 }
 const remove=(n:number)=>persist(list.filter((_,i)=>i!==n),'Excluir a atividade '+list[n].code+' — '+list[n].description+'? Deixa de ser exigida dos equipamentos desta categoria.');
 const keys=(e:React.KeyboardEvent)=>{if(e.key==='Enter'&&(e.target as HTMLElement).tagName!=='BUTTON'){e.preventDefault();void save()}if(e.key==='Escape')D(null)};
 const editor=(v:Activity)=><tr className="act-edit" key="edit" onKeyDown={keys}>
  <td data-label="Item"><input className="cell" aria-label="Item" value={v.code} maxLength={20} onChange={e=>set({code:e.target.value})}/></td>
  <td data-label="Subsistema"><input className="cell" aria-label="Subsistema" list="plan-groups" placeholder="Subsistema" value={v.subsystem} onChange={e=>set({subsystem:e.target.value})}/></td>
  <td data-label="Atividade"><input className="cell" autoFocus aria-label="Atividade" placeholder="Escreva a atividade" value={v.description} onChange={e=>set({description:e.target.value})}/></td>
  <td data-label="Frequência"><select className="cell" aria-label="Frequência" value={v.interval_months} onChange={e=>set({interval_months:Number(e.target.value)})}>{FREQUENCIES.some(f=>f[0]===v.interval_months)?null:<option value={v.interval_months}>{frequencyName(v.interval_months)}</option>}{FREQUENCIES.map(([n,l])=><option key={n} value={n}>{l}</option>)}</select></td>
  <td data-label="Critério"><input className="cell" aria-label="Critério" placeholder="Critério" value={v.acceptance_criteria} onChange={e=>set({acceptance_criteria:e.target.value})}/></td>
  <td className="act-buttons"><button type="button" disabled={busy} onClick={()=>void save()}>Salvar</button><button type="button" disabled={busy} onClick={()=>{D(null);E('')}}>Cancelar</button></td></tr>;
 return <div className="plan-activities"><datalist id="plan-groups">{groups.map(g=><option key={g} value={g}/>)}</datalist>
  {error&&<p role="alert">{error}</p>}
  <table className="slim-table act-table"><colgroup><col style={{width:'56px'}}/><col style={{width:'16%'}}/><col/><col style={{width:'130px'}}/><col style={{width:'18%'}}/>{editable&&<col style={{width:'150px'}}/>}</colgroup>
   <thead><tr><th>Item</th><th>Subsistema</th><th>Atividade</th><th>Frequência</th><th>Critério</th>{editable&&<th></th>}</tr></thead>
   <tbody>{list.map((r,n)=>draft?.row===n?editor(draft.value):<tr key={r.code}><td data-label="Item">{r.code}</td><td data-label="Subsistema">{r.subsystem}</td><td data-label="Atividade">{r.description}</td><td data-label="Frequência">{frequencyName(r.interval_months)}</td><td data-label="Critério">{r.acceptance_criteria}</td>
    {editable&&<td className="act-buttons"><button type="button" disabled={!!draft||busy} onClick={()=>{E('');D({row:n,value:{...r}})}}>Editar</button><button type="button" disabled={!!draft||busy} onClick={()=>void remove(n)}>Excluir</button></td>}</tr>)}
   {draft&&draft.row<0&&editor(draft.value)}</tbody></table>
  {editable&&<p className="plan-actions"><button type="button" disabled={!!draft||busy} onClick={()=>{E('');D({row:-1,value:{code:nextCode(),subsystem:list[list.length-1]?.subsystem??'',description:'',interval_months:1,acceptance_criteria:''}})}}>+ Nova atividade</button></p>}
 </div>;
}

const equipmentName=(nome:string,titulo:string)=>nome==='Categoria não informada'?titulo:nome
function PlanReport({plan,category,list,onClose,usos}:{usos:Use[];plan:any;category:string;list:Activity[];onClose:()=>void}){
 useCamada(true,onClose);
 const [indice,selecionar]=useState(0)
 const equipamento=usos[indice]?.equipment
 const tituloPlano=equipmentName(equipamento?.name||category,plan.title)
 const [arquivo,setArquivo]=useState<File>(),[erro,setErro]=useState('')
 useEffect(()=>{
  let ativo=true
  const nome='Move Gestão - PM - '+tituloPlano.replace(/[\\/:*?"<>|]/g,'-')
  const titulo=document.title
  document.title=nome
  async function gerar(){
   const {prepararPdf,papelTimbrado}=await import('./osPdf')
   const {pdfMake,logo}=await prepararPdf()
   const blob=await pdfMake.createPdf({...papelTimbrado(logo,nome,'Plano de manutenção'),content:[
    {text:'PLANO DE MANUTENÇÃO PREVENTIVA',bold:true,fontSize:16},
    {text:tituloPlano+' · '+plan.title+' · Versão '+plan.version,margin:[0,6,0,8]},
    {text:list.length+(list.length===1?' atividade · ':' atividades · ')+new Date().toLocaleDateString('pt-BR'),margin:[0,0,0,12]},
    {layout:'lightHorizontalLines',table:{headerRows:1,widths:[36,'*',83,115],body:[
     ['Item','Atividade','Frequência','Critério de aceitação'].map(text=>({text,bold:true})),
     ...list.map(r=>[r.code,(r.subsystem?r.subsystem+' — ':'')+r.description,frequencyName(r.interval_months),r.acceptance_criteria||'—'])
    ]}}
   ]}).getBlob()
   if(ativo)setArquivo(new File([blob],nome+'.pdf',{type:'application/pdf'}))
  }
  void gerar().catch(()=>ativo&&setErro('Falha ao preparar o PDF. Use a impressão.'))
  return ()=>{ativo=false;document.title=titulo}
 },[plan.id,tituloPlano,indice])
 function baixar(){
  if(!arquivo)return
  const a=document.createElement('a'),url=URL.createObjectURL(arquivo)
  a.href=url;a.download=arquivo.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)
 }
 const counts=[...new Set(list.map(i=>i.interval_months))].sort((a,b)=>a-b);
 return createPortal(<div className="pcm-os-layer" role="dialog" aria-modal="true" aria-label="Plano de manutenção"><div className="pcm-os-toolbar"><button type="button" onClick={onClose}>Fechar</button>
 {usos.length>1&&<select aria-label="Equipamento do plano" value={indice} onChange={e=>{selecionar(Number(e.target.value));setArquivo(undefined);setErro('')}}>{usos.map(({equipment:e},i)=><option key={i} value={i}>{e?.name} {e?.asset_code}</option>)}</select>}<button type="button" onClick={()=>window.print()}>Imprimir</button>
 <button disabled={!arquivo} onClick={baixar}>{arquivo?'Salvar PDF':'Preparando PDF…'}</button>
 {arquivo&&navigator.canShare?.({files:[arquivo]})&&<button onClick={()=>navigator.share({files:[arquivo],title:arquivo.name}).catch(e=>{if(e.name!=='AbortError')setErro('Não foi possível compartilhar. Salve o PDF para enviar.')})}>Compartilhar PDF</button>}
 {erro&&<small role="alert">{erro}</small>}</div>
  <article className="pcm-os-print prev-report"><header className="os-head"><div><Logo print/><h1>PLANO DE MANUTENÇÃO PREVENTIVA</h1><p>{plan.title}</p></div><div className="os-head-right"><strong>{tituloPlano}</strong><small>Versão {plan.version} · emitido em {new Date().toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})}</small></div></header>
  <div className="prev-totals plan-totals"><div><b>{list.length}</b><small>Atividades</small></div>{counts.map(n=><div key={n} className={tone(n)}><b>{list.filter(i=>i.interval_months===n).length}</b><small>{frequencyName(n)}</small></div>)}</div>
  <table><colgroup><col style={{width:'8%'}}/><col style={{width:'50%'}}/><col style={{width:'18%'}}/><col style={{width:'24%'}}/></colgroup><thead><tr><th>Item</th><th>Atividade</th><th>Frequência</th><th>Critério de aceitação</th></tr></thead>
  <tbody>{list.map((r,n)=><Fragment key={r.code}>{r.subsystem&&r.subsystem!==list[n-1]?.subsystem&&<tr className="prev-group"><th colSpan={4}>{r.subsystem}</th></tr>}<tr><td>{r.code}</td><td>{r.description}</td><td><span className={'prev-tag '+tone(r.interval_months)}>{frequencyName(r.interval_months)}</span></td><td>{r.acceptance_criteria||'—'}</td></tr></Fragment>)}</tbody></table>
  <footer>Acme Elevadores · MOVE GESTÃO</footer></article></div>,document.body);
}

export function PlanViewer({db,plans,items,categories,open,onOpen,onSaved}:{onSaved:(id:string,equipment:number)=>Promise<void>;db:SupabaseClient;plans:any[];items:any[];categories:{id:string;name:string}[];open:string;onOpen:(id:string)=>void}){
 const [printing,P]=useState('');
 const [uses,U]=useState<Use[]>([]),[error,E]=useState('');
 useEffect(()=>{let live=true;void db.from('maintenance_cycles').select('plan_version_id,equipment(name,asset_code)').is('ended_at',null).then(r=>{if(!live)return;if(r.error)E(r.error.message);else U((r.data??[]) as unknown as Use[])});return()=>{live=false}},[db,plans]);
 const category=(id:string)=>categories.find(c=>c.id===id)?.name??'Categoria não informada';
 const usedBy=(id:string)=>uses.filter(u=>u.plan_version_id===id);
 const state=(p:any)=>usedBy(p.id).length?'Em uso em '+usedBy(p.id).length+' equipamento(s)':p.status==='draft'?'Rascunho — ainda não está em uso':'Publicado — sem equipamento usando';
 const ordered=[...plans].sort((a,b)=>category(a.type_id).localeCompare(category(b.type_id))||b.version-a.version);
 // O plano vigente de cada categoria é o publicado mais novo; o restante é histórico.
 const current=new Set(categories.map(c=>ordered.find(p=>p.type_id===c.id&&p.status==='published')?.id));
 const activities=(id:string)=>items.filter(i=>i.plan_version_id===id).sort((a,b)=>byCode(a.code,b.code)).map(toActivity);
 async function use(p:any){E('');try{const saved=await savePlan(db,p.type_id,p.title,'Editado no sistema',activities(p.id));if(saved)await onSaved(saved.plan,saved.equipment)}catch(e){E(e instanceof Error?e.message:'Não foi possível salvar.')}}
 const row=(p:any)=>{const list=activities(p.id),shown=open===p.id;const counts=[...new Set(list.map(i=>i.interval_months))].sort((a,b)=>a-b);
  return <Fragment key={p.id}><tr className={shown?'plan-open':''}><td data-label="Categoria">{category(p.type_id)}</td><td data-label="Plano"><strong>{p.title}</strong> <small>v{p.version}</small></td><td data-label="Atividades">{list.length} <small>({counts.map(n=>list.filter(i=>i.interval_months===n).length+' '+frequencyName(n).toLowerCase()).join(', ')})</small></td><td data-label="Uso">{state(p)}</td>
    <td className="plan-buttons"><button type="button" aria-expanded={shown} onClick={()=>onOpen(shown?'':p.id)}>{shown?'Fechar':current.has(p.id)?'Abrir e editar':'Abrir'}</button><button type="button" onClick={()=>P(p.id)}>Imprimir ou compartilhar</button></td></tr>
   {shown&&<tr className="plan-detail"><td colSpan={5}><p><small>Origem: {p.source_reference||'Digitado no sistema'} · incluído em {new Date(p.created_at).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})}</small></p>
    <PlanTable key={p.id} db={db} plan={p} list={list} editable={current.has(p.id)} onSaved={onSaved}/>
    {usedBy(p.id).length>0&&<details><summary>Equipamentos que usam este plano</summary>{usedBy(p.id).map((u,n)=><p key={n}>{u.equipment?.name} {u.equipment?.asset_code??''}</p>)}</details>}
    {!current.has(p.id)&&p.status==='draft'&&<button type="button" onClick={()=>void use(p)}>Usar este plano</button>}</td></tr>}
  </Fragment>};
 const table=(list:any[])=><table className="slim-table plan-table"><thead><tr><th>Categoria</th><th>Plano</th><th>Atividades</th><th>Uso</th><th></th></tr></thead><tbody>{list.map(row)}</tbody></table>;
 const old=ordered.filter(p=>!current.has(p.id)),now=ordered.filter(p=>current.has(p.id)),report=plans.find(p=>p.id===printing);
 return <section><h3>Planos cadastrados</h3>{error&&<p role="alert">{error}</p>}
  {now.length>0&&table(now)}{old.length>0&&<details open={old.some(p=>p.id===open)||undefined}><summary>Rascunhos e versões anteriores ({old.length})</summary>{table(old)}</details>}
  {!plans.length&&<p>Nenhum plano cadastrado.</p>}
  {report&&<PlanReport key={report.id} usos={usedBy(report.id)} plan={report} category={category(report.type_id)} list={activities(report.id)} onClose={()=>P('')}/>}
 </section>
}
