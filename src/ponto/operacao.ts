// O horário da OS e o da viagem servem só para comparação. A apuração vem do motor.
import {diaCivil,somarDias,somarMeses} from '../domain/calendario.mjs';
import {vigente,type Contrato} from '../domain/fechamento.mjs';
import {ratear} from '../domain/viagem.mjs';
import type {Dados,Dia} from './modelo.ts';
import {calcular,jornada,instanteLocal} from './motor.ts';
import {deFerias} from './periodosFerias.ts';

export type Plano={id:string,day:string,appointment_time:string|null,technician_id:string|null};
export type Visita={id:string,client_id:string,equipment_id:string|null,technician_id:string,started_at:string,ended_at:string};
export type Historico={id:string,client_id:string,attendance_date:string,auvo_task_id:string,started_at:string|null,ended_at:string|null,
  historical_attendance_executors:{profile_id:string}[], historical_attendance_equipment:{equipment_id:string}[]};
export type Vinculo={visit_id:string,auvo_task_id:string};
export type Titulo={tipo:'pagar'|'receber',valor_centavos:number,custo_contrato_id:string|null,custo_visita_id:string|null};
export type ContratoPCM=Contrato & {id:string};
export type Ordem={ref:string,dia:string,cliente:string,equipamentos:string[],pessoas:string[],inicio:number,fim:number};
export type Equipe={perfil:string,dias:Dia[],custo?:number};
export type Trecho=Dados['trechos'][number];
export type Fontes={planos:Plano[],ordens:Ordem[],financeiro:null|'erro'|{contratos:ContratoPCM[],titulos:Titulo[]}};

export const indisponibilidade=(tipo:string)=>deFerias(tipo)?'Férias':'Afastamento';

// O agendamento não guarda hora final. Testamos o início, inclusive na continuação de turno noturno.
export function disponibilidade(d:Dados,id:string,dia:string,hora?:string|null){
  const pessoa=d.pessoas.find(p=>p.id===id);
  if(!id||!dia||!pessoa?.ativo||pessoa.admissao>dia)return 'Sem vínculo no Ponto';
  const ausencia=d.ausencias.find(a=>a.perfil===id&&a.inicio<=dia&&a.fim>=dia);
  if(ausencia)return indisponibilidade(ausencia.tipo);
  if(d.feriados.some(f=>f.data===dia))return 'Feriado';
  const quando=hora?Date.parse(instanteLocal(dia,hora.slice(0,8))):null;
  let escala=false;
  for(const data of [somarDias(dia,-1),dia]){
    if(pessoa.admissao>data)continue;
    const turno=jornada(d,id,data)?.semana[new Date(data+'T12:00Z').getUTCDay()];
    if(!turno)continue;
    const as=(h:string)=>Date.parse(instanteLocal(h<turno.entrada?somarDias(data,1):data,h));
    const a=as(turno.entrada),b=as(turno.saida);
    if(data===dia||b>Date.parse(instanteLocal(dia,'00:00')))escala=true;
    if(quando==null||quando<a||quando>=b)continue;
    return turno.intervalos.some(([x,y])=>as(x)<=quando&&quando<as(y))?'Intervalo':'Dentro da jornada';
  }
  return !escala?'Folga':quando==null?'Sem hora marcada':'Fora da jornada';
}

