import type {SupabaseClient} from '@supabase/supabase-js';
import {diaCivil,somarDias} from '../domain/calendario.mjs';
import {instanteLocal} from './motor.ts';
import {mesesCompletos,ordensDoPeriodo,type ContratoPCM,type Equipe,type Fontes,type Ordem,type Titulo,type Vinculo} from './operacao.ts';

// A consulta operacional não recebe motivos, documentos nem dados de folha.
// Paginação determinística, com as mesmas permissões RLS da sessão do Move.
async function ler<T>(pagina:(a:number,b:number)=>PromiseLike<{data:T[]|null,error:unknown}>){
  const todos:T[]=[];
  for(let i=0;;i+=500){
    const {data,error}=await pagina(i,i+499);
    if(error||!data)throw new Error('Falha na consulta do Move');
    todos.push(...data);
    if(data.length<500)return todos;
  }
}

// Limita cada consulta às chaves de teste em análise e preserva o limite de tamanho da URL.
async function lotes<T>(ids:string[],consultar:(ids:string[])=>Promise<T[]>){
  const linhas:T[]=[];
  for(let i=0;i<ids.length;i+=75)linhas.push(...await consultar(ids.slice(i,i+75)));
  return linhas;
}

async function financeiro(db:SupabaseClient,inicio:string,fim:string,ordens:Ordem[],detalhar:boolean,incluirTitulos:boolean):Promise<Fontes['financeiro']>{
  try{
    const acesso=await db.rpc('fin_tenho_acesso');
    if(acesso.error)return 'erro';
    if(acesso.data!==true)return null;
    if(!detalhar)return {contratos:[],titulos:[]};
    const clientes=[...new Set(ordens.map(o=>o.cliente).filter(Boolean))];
    const contratos=await lotes<ContratoPCM>(clientes,ids=>ler((a,b)=>db.from('contracts')
      .select('id,client_id,equipment_id,starts_on,ends_on,active').in('client_id',ids).lte('starts_on',fim).order('id').range(a,b)));
    if(!incluirTitulos||!mesesCompletos(inicio,fim))return {contratos,titulos:[]};
    // O livro de contas permite um único centro de custo por título.
    const titulos=(campo:string,chaves:string[])=>lotes<Titulo>(chaves,ids=>ler((a,b)=>db.from('fin_titulos')
      .select('tipo,valor_centavos,custo_contrato_id,custo_visita_id')
      .eq('previsto',false).is('cancelado_em',null).gte('competencia',inicio).lte('competencia',fim)
      .in(campo,ids).order('id').range(a,b)));
    const [porContrato,porVisita]=await Promise.all([
      titulos('custo_contrato_id',contratos.map(c=>c.id)),
      titulos('custo_visita_id',ordens.filter(o=>o.ref.startsWith('visit:')).map(o=>o.ref.slice(6)))
    ]);
    return {contratos,titulos:[...porContrato,...porVisita]};
  }catch{return 'erro'}
}

// A tela só invoca esta função em TESTE após validar dados.gestor. A autorização é conferida também na origem.
export async function lerOperacao(db:SupabaseClient,equipe:Equipe[],inicio:string,fim:string,area?:string,todos=true):Promise<Fontes>{
  const ids=equipe.map(p=>p.perfil);
  if(!ids.length)return {ordens:[],planos:[],financeiro:null};
  const primeira=instanteLocal(inicio,'00:00');
  let ate=Date.parse(instanteLocal(somarDias(fim,1),'00:00'));
  for(const p of equipe)for(const dia of p.dias)for(const bloco of dia.blocos??[])ate=Math.max(ate,Date.parse(bloco.fim));
  const planos=area&&area!=='agenda'?[]:await lotes<Fontes['planos'][number]>(ids,lote=>ler((a,b)=>db.from('plan_day_items').select('id,day,technician_id,appointment_time')
      .in('technician_id',lote).gte('day',inicio).lte('day',fim).order('id').range(a,b)));
  if(area==='agenda')return {planos,ordens:[],financeiro:null};
  const [visitas,historico]=await Promise.all([
    ler((a,b)=>db.from('visits').select('id,technician_id,client_id,equipment_id,started_at,ended_at')
      .eq('status','finalized').in('technician_id',ids).lt('started_at',new Date(ate).toISOString()).gt('ended_at',primeira).order('id').range(a,b)),
    ler((a,b)=>db.from('historical_attendances').select('id,client_id,auvo_task_id,attendance_date,started_at,ended_at,historical_attendance_executors!inner(profile_id),historical_attendance_equipment(equipment_id)')
      .in('historical_attendance_executors.profile_id',ids).gte('attendance_date',somarDias(inicio,-1)).lte('attendance_date',diaCivil(ate-1)).order('id').range(a,b)),
  ]);
  const vinculos=historico.length?await lotes<Vinculo>(visitas.map(v=>v.id),lote=>ler((a,b)=>db.from('integration_outbox')
    .select('visit_id,auvo_task_id').in('visit_id',lote).order('id').range(a,b))):[];
  const ordens=ordensDoPeriodo(visitas,historico,vinculos,new Set(ids),inicio,fim,ate);
  const fin=await financeiro(db,inicio,fim,ordens,!area||area==='financeiro',todos);
  return {planos,ordens,financeiro:fin};
}
