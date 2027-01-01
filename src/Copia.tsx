import React,{useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {conferirCopia,montarCopia,resumo,FORA_DA_COPIA,type FonteCopia,type Manifesto} from './domain/copia.mjs';

function fonteSupabase(db:SupabaseClient):FonteCopia{
 return {
  async pagina(tabela,ordem,colunas,de){
   let q:any=db.from(tabela).select(colunas,{count:'exact'});
   for(const c of ordem.split(','))q=q.order(c);
   const r=await q.range(de,de+999);
   if(r.error)throw r.error;
   return {linhas:r.data,total:r.count};
  },
  async listar(bucket){
   const achados:string[]=[],pastas=[''];
   while(pastas.length){
    const pasta=pastas.pop()!;
    for(let de=0;;){
     const r=await db.storage.from(bucket).list(pasta,{limit:100,offset:de,sortBy:{column:'name',order:'asc'}});
     if(r.error)throw r.error;
     for(const o of r.data){const caminho=pasta?pasta+'/'+o.name:o.name;(o.id?achados:pastas).push(caminho)}
     if(r.data.length<100)break;
     de+=r.data.length;
    }
   }
   return achados.sort();
  },
  async baixar(bucket,caminho){
   const r=await db.storage.from(bucket).download(caminho);
   if(r.error)throw r.error;
   return new Uint8Array(await r.data.arrayBuffer());
  },
 };
}
type Ensaio={geradoEm:string;tabelas:number;linhas:number;vinculos:number;problemas:string[];avisos:string[]};
// O Postgres em memória roda num worker: a tela não trava e o código só é baixado quando o ensaio é pedido.
function ensaiar(zip:Uint8Array){
 return new Promise<Ensaio>((ok,falha)=>{
  const w=new Worker(new URL('./restaurar.worker.ts',import.meta.url),{type:'module'});
  const fim=()=>w.terminate();
  w.onmessage=e=>{fim();e.data.erro?falha(Error(e.data.erro)):ok(e.data.ensaio)};
  w.onerror=()=>{fim();falha(Error('Não foi possível rodar o ensaio neste aparelho. Tente em um computador, com internet na primeira vez.'))};
  w.postMessage(zip);
 });
}
function ResultadoEnsaio({ensaio:r}:{ensaio:Ensaio}){
 return <div role="status"><p><b>{r.problemas.length?'VERIFICAR — a restauração de teste apontou problema':'OK — restauração de teste concluída'}</b></p><p>Cópia de {quando(r.geradoEm)} · {r.tabelas} tabelas e {r.linhas} linhas restauradas · {r.vinculos} vínculos conferidos</p>{r.problemas.length>0&&<ul>{r.problemas.map(p=><li key={p}>{p}</li>)}</ul>}{r.avisos.length>0&&<details><summary>Avisos esperados ({r.avisos.length})</summary><ul>{r.avisos.map(a=><li key={a}>{a}</li>)}</ul></details>}<p>Vale para os dados e a presença dos anexos. Não cobre logins, regras de acesso, funções nem integrações.</p></div>;
}
const quando=(s:string)=>new Date(s).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
function Resultado({manifesto,problemas}:{manifesto:Manifesto;problemas:string[]}){
 const r=resumo(manifesto),falhas=[...manifesto.falhas,...problemas];
 return <div role="status"><p><b>{falhas.length?'VERIFICAR — a cópia está incompleta ou com problema':'OK — cópia conferida'}</b></p><p>Gerada em {quando(manifesto.geradoEm)} · {r.tabelas} tabelas · {r.linhas} linhas · {r.arquivos} arquivos</p>{falhas.length>0&&<ul>{falhas.map(f=><li key={f}>{f}</li>)}</ul>}</div>;
}
export function Copia({db}:{db:SupabaseClient}){
 const [busy,B]=useState(false),[andamento,A]=useState(''),[erro,E]=useState(''),[feito,F]=useState<{manifesto:Manifesto;problemas:string[]}|null>(null),[baixada,Z]=useState<Uint8Array|null>(null),[ensaio,R]=useState<Ensaio|null>(null);
 async function rodar(acao:()=>Promise<void>){B(true);E('');F(null);R(null);try{await acao()}catch(e){E(String((e as {message?:string}).message??e))}finally{B(false);A('')}}
 const gerar=()=>rodar(async()=>{
  const versao=await fetch('/version.json',{cache:'no-store'}).then(r=>r.json()).then(v=>String(v.commit)).catch(()=>'desconhecida');
  const {zip,manifesto}=await montarCopia(fonteSupabase(db),{versao,geradoEm:new Date().toISOString(),avisar:A});
  A('Conferindo o arquivo…');
  const {problemas}=await conferirCopia(zip);
  const url=URL.createObjectURL(new Blob([zip],{type:'application/zip'})),a=document.createElement('a');
  a.href=url;a.download='copia-move-pcm-'+manifesto.geradoEm.slice(0,16).replace(/[:T]/g,'-')+'.zip';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  F({manifesto,problemas});Z(zip);
 });
 const conferir=(arquivo:File)=>rodar(async()=>{F(await conferirCopia(new Uint8Array(await arquivo.arrayBuffer())))});
 const restaurarTeste=(obter:()=>Promise<Uint8Array>)=>rodar(async()=>{A('Ensaiando a restauração neste aparelho. Pode levar alguns minutos…');R(await ensaiar(await obter()))});
 return <section className="panel"><h3>Cópia dos dados</h3>
  <p>Baixa para este aparelho as tabelas e os arquivos (fotos, assinaturas e propostas) que o seu usuário consegue ver. O arquivo <b>não é criptografado</b> e contém dados de clientes: guarde em local protegido e não envie por mensagem.</p>
  <p><button disabled={busy} onClick={()=>void gerar()}>{busy?'Aguarde…':'Baixar cópia dos dados'}</button></p>
  <p><label>Conferir uma cópia já salva <input type="file" accept=".zip,application/zip" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void conferir(f)}}/></label></p>
  <h4>Ensaio de restauração</h4>
  <p>Carrega a cópia num banco temporário dentro deste aparelho e confere valores, vínculos e anexos. Nada é enviado nem alterado no sistema.</p>
  {baixada&&<p><button disabled={busy} onClick={()=>void restaurarTeste(async()=>baixada)}>Ensaiar a cópia que acabei de baixar</button></p>}
  <p><label>Ensaiar uma cópia já salva <input type="file" accept=".zip,application/zip" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void restaurarTeste(async()=>new Uint8Array(await f.arrayBuffer()))}}/></label></p>
  {andamento&&<p role="status">{andamento}</p>}{erro&&<p role="alert">{erro}</p>}{feito&&<Resultado {...feito}/>}{ensaio&&<ResultadoEnsaio ensaio={ensaio}/>}
  <details><summary>O que não entra na cópia</summary><ul>{FORA_DA_COPIA.map(x=><li key={x}>{x}</li>)}</ul><p>Por isso ela não substitui o backup completo do banco com teste de restauração.</p></details>
 </section>;
}