export function ordensDoPeriodo(visitas:Visita[],historico:Historico[],vinculos:Vinculo[],perfis:Set<string>,inicio:string,fim:string,ate:number){
  const primeira=Date.parse(instanteLocal(inicio,'00:00'));
  const noPeriodo=(o:Ordem)=>o.inicio<ate&&o.fim>primeira||!(o.fim>o.inicio)&&o.dia>=inicio&&o.dia<=fim;
  const lista:Ordem[]=[];
  const locais=new Map<string,Ordem>();
  for(const v of visitas){
    if(!perfis.has(v.technician_id))continue;
    const o={ref:'visit:'+v.id,dia:diaCivil(v.started_at),cliente:v.client_id,equipamentos:v.equipment_id?[v.equipment_id]:[],
      pessoas:[v.technician_id],inicio:Date.parse(v.started_at),fim:Date.parse(v.ended_at)};
    if(noPeriodo(o)){locais.set(v.id,o);lista.push(o)}
  }
  const porTarefa=new Map<string,Ordem>();
  for(const v of vinculos){
    const o=locais.get(v.visit_id);
    if(o&&v.auvo_task_id)porTarefa.set(v.auvo_task_id,o);
  }
  for(const h of historico){
    const pessoas=[...new Set(h.historical_attendance_executors.map(e=>e.profile_id).filter(p=>perfis.has(p)))];
    if(!pessoas.length)continue;
    // Só o identificador da tarefa estabelece equivalência, nunca o dia ou o cliente.
    const local=porTarefa.get(h.auvo_task_id);
    if(local){local.pessoas=[...new Set([...local.pessoas,...pessoas])];continue}
    const o={ref:'hist:'+h.id,dia:h.attendance_date,cliente:h.client_id,equipamentos:h.historical_attendance_equipment.map(e=>e.equipment_id),
      pessoas,inicio:Date.parse(h.started_at??''),fim:Date.parse(h.ended_at??'')};
    if(noPeriodo(o))lista.push(o);
  }
  return lista.sort((a,b)=>a.dia.localeCompare(b.dia)||a.ref.localeCompare(b.ref));
}

// Reabertura devolve o dia ao motor. O histórico publicado não muda por um ajuste posterior.
export function diasDaOperacao(dados:Dados,perfil:string,inicio:string,fim:string){
  const fechados=new Map(dados.fechamentos.filter(f=>f.perfil===perfil&&!f.reaberto&&f.inicio<=fim&&f.fim>=inicio)
    .flatMap(f=>f.dias.map(d=>[d.data,d] as const)));
  return calcular(dados,perfil,inicio,fim).map(d=>fechados.get(d.data)??d);
}

export function estimarCusto(d:Dia,valorHora?:number){
  if(!d.trabalhado)return {total:0,extras:0};
  if(valorHora==null||valorHora<=0)return null;
  const noturno=(d.adicionalNoturno??0)/100;
  const faixas=d.faixas?.length?d.faixas:[{segundos:d.extra,percentual:d.percentual,noturnos:0}];
  const baseExtra=faixas.reduce((n,f)=>n+f.segundos+noturno*f.noturnos,0);
  const adicionais=faixas.reduce((n,f)=>n+(f.segundos+noturno*f.noturnos)*f.percentual/100,0);
  const base=d.normal+d.extra+d.reduzida*noturno;
  // A parte-base da hora extra já está no tempo trabalhado. Acrescentar somente o adicional.
  return {total:Math.round((base+adicionais)*valorHora/3600),extras:Math.round((baseExtra+adicionais)*valorHora/3600)};
}

