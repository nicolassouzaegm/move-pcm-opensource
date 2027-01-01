import type {SupabaseClient} from '@supabase/supabase-js';

export type Licitacao={id:string;objeto:string;orgao:string;municipio:string;km:number|null;modalidade:string;valor:number|null;encerra:string|null;link:string;servicos:string[];aberta:boolean;situacao:'nova'|'interesse'|'descartada';encontrada_em:string};
export type Etapa='novo'|'proposta'|'negociando'|'ganho'|'perdido';
export type Negocio={id:string;cliente:string;servico:string;contato:string;telefone:string;email:string;origem:string;valor:number|null;etapa:Etapa;proximo_contato:string|null;observacoes:string;motivo_perda?:string;licitacao_id:string|null;criado_em:string;atualizado_em:string;fechado_em:string|null};
export type NegocioEditavel=Pick<Negocio,'cliente'|'servico'|'contato'|'telefone'|'email'|'origem'|'valor'|'etapa'|'proximo_contato'|'observacoes'|'motivo_perda'>;
export type Ajustes={raio_km:number|null;servicos_ocultos:string[];retorno_dias?:number[]};
export type Busca={iniciada_em:string;concluida_em:string|null;lidas:number;novas:number;falhas:number};
export type Dados={licitacoes:Licitacao[];negocios:Negocio[];ajustes:Ajustes;buscas:Busca[]};
/** Só o que o resumo do Início precisa. `servicos` são os itens da proposta, com preço. */
export type PropostaResumo={id:string;titulo?:string|null;cliente?:string|null;status:string;number_seq:number|null;data:string|null;validade:string|number|null;servicos:{type:string;price:number|string;qty:number|string}[]|null};
export type Envio={proposal_id:string;created_at:string};
export type Resumo={envios:Envio[];laudos:{id:string;due_on:string|null}[];propostas:PropostaResumo[]};

type Resposta<T>={data:T|null;error:{message:string}|null};
const ok=<T,>(r:Resposta<T>)=>{if(r.error)throw Error(r.error.message);return r.data as T};
/** Sem linha alterada, o banco não reclama: aqui vira erro para a tela não dizer que salvou. */
const alterou=(r:Resposta<unknown[]>)=>{if(!ok(r)?.length)throw Error('Nada foi alterado. Atualize a tela e tente de novo.')};

async function todas<T>(pagina:(de:number,ate:number)=>PromiseLike<Resposta<T[]>>){
 const linhas:T[]=[];
 for(let n=0;;n+=500){const parte=ok(await pagina(n,n+499));linhas.push(...parte);if(parte.length<500)return linhas}
}

export function criarApi(db:SupabaseClient){return {
 async carregar():Promise<Dados>{
  const [licitacoes,negocios,ajustes,buscas]=await Promise.all([
   todas<Licitacao>((a,b)=>db.from('vendas_licitacoes').select('id,objeto,orgao,municipio,km,modalidade,valor,encerra,link,servicos,aberta,situacao,encontrada_em').or('situacao.eq.interesse,encerra.is.null,encerra.gte.'+new Date().toISOString()).order('encerra',{nullsFirst:false}).order('id').range(a,b)),
   todas<Negocio>((a,b)=>db.from('vendas_negocios').select('*').order('atualizado_em',{ascending:false}).order('id').range(a,b)),
   db.from('vendas_ajustes').select('raio_km,servicos_ocultos,retorno_dias').single().then(r=>ok<Ajustes>(r)),
   db.from('vendas_buscas').select('iniciada_em,concluida_em,lidas,novas,falhas').order('id',{ascending:false}).limit(5).then(r=>ok<Busca[]>(r)),
  ]);
  return {licitacoes,negocios,ajustes,buscas};
 },
 /** Laudos sem os hotéis, que são controlados na Manutenção. */
 async resumo():Promise<Resumo>{
  const [laudos,propostas,envios]=await Promise.all([
   todas<Resumo['laudos'][number]>((a,b)=>db.from('laudos').select('id,due_on').eq('hotel',false).order('id').range(a,b)),
   todas<PropostaResumo>((a,b)=>db.from('move_proposals').select('id,status,number_seq,titulo:title,cliente:client_snapshot->>client,data:content->>date,validade:content->>valid,servicos:content->services').order('id').range(a,b).returns<PropostaResumo[]>()),
   todas<Envio>((a,b)=>db.from('move_status_events').select('proposal_id,created_at').eq('new_status','enviada').order('id').range(a,b)),
  ]);
  return {laudos,propostas,envios};
 },
 situacao:async(id:string,situacao:'nova'|'descartada')=>alterou(await db.from('vendas_licitacoes').update({situacao}).eq('id',id).select('id')),
 interesse:async(id:string)=>ok<string>(await db.rpc('vendas_ter_interesse',{p_licitacao:id})),
 criar:async(n:NegocioEditavel)=>alterou(await db.from('vendas_negocios').insert(n).select('id')),
 salvar:async(id:string,n:Partial<NegocioEditavel>)=>alterou(await db.from('vendas_negocios').update(n).eq('id',id).select('id')),
 excluir:async(id:string)=>alterou(await db.from('vendas_negocios').delete().eq('id',id).select('id')),
 ajustar:async(a:Partial<Ajustes>)=>alterou(await db.from('vendas_ajustes').update(a).eq('unico',true).select('unico')),
 buscar:async()=>{ok(await db.rpc('vendas_buscar_agora'))},
}}
export type Api=ReturnType<typeof criarApi>;
