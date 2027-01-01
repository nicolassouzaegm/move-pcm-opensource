// Ensaio de restauração: recarrega uma cópia num Postgres em memória (PGlite), sem rede. Só devolve nomes de tabelas e contagens.
import {unzipSync,strFromU8} from 'fflate';
import {conferirCopia} from './copia.mjs';

const id=s=>'"'+s.replaceAll('"','""')+'"';

/** Recebe o ZIP, o texto de docs/sql/esquema-tabelas.sql e a classe PGlite (Node ou navegador). */
export async function restaurarCopia(zip,esquema,PGlite){
 const {manifesto,problemas}=await conferirCopia(zip),avisos=[];
 const dentro=unzipSync(zip);
 const [tabelas,resto]=esquema.split('\n--chaves\n'),[chaves,vinculos]=resto.split('\n--vinculos\n');
 const db=new PGlite();
 try{
  await db.exec('create schema auth; create table auth.users(id uuid primary key);'+tabelas+'\n'+chaves);
  const colunas=(await db.query(`select c.relname t,a.attname c,a.attgenerated<>'' gerada,a.attnotnull obrigatoria from pg_class c join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped where c.relnamespace='public'::regnamespace and c.relkind='r' order by a.attnum`)).rows;
  let linhas=0,restauradas=0;
  for(const item of manifesto.itens){
   const m=/^tabelas\/(.+)\.json$/.exec(item.nome);
   if(!m)continue;
   const tabela=m[1],daTabela=colunas.filter(c=>c.t===tabela);
   if(!daTabela.length){problemas.push(tabela+': não existe na estrutura conhecida');continue}
   const texto=strFromU8(dentro[item.nome]??new Uint8Array());
   const dados=JSON.parse(texto||'[]');
   if(!dados.length){restauradas++;continue}
   const presentes=new Set(dados.flatMap(Object.keys));
   const desconhecidas=[...presentes].filter(c=>!daTabela.some(x=>x.c===c));
   if(desconhecidas.length){problemas.push(tabela+': colunas fora da estrutura conhecida: '+desconhecidas.join(', '));continue}
   const fora=daTabela.filter(c=>!presentes.has(c.c));
   if(fora.length){
    avisos.push(tabela+': colunas que o aplicativo não lê ficaram vazias: '+fora.map(c=>c.c).join(', '));
    for(const c of fora.filter(c=>c.obrigatoria))await db.exec(`alter table public.${id(tabela)} alter column ${id(c.c)} drop not null`);
   }
   const lista=daTabela.filter(c=>presentes.has(c.c)&&!c.gerada).map(c=>id(c.c)).join(',');
   const origem=`select ${lista} from json_populate_recordset(null::public.${id(tabela)},$1::json)`;
   try{
    await db.query(`insert into public.${id(tabela)} (${lista}) ${origem}`,[texto]);
    const falta=(await db.query(`select count(*)::int n from (${origem} except all select ${lista} from public.${id(tabela)}) d`,[texto])).rows[0].n;
    if(falta)problemas.push(tabela+': '+falta+' linhas diferentes depois de restaurar');
    else{restauradas++;linhas+=dados.length}
   }catch(e){problemas.push(tabela+': '+e.message.split('\n')[0])}
  }
  // Logins não vão na cópia: cria só os identificadores citados, para conferir os demais vínculos.
  const linhasVinculo=vinculos.split('\n').filter(Boolean);
  for(const l of linhasVinculo){
   const m=/^alter table public\.(\S+) add constraint \S+ FOREIGN KEY \((\w+)\) REFERENCES auth\.users\(id\)/.exec(l);
   if(m)await db.exec(`insert into auth.users select distinct ${id(m[2])} from public.${m[1]} where ${id(m[2])} is not null on conflict do nothing`);
  }
  let conferidos=0;
  for(const l of linhasVinculo){
   try{await db.exec(l);conferidos++}
   catch(e){problemas.push('vínculo quebrado: '+e.message.split('\n')[0])}
  }
  const arquivos=new Set(Object.keys(dentro));
  for(const [tabela,bucket,coluna='storage_path'] of [['attachments','pcm-attachments'],['move_attachments','move-proposal-files'],['tools','pcm-tools','photo_path'],['safety_files','pcm-safety','path'],['trip_files','pcm-trips','path'],['fin_anexos','pcm-finance','path']]){
   if(!colunas.some(c=>c.t===tabela&&c.c===coluna))continue;
   const sem=(await db.query(`select ${coluna} as caminho from public.${tabela} where ${coluna}<>''`)).rows.filter(r=>!arquivos.has('arquivos/'+bucket+'/'+r.caminho)).length;
   if(sem)problemas.push(tabela+': '+sem+' anexos sem o arquivo na cópia');
  }
  for(const f of manifesto.falhas)problemas.push('falha registrada na geração: '+f);
  return {geradoEm:manifesto.geradoEm,tabelas:restauradas,linhas,vinculos:conferidos,problemas,avisos};
 }finally{await db.close()}
}
