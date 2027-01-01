import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {compartilharPdf,podeCompartilharPdf} from '../compartilhar';

export type Documentos={numero:string|null;protocolo:string|null;pdf:string|null;xml:string|null;dps:string|null};
type Nota={atualizado_em:string;numero:string|null;protocolo:string|null;estado:string;ambiente:string|null;nacional:number|null;dps:string|null;retorno:string|null;cancelamento:string|null;motivo:string|null};
type Conexao={pronto:boolean;validade?:string;mensagem?:string};
type Teste={aprovado:boolean;etapas:{nome:string;ok:boolean;detalhe:string}[]};
const CHAVE='pcm-nfse-campos';
const lembrados=():Record<string,string>=>{try{return JSON.parse(localStorage.getItem(CHAVE)||'{}')}catch{return {}}};
const estados:Record<string,string>={rascunho:'Preparada, ainda não emitida',enviando:'Enviando à SEFIN',pendente:'Aguardando confirmação da SEFIN',autorizada:'Autorizada',externa:'Emitida fora do PCM',rejeitada:'Não emitida'};
const consultaPublica=(chave:string)=>'https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave='+encodeURIComponent(chave);
const base64=(file:File)=>new Promise<string>((resolve,reject)=>{
 const reader=new FileReader();
 reader.onload=()=>resolve(String(reader.result).split(',')[1]);
 reader.onerror=()=>reject(Error('Falha ao ler PDF.'));
 reader.readAsDataURL(file);
});
function baixar(blob:Blob,nome:string){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=nome;a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
export function ArquivosNF({doc}:{doc:Documentos}){
 const pdf=()=>new File([Uint8Array.from(atob(doc.pdf!),c=>c.charCodeAt(0))],'NF-'+doc.numero+'.pdf',{type:'application/pdf'});
 return <div style={{overflowWrap:'anywhere'}}>
 <strong>NF {doc.numero} {doc.protocolo&&' · Protocolo '+doc.protocolo}</strong>
 {doc.pdf&&<button type="button" onClick={()=>baixar(pdf(),pdf().name)}>Baixar PDF</button>}
 {doc.pdf&&podeCompartilharPdf()&&<button type="button" onClick={()=>void compartilharPdf(pdf())}>Compartilhar NF</button>}
 {doc.xml&&<button type="button" onClick={()=>baixar(new Blob([doc.xml!],{type:'application/xml'}),'NF-'+doc.numero+'.xml')}>Baixar XML</button>}
 {doc.dps&&<button type="button" onClick={()=>baixar(new Blob([doc.dps!],{type:'application/xml'}),'DPS.xml')}>Baixar DPS</button>}
 </div>
}
export function NotaMedicao({db,k,dia,registrar}:{db:SupabaseClient;k:string;dia:string;registrar:(n:string)=>void}){
 const [nota,N]=useState<Nota|null>(),[aviso,A]=useState(''),[erro,E]=useState(''),[ocupado,B]=useState(false),[doc,D]=useState<Documentos>();
 const [conexao,C]=useState<Conexao>(),[teste,T]=useState<Teste>();
 async function chamar(funcao:string,body:Record<string,unknown>){
  const {data,error}=await db.functions.invoke(funcao,{body});
  if(error)throw Error((await error.context?.json?.().catch(()=>null))?.erro||'Serviço fiscal sem resposta. Atualize a situação antes de repetir.');
  return data;
 }
 async function rodar(fn:()=>Promise<void>){
  B(true);E('');A('');
  try{await fn()}catch(e){E((e as Error).message)}finally{B(false)}
 }
 async function mostrar(data:{nota:Nota|null;aviso?:string}){
  N(data.nota);A(data.aviso||'');D(undefined);
  registrar(data.nota?.numero||'');
  if(data.nota?.numero){
   const r=await db.from('pcm_nfse').select('numero,protocolo,xml,pdf,dps').eq('batch',k).single();
   if(r.error)throw Error('Documento indisponível. Atualize a medição.');
   D(r.data);
  }
 }
 const executar=(acao:string,args:Record<string,unknown>={})=>rodar(async()=>mostrar(await chamar('pcm-nfse',{acao,id:k,versao:nota?.atualizado_em,...args})));
 const lerCampos=(f:HTMLFormElement)=>{
  const campos=Object.fromEntries([...new FormData(f)].map(([c,v])=>[c,String(v).trim().replace(',','.')])) as Record<string,string>;
  for(const c of ['totalSN','aliquota'])if(/^\d{1,2}(\.\d)?$/.test(campos[c]))campos[c]=Number(campos[c]).toFixed(2);
  const {competencia,...fixos}=campos;
  try{localStorage.setItem(CHAVE,JSON.stringify(fixos))}catch{ /* só conveniência */ }
  return {...fixos,competencia};
 };
 useEffect(()=>{void executar('status')},[db,k]);
 const estado=nota?.estado||'',livre=nota===null||['rascunho','rejeitada'].includes(estado);
 const pronta=estado==='rascunho'&&!!nota?.dps&&nota.ambiente==='1'&&!!nota.nacional;
 const antigos=lembrados();
 const valor=nota?.dps?.match(/<vServ>([\d.]+)</)?.[1],id=nota?.dps?.match(/Id="(DPS\d{42})"/)?.[1];
 return <fieldset disabled={ocupado}>
 <legend>NFS-e · {estados[estado]||'Preparação'}</legend>
 {nota?.retorno&&<p role="status">{nota.retorno}</p>}
 {aviso&&<p role="status">{aviso}</p>}
 {erro&&<p role="alert">{erro}</p>}
 <button type="button" onClick={()=>void executar('status')}>Atualizar situação fiscal</button>
 <button type="button" onClick={()=>void rodar(async()=>C(await chamar('pcm-nfse',{acao:'situacao',id:k})))}>Testar conexão com a SEFIN</button>
 {conexao&&<p role="status">{conexao.pronto?'SEFIN conectada. Certificado válido até '+new Date(conexao.validade!).toLocaleDateString('pt-BR')+'.':conexao.mensagem||'A SEFIN não confirmou a consulta. Aguarde antes de emitir.'}</p>}
 {doc&&<ArquivosNF doc={doc}/>}
 {['enviando','pendente'].includes(estado)&&<><p>A DPS já foi reservada. Não emita por outro sistema antes da resposta.</p>
 <button type="button" onClick={()=>void executar('consultar')}>Consultar DPS</button></>}
 {livre&&<details open={!pronta}><summary>{pronta?'Refazer a DPS':'Preparar DPS'}</summary>
 <form className="campos" onSubmit={e=>{
  e.preventDefault();const campos=lerCampos(e.currentTarget),testar=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='testar';
  if(testar)void rodar(async()=>{T(undefined);T(await chamar('pcm-nfse',{acao:'testar',id:k,campos}))});
  else void executar('preparar',{campos});
 }}>
 <label>Código de tributação nacional<input name="codigo" required inputMode="numeric" pattern="\d{6}" title="Seis números, sem pontos" defaultValue={antigos.codigo||''}/></label>
 <label>Tributos do Simples (%)<input name="totalSN" required inputMode="decimal" pattern="\d{1,2}([.,]\d{1,2})?" placeholder="Ex. 6,00" defaultValue={antigos.totalSN||''}/></label>
 <label>ISS retido<select name="retencao" defaultValue={antigos.retencao||'1'}><option value="1">Não retido</option><option value="2">Retido pelo cliente</option><option value="3">Retido pelo intermediário</option></select></label>
 <label>Alíquota do ISS (%), se retido<input name="aliquota" inputMode="decimal" pattern="\d{1,2}([.,]\d{1,2})?" defaultValue={antigos.aliquota||''}/></label>
 <label>IBGE do local do serviço<input name="prestacao" required inputMode="numeric" pattern="\d{7}" title="Sete números" defaultValue={antigos.prestacao||'3127701'}/></label>
 <label>Inscrição municipal, se exigida<input name="im" maxLength={15} defaultValue={antigos.im||''}/></label>
 <label>Competência<input name="competencia" type="date" required defaultValue={dia}/></label>
 <button name="acao" value="preparar">Preparar DPS</button>
 <button name="acao" value="testar">Testar sem valor fiscal</button></form>
 {teste&&<div role="status"><strong>{teste.aprovado?'Teste aprovado pela SEFIN. Sem valor fiscal.':'O teste não foi aprovado. Não emita a nota real antes de corrigir.'}</strong>{teste.etapas.map(e=><p key={e.nome}>{e.nome}: {e.ok?'certo':e.detalhe||'falhou'}</p>)}</div>}
 </details>}
 {pronta&&<>
 <p>Valor da nota {Number(valor).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})} · DPS {nota!.nacional}. Emita em até uma hora.</p>
 <button type="button" onClick={()=>baixar(new Blob([nota!.dps!],{type:'application/xml'}),'DPS-'+nota!.nacional+'.xml')}>Baixar DPS</button>
 <button type="button" onClick={()=>{if(confirm('Emitir a NFS-e real desta medição? Ela terá validade fiscal.'))void executar('emitir',{confirmar:id})}}>Emitir NFS-e real</button>
 </>}
 {estado==='autorizada'&&nota?.protocolo&&nota.nacional&&<>
 {doc&&!doc.pdf&&<button type="button" onClick={()=>void executar('pdf')}>Buscar PDF da nota</button>}
 <a href={consultaPublica(nota.protocolo)} target="_blank" rel="noreferrer">Abrir na consulta pública</a>
 {nota.cancelamento==='solicitado'&&<button type="button" onClick={()=>void executar('evento')}>Consultar cancelamento</button>}
 {nota.cancelamento==='confirmado'&&<strong>NFS-e cancelada</strong>}
 {(!nota.cancelamento||nota.cancelamento==='rejeitado')&&<details><summary>Cancelar NFS-e</summary>
 <form className="barra" onSubmit={e=>{
  e.preventDefault();const f=new FormData(e.currentTarget);
  if(confirm('Cancelar a NFS-e '+nota.numero+'? O cancelamento não pode ser desfeito.'))void executar('cancelar',{confirmar:nota.protocolo,codigo:f.get('codigo'),motivo:f.get('motivo')});
 }}>
 <label>Motivo<select name="codigo"><option value="1">Erro na emissão</option><option value="2">Serviço não prestado</option><option value="9">Outros</option></select></label>
 <label>Justificativa<input name="motivo" required minLength={15} maxLength={255}/></label>
 <button>Solicitar cancelamento</button></form></details>}
 </>}
 {livre&&<details><summary>Registrar NF externa com anexos</summary>
 <form className="barra" onSubmit={e=>{
  e.preventDefault();const f=new FormData(e.currentTarget),pdf=f.get('pdf') as File,xml=f.get('xml') as File;
  if(pdf.size>5000000||xml.size>2000000)return E('Limite de 5 MB para PDF e 2 MB para XML.');
  void rodar(async()=>{
   await chamar('financeiro',{acao:'nfse_externa',id:k,numero:f.get('numero'),pdf:pdf.size?await base64(pdf):null,xml:xml.size?await xml.text():null});
   await mostrar(await chamar('pcm-nfse',{acao:'status',id:k}));
  });
 }}>
 <label>Número<input name="numero" required maxLength={70}/></label>
 <label>PDF<input name="pdf" type="file" accept="application/pdf"/></label>
 <label>XML<input name="xml" type="file" accept=".xml"/></label>
 <button>Salvar NF externa</button></form></details>}
 </fieldset>
}