export function comparar(equipe:Equipe[],ordens:Ordem[],trechos:Trecho[]){
  const linhas=ordens.map(o=>({...o,hh:o.fim>o.inicio?(o.fim-o.inicio)*o.pessoas.length/1000:null,
    execucao:0,deslocamento:0,custo:0,incompleto:false,sobreposicao:false}));
  const porRef=new Map(linhas.map(l=>[l.ref,l]));
  const totais={capacidade:0,trabalhado:0,execucao:0,deslocamento:0,semOs:0,extras:0,falta:0,desvios:0,
    sobreposto:0,custo:0,custoExtra:0,incompleto:false};
  for(const {perfil,dias,custo} of equipe){
    const servicos=linhas.filter(l=>l.pessoas.includes(perfil)&&l.hh!=null);
    const caminhos=trechos.filter(t=>t.perfil===perfil).map(t=>({ref:t.os,inicio:Date.parse(t.inicio),fim:Date.parse(t.fim)}));
    let diasComDesvio=0;
    for(const d of dias){
      totais.capacidade+=d.previsto;
      totais.trabalhado+=d.trabalhado;
      totais.extras+=d.extra;
      totais.falta+=d.falta;
      if(d.atraso||d.antecipada||d.falta||d.avisos.length)diasComDesvio++;
      const estimativa=estimarCusto(d,custo);
      if(!estimativa)totais.incompleto=true;
      else{totais.custo+=estimativa.total;totais.custoExtra+=estimativa.extras}
      const pesos=new Map<string,number>();
      let alocado=0;
      for(const bloco of d.blocos??[]){
        const a=Date.parse(bloco.inicio),b=Date.parse(bloco.fim);
        if(!(b>a))continue;
        const os=servicos.filter(o=>o.inicio<b&&o.fim>a);
        const viagens=caminhos.filter(t=>t.inicio<b&&t.fim>a&&t.fim>t.inicio);
        const pontos=[...new Set([a,b,...[...os,...viagens].flatMap(o=>[Math.max(a,o.inicio),Math.min(b,o.fim)])])].sort((x,y)=>x-y);
        // Cada segundo entra em uma só rubrica por pessoa. A execução prevalece sobre o trecho.
        for(let i=1;i<pontos.length;i++){
          const x=pontos[i-1],s=(pontos[i]-x)/1000;
          const ativos=os.filter(o=>o.inicio<=x&&o.fim>x);
          const trechosAtivos=viagens.filter(t=>t.inicio<=x&&t.fim>x);
          if(!ativos.length&&!trechosAtivos.length)continue;
          const conflito=ativos.length+trechosAtivos.length>1;
          if(conflito)totais.sobreposto+=s;
          const refs=[...new Set((ativos.length?ativos:trechosAtivos).map(o=>o.ref))];
          const campo=ativos.length?'execucao':'deslocamento';
          totais[campo]+=s;
          for(const ref of refs){
            const l=porRef.get(ref);
            if(!l||!l.pessoas.includes(perfil))continue;
            const parte=s/refs.length;
            l[campo]+=parte;
            l.sobreposicao||=conflito;
            l.incompleto||=!estimativa;
            alocado+=parte;
            pesos.set(ref,(pesos.get(ref)??0)+parte);
          }
        }
      }
      if(estimativa&&alocado>0){
        const rateio=ratear(estimativa.total,[...pesos.values(),Math.max(0,d.trabalhado-alocado)]);
        [...pesos.keys()].forEach((ref,i)=>{porRef.get(ref)!.custo+=rateio[i]});
      }
    }
    if(diasComDesvio>=2)totais.desvios++;
  }
  totais.semOs=Math.max(0,totais.trabalhado-totais.execucao-totais.deslocamento);
  return {linhas,totais};
}

export const mesesCompletos=(inicio:string,fim:string)=>inicio.endsWith('-01')&&somarDias(somarMeses(fim,1),-1)===fim;
type Linha=ReturnType<typeof comparar>['linhas'][number];
export function porContrato(linhas:Linha[],contratos:ContratoPCM[],titulos:Titulo[],inicio:string,fim:string){
  const completo=mesesCompletos(inicio,fim);
  const grupos=new Map<string,{id:string,custo:number,incompleto:boolean,receita:number|null,pagar:number|null,os:number}>();
  const porVisita=new Map<string,string>();
  for(const l of linhas){
    const ids=l.equipamentos.map(eq=>contratos.filter(c=>c.client_id===l.cliente&&c.equipment_id===eq&&vigente(c,l.dia)));
    const unico=ids.length>0&&ids.every(cs=>cs.length===1&&cs[0].id===ids[0][0].id);
    const id=unico?ids[0][0].id:'';
    if(id&&l.ref.startsWith('visit:'))porVisita.set(l.ref.slice(6),id);
    const g=grupos.get(id)??{id,custo:0,incompleto:false,receita:null,pagar:null,os:0};
    g.custo+=l.custo;g.os++;
    g.incompleto||=l.incompleto||l.hh==null||l.execucao+0.001<l.hh;
    grupos.set(id,g);
  }
  if(completo)for(const t of titulos){
    const id=t.custo_contrato_id??porVisita.get(t.custo_visita_id??'');
    if(!id)continue;
    const g=grupos.get(id);if(!g)continue;
    const campo=t.tipo==='receber'?'receita':'pagar';
    g[campo]=(g[campo]??0)+Number(t.valor_centavos);
  }
  return [...grupos.values()].map(g=>({...g,margem:g.receita==null||g.incompleto?null:g.receita-g.custo}));
}
