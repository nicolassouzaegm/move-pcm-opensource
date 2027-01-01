import type {SupabaseClient} from '@supabase/supabase-js';
import {company} from './OsSheet';
import {todas} from './Calendario';
import {definicaoFichaEpi,definicaoRelatorioDevolucoes,linhasDevolucao,linhasEpi} from './domain/ficha.mjs';
import {CONDICOES,DESTINOS,nomeCondicao} from './domain/epi.mjs';

/** Lê as entregas e as assinaturas de uma pessoa e baixa a ficha. O banco decide quem pode ler. */
export async function baixarFichaEpi(db:SupabaseClient,profileId:string,nomeArquivo:(nome:string)=>string){
 const [perfil,registros,pedidos,{prepararPdf}]=await Promise.all([
  db.from('profiles').select('name,job_title').eq('id',profileId).single(),
  todas((a,b)=>db.from('safety_records').select('id,kind,title,issued_on,reference,voided_at').eq('profile_id',profileId).eq('kind','epi').order('id').range(a,b)),
  todas((a,b)=>db.from('epi_requests').select('*').eq('profile_id',profileId).in('status',['delivered','received']).order('id').range(a,b)),
  import('./osPdf'),
 ]);
 if(perfil.error)throw perfil.error;
 const linhas=linhasEpi(registros,pedidos);
 if(!linhas.length)throw Error('Nenhuma entrega de EPI registrada.');
 const {pdfMake,logo}=await prepararPdf();
 await pdfMake.createPdf(definicaoFichaEpi(perfil.data as {name:string;job_title:string|null},linhas,logo,company)).download(nomeArquivo((perfil.data as {name:string;job_title:string|null}).name)+'.pdf');
}

/** Devoluções em documento próprio, ligado à entrega de cada equipamento. */
export async function baixarRelatorioDevolucoes(db:SupabaseClient,profileId:string,nomeArquivo:(nome:string)=>string){
 const [pessoas,devolucoes,pedidos,{prepararPdf}]=await Promise.all([
  todas((a,b)=>db.from('profiles').select('id,name').order('id').range(a,b)),
  todas((a,b)=>db.from('pcm_epi_returns').select('*').eq('profile_id',profileId).order('id').range(a,b)),
  todas((a,b)=>db.from('epi_requests').select('id,item,ca,description,size,unit_code').eq('profile_id',profileId).order('id').range(a,b)),
  import('./osPdf'),
 ]);
 if(!devolucoes.length)throw Error('Nenhuma devolução registrada.');
 const nomes=new Map<string,string>(pessoas.map(p=>[p.id,p.name]));
 const nome=nomes.get(profileId)??'Colaborador';
 const {pdfMake,logo}=await prepararPdf();
 await pdfMake.createPdf(definicaoRelatorioDevolucoes({name:nome},linhasDevolucao(devolucoes,pedidos,nomes,{...CONDICOES,perda:nomeCondicao('perda')},DESTINOS),logo,company)).download(nomeArquivo(nome)+'.pdf');
}
