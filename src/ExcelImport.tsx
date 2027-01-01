import React,{useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import readXlsxFile,{readSheetNames} from 'read-excel-file';
import {parsePlan,parseDelimited,type PlanItem} from './domain/plan-import.mjs';

// O mesmo modelo aparece na tela e no arquivo baixado.
const MODEL_ROWS=[['Item','Subsistema','Atividade','Frequência','Critério de aceitação'],['1','Portas','Verificar o funcionamento das portas','Mensal','Sem falhas'],['2','Freio','Testar o freio de segurança','Trimestral','Atuação imediata'],['3','Estrutura','Reapertar fixações da torre','Semestral','Sem folgas']];
const MODEL='\uFEFF'+MODEL_ROWS.map(r=>r.join(';')).join('\r\n')+'\r\n';
export const FREQUENCIES:[number,string][]=[[1,'Mensal'],[2,'Bimestral'],[3,'Trimestral'],[4,'Quadrimestral'],[6,'Semestral'],[12,'Anual'],[24,'A cada 2 anos']];
export const frequencyName=(n:number)=>FREQUENCIES.find(f=>f[0]===n)?.[1]??'A cada '+n+' meses';
type Found={name:string;items:PlanItem[];hasHeader:boolean;columns:string[]};

export async function savePlan(db:SupabaseClient,type:string,title:string,source:string,rows:(Partial<PlanItem>&{description?:string})[],question?:string):Promise<{plan:string;equipment:number}|null>{
 if(!rows.some(r=>r.interval_months===1))throw Error('O plano precisa de ao menos uma atividade mensal: a preventiva é cumprida todo mês.');
 if(!window.confirm(question??'Salvar e aplicar este plano? Os equipamentos desta categoria passam a seguir este plano, cada um no seu próprio cronograma. Quem já fez a preventiva do mês começa no mês que vem.'))return null;
 const r=await db.rpc('pcm_save_plan',{p_type:type,p_title:title.trim(),p_source:source,p_items:rows.map(({code,subsystem,description,interval_months,acceptance_criteria})=>({code,subsystem,description,interval_months,acceptance_criteria}))});
 if(r.error)throw Error(r.error.message);
 return r.data as {plan:string;equipment:number};
}

export function ExcelImport({db,categories,onImported}:{db:SupabaseClient;categories:{id:string;name:string}[];onImported:(id:string,equipment:number)=>Promise<void>}){
 const [category,C]=useState(''),[sheets,H]=useState<Found[]>([]),[sheet,V]=useState(0),[rows,R]=useState<PlanItem[]>([]),[title,T]=useState(''),[source,S]=useState(''),[pasted,P]=useState(''),[error,E]=useState(''),[busy,B]=useState(false);
 function clear(){H([]);R([]);E('')}
 function show(list:Found[],name:string){
  const good=list.filter(x=>x.items.length);
  if(!good.length)throw Error('Não encontrei atividades. Confira se há uma linha para cada atividade ou copie as células e cole no campo abaixo.');
  // Começa pela aba com cabeçalho e mais atividades.
  good.sort((a,b)=>Number(b.hasHeader)-Number(a.hasHeader)||b.items.length-a.items.length);
  H(good);V(0);R(good[0].items);S(name);T(name.replace(/\.(xlsx|csv|txt)$/i,''));
 }
 async function read(file:File){clear();B(true);try{
  if(file.size>5*1024*1024)throw Error('O arquivo passa de 5 MB.');
  const name=file.name.toLowerCase();
  if(name.endsWith('.xlsx')){
   const names=await readSheetNames(file),list:Found[]=[];
   for(const n of names.slice(0,20))list.push({name:n,...parsePlan(await readXlsxFile(file,{sheet:n}) as unknown[][])});
   show(list,file.name);
  }else if(name.endsWith('.csv')||name.endsWith('.txt')){
   const buffer=await file.arrayBuffer();let content=new TextDecoder('utf-8').decode(buffer);
   if(content.includes('\uFFFD'))content=new TextDecoder('windows-1252').decode(buffer);
   show([{name:file.name,...parsePlan(parseDelimited(content))}],file.name);
  }else throw Error('Este formato não pode ser lido. Abra o arquivo, selecione as células, copie e cole no campo abaixo. No Excel, também dá para salvar como .xlsx.');
 }catch(e){E(e instanceof Error?e.message:'Não foi possível ler o arquivo.')}finally{B(false)}}
 function readPasted(){clear();try{show([{name:'Texto colado',...parsePlan(parseDelimited(pasted))}],'Plano colado')}catch(e){E(e instanceof Error?e.message:'Não foi possível ler o texto.')}}
 function model(){const url=URL.createObjectURL(new Blob([MODEL],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='modelo-plano-manutencao.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 const edit=(i:number,change:Partial<PlanItem>)=>R(list=>list.map((x,n)=>n===i?{...x,...change,warning:''}:x));
 async function save(){if(busy||!category||!title.trim()||!rows.length)return;B(true);E('');try{
  const saved=await savePlan(db,category,title,source,rows);if(!saved)return;
  clear();P('');await onImported(saved.plan,saved.equipment);
 }catch(e){E(e instanceof Error?e.message:'Falha na importação.')}finally{B(false)}}
 const warnings=rows.filter(r=>r.warning).length;
 return <section className="plan-import"><h3>Incluir plano de manutenção</h3>
  <div className="plan-steps"><label>1. Categoria do equipamento<select value={category} onChange={e=>C(e.target.value)}><option value="">Selecione a categoria</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
  <label>2. Envie a planilha (Excel .xlsx ou CSV)<input type="file" accept=".xlsx,.xls,.csv,.txt,.pdf,.docx" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void read(f);e.target.value=''}}/></label></div>
  <div className="plan-model"><p><strong>Modelo da planilha</strong> <button type="button" onClick={model}>Baixar modelo</button></p>
   <div className="plan-scroll" tabIndex={0} role="region" aria-label="Atividades do plano"><table className="slim-table"><thead><tr>{MODEL_ROWS[0].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{MODEL_ROWS.slice(1).map(r=><tr key={r[0]}>{r.map((v,n)=><td key={n}>{v}</td>)}</tr>)}</tbody></table></div>
   <small>Uma atividade por linha. Só a coluna Atividade é obrigatória. Frequência: Mensal, Bimestral, Trimestral, Quadrimestral, Semestral ou Anual. O plano precisa ter ao menos uma atividade mensal.</small></div>
  <label>ou copie as células e cole aqui<textarea rows={2} value={pasted} onChange={e=>P(e.target.value)} placeholder={'Uma atividade por linha. Se tiver frequência, copie as colunas junto.'}/></label>
  <p className="plan-actions"><button type="button" disabled={busy||!pasted.trim()} onClick={readPasted}>Ler o que colei</button></p>
  {busy&&<p>Aguarde…</p>}{error&&<p role="alert">{error}</p>}
  {rows.length>0&&<><h4>3. Confira antes de salvar</h4>
   {sheets.length>1&&<label>Aba da planilha<select value={sheet} onChange={e=>{const n=Number(e.target.value);V(n);R(sheets[n].items)}}>{sheets.map((s,n)=><option key={s.name} value={n}>{s.name} ({s.items.length} atividades)</option>)}</select></label>}
   <p>{rows.length} atividades. {sheets[sheet]?.hasHeader?'Colunas reconhecidas: '+sheets[sheet].columns.join(', ')+'.':'Não encontrei uma linha de cabeçalho: confira cada linha.'}</p>
   {warnings>0&&<p role="status">{warnings} linha(s) marcada(s) em amarelo para conferir a frequência.</p>}
   <label>Nome do plano<input value={title} onChange={e=>T(e.target.value)}/></label>
   <div className="plan-preview">{rows.map((r,i)=><div key={r.code} className={'plan-row'+(r.warning?' plan-warn':'')}><b>{r.code}</b><input aria-label={'Atividade '+r.code} value={r.description} onChange={e=>edit(i,{description:e.target.value})}/><select aria-label={'Frequência '+r.code} value={r.interval_months} onChange={e=>edit(i,{interval_months:Number(e.target.value)})}>{FREQUENCIES.some(f=>f[0]===r.interval_months)?null:<option value={r.interval_months}>{frequencyName(r.interval_months)}</option>}{FREQUENCIES.map(([n,l])=><option key={n} value={n}>{l}</option>)}</select><button type="button" aria-label={'Remover '+r.code} onClick={()=>R(list=>list.filter((_,n)=>n!==i))}>✕</button><small>{[r.subsystem,r.acceptance_criteria&&'Critério: '+r.acceptance_criteria,r.warning].filter(Boolean).join(' · ')}</small></div>)}</div>
   <p className="plan-actions"><button type="button" disabled={busy||!category||!title.trim()||rows.some(r=>!r.description.trim())} onClick={()=>void save()}>Salvar e aplicar</button><button type="button" disabled={busy} onClick={clear}>Cancelar</button></p>{!category&&<p role="status">Selecione a categoria no passo 1 para salvar.</p>}</>}
 </section>
}
