import {useEffect,useMemo,useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {formatarReais} from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import {DataTable,ScopeBadge,StatCard,StatGrid,StatusBadge} from '../ui/index.ts';
import {diaCivil,somarDias,somarMeses} from '../domain/calendario.mjs';
import {instanteLocal} from './motor.ts';
import {comparar,diasDaOperacao,disponibilidade,indisponibilidade,porContrato,type Fontes,type Plano,type Ordem} from './operacao.ts';
import {lerOperacao} from './consultaOperacao.ts';
import type {Dados} from './modelo.ts';
import './integracoes.css';

type Salvar=(tipo:string,payload:object)=>Promise<void>;
type Props={db:SupabaseClient,dados:Dados,inicio:string,fim:string,perfil:string,salvar:Salvar};
type Area='financeiro'|'servicos'|'ia'|'agenda';
const teste=import.meta.env.VITE_PONTO_TESTE==='1';
const ambiente='Move Ponto';
const br=(d:string)=>d.split('-').reverse().join('/');
const nome=(d:Dados,id:string)=>d.pessoas.find(p=>p.id===id)?.nome??'Sem identificação';
const horas=(s:number|null)=>s==null?'—':(s/3600).toLocaleString('pt-BR',{maximumFractionDigits:2})+' h';
const percentual=(a:number,b:number)=>b?(a/b).toLocaleString('pt-BR',{style:'percent',maximumFractionDigits:1}):null;
const dinheiro=(n:number|null)=>n==null?'—':formatarReais(n);
const rotulo=(ref:string)=>ref.replace('visit:','OS ').replace('hist:','Importado ').split('-')[0];
const formatoInstante=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
const conflito=(s:string)=>s!=='Dentro da jornada'&&s!=='Sem hora marcada';

export function Integracoes(props:Props){
  return props.dados.gestor?<Relatorio {...props}/>:null;
}

// Mantém os dados da sobreposição na memória durante a consulta, sem cache de sessão.
function useGestao(db:SupabaseClient){
  const [estado,setEstado]=useState<Dados|null|'erro'|'carregando'>('carregando');
  useEffect(()=>{
    if(!teste)return;
    let vivo=true;
    async function ler(){
      try{
        const {data,error}=await db.rpc('ponto_dados');
        if(vivo)setEstado(error?'erro':data?.gestor===true?data:null);
      }catch{if(vivo)setEstado('erro')}
    }
    void ler();
    return ()=>{vivo=false};
  },[db]);
  return estado;
}

export function PainelDoPonto({db,area}:{db:SupabaseClient,area:Area}){
  const d=useGestao(db);
  const [mes,escolher]=useState(''),[perfil,filtrar]=useState('');
  if(!teste)return null;
  if(d==='carregando')return <p role="status">Consultando o Move Ponto…</p>;
  if(d==='erro')return <p role="alert">Move Ponto indisponível.</p>;
  if(!d)return <p role="alert">Acesso restrito à gestão.</p>;
  const inicio=somarMeses(mes||diaCivil(d.agora),0),fim=somarDias(somarMeses(inicio,1),-1);
  return <div className="ponto-integracao">
    <section className="panel pi-campos">
      <label>Mês do relatório<input type="month" value={inicio.slice(0,7)} onChange={e=>escolher(e.target.value?e.target.value+'-01':'')}/></label>
      {area!=='ia'&&<label>Funcionário<select value={perfil} onChange={e=>filtrar(e.target.value)}><option value="">Toda a equipe</option>
        {d.pessoas.filter(p=>p.ativo).map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}
      </select></label>}
    </section>
    <Relatorio db={db} dados={d} inicio={inicio} fim={fim} perfil={perfil} area={area}/>
  </div>;
}

function Simular({dados,inicio,fim,perfil}:Pick<Props,'dados'|'inicio'|'fim'|'perfil'>){
  const [dia,escolher]=useState(inicio),[hora,horario]=useState('08:00');
  const situacao=perfil&&dia&&hora?disponibilidade(dados,perfil,dia,hora):null;
  return <section className="panel">
    <h3>Conferir um horário</h3>
    <p className="muted">Selecione o funcionário acima. Esta consulta não cria agendamentos.</p>
    <div className="pi-campos">
      <label>Dia do serviço<input type="date" min={inicio} max={fim} value={dia} onChange={e=>escolher(e.target.value)}/></label>
      <label>Hora do serviço<input type="time" value={hora} onChange={e=>horario(e.target.value)}/></label>
      {situacao&&<p role="status"><StatusBadge nivel={conflito(situacao)?'atencao':'neutro'}>{situacao}</StatusBadge></p>}
    </div>
  </section>;
}

function Agenda({dados,inicio,fim,perfil,planos}:Pick<Props,'dados'|'inicio'|'fim'|'perfil'>&{planos:Plano[]}){
  const perfis=new Set(dados.pessoas.filter(p=>p.ativo&&(!perfil||p.id===perfil)).map(p=>p.id));
  const ausencias=dados.ausencias.filter(a=>perfis.has(a.perfil)&&a.inicio<=fim&&a.fim>=inicio);
  const linhas=planos.filter(p=>p.technician_id&&perfis.has(p.technician_id)&&p.day>=inicio&&p.day<=fim)
    .map(p=>({...p,situacao:disponibilidade(dados,p.technician_id!,p.day,p.appointment_time)}))
    .sort((a,b)=>a.day.localeCompare(b.day));
  return <section className="panel ponto-integracao" aria-label={teste?'Disponibilidade':'Disponibilidade da equipe'}>
    <h3>Agenda e disponibilidade <StatusBadge nivel="atencao">{ambiente}</StatusBadge></h3>
    {ausencias.length>0&&<ul>{ausencias.map(a=><li key={a.id}>{nome(dados,a.perfil)} · {indisponibilidade(a.tipo)} · {br(a.inicio)} a {br(a.fim)}</li>)}</ul>}
    <p className="muted">Comparamos a hora de início do serviço com a escala. Sem hora marcada, conferimos a disponibilidade no dia.</p>
    <DataTable rotulo="Conferência da agenda" linhas={linhas} chave={p=>p.id} vazio="Nenhum serviço atribuído neste período." colunas={[
      {id:'dia',titulo:'Programação',celula:p=>br(p.day)+' · '+(p.appointment_time?.slice(0,5)??'Sem hora'),ordem:p=>p.day+(p.appointment_time??'')},
      {id:'pessoa',titulo:'Funcionário',celula:p=>nome(dados,p.technician_id!),ordem:p=>nome(dados,p.technician_id!)},
      {id:'id',titulo:'Referência',celula:p=>p.id.slice(0,14)},
      {id:'situacao',titulo:'Jornada',celula:p=><StatusBadge nivel={conflito(p.situacao)?'atencao':'neutro'}>{p.situacao}</StatusBadge>},
    ]}/>
  </section>;
}

function Relatorio({db,dados,inicio,fim,perfil,salvar,area}:Omit<Props,'salvar'>&{area?:Area,salvar?:Salvar}){
  const [tentativa,atualizar]=useState(0);
  const equipe=useMemo(()=>!inicio||!fim||fim<inicio?[]:dados.pessoas.filter(p=>p.ativo&&(!perfil||p.id===perfil))
    .map(p=>({perfil:p.id,dias:area==='agenda'?[]:diasDaOperacao(dados,p.id,inicio,fim),custo:p.custo})),[dados,perfil,inicio,fim,area]);
  const [leitura,setLeitura]=useState<{equipe:typeof equipe,valor:Fontes|'erro'}|null>(null);
  useEffect(()=>{
    let vivo=true;
    if(!equipe.length)return;
    void lerOperacao(db,equipe,inicio,fim,area,!perfil).then(valor=>{if(vivo)setLeitura({equipe,valor})},()=>{if(vivo)setLeitura({equipe,valor:'erro'})});
    return ()=>{vivo=false};
  },[db,inicio,fim,equipe,tentativa,area,perfil]);
  if(!equipe.length)return <p role="status">Selecione o período e confira os vínculos ativos.</p>;
  if(!leitura||leitura.equipe!==equipe)return <p role="status">Conferindo jornada e serviços…</p>;
  const fontes=leitura.valor;
  if(fontes==='erro')return <p role="alert">Não foi possível consultar os serviços para o Move Ponto. <button type="button" onClick={()=>{setLeitura(null);atualizar(n=>n+1)}}>Tentar novamente</button></p>;
  if(area==='agenda')return <>
    <Agenda dados={dados} inicio={inicio} fim={fim} perfil={perfil} planos={fontes.planos}/>
    <Simular key={perfil+inicio} dados={dados} inicio={inicio} fim={fim} perfil={perfil}/>
  </>;
  const financeiro=fontes.financeiro;
  const autorizado=!!financeiro&&financeiro!=='erro';
  const {totais:t,linhas}=comparar(equipe,fontes.ordens,dados.trechos);
  const contratos=autorizado?porContrato(linhas,financeiro.contratos,financeiro.titulos,inicio,fim):[];
  const custo=t.incompleto||!t.trabalhado?null:dinheiro(t.custo);
  const mostrarOs=!area||area==='servicos',mostrarFin=autorizado&&(!area||area==='financeiro');
  return <div className="ponto-integracao">
    <section className="panel">
      <div className="pi-cab"><h3>{area?'Move Ponto':(teste?'MOVE AI':'Administrador')+' · Capacidade e produtividade'}</h3>
        <StatusBadge nivel="atencao">{ambiente}</StatusBadge><ScopeBadge rotulo="Período">{br(inicio)} a {br(fim)}</ScopeBadge></div>
      <p className="muted">Comparação com dados operacionais em leitura. Nenhum valor é lançado no Financeiro.</p>
      <StatGrid>
        <StatCard variante="compact" titulo="Horas trabalhadas" valor={horas(t.trabalhado)} nota={'Capacidade prevista de '+horas(t.capacidade)}/>
        <StatCard variante="compact" titulo="Jornada em atendimento" valor={percentual(t.execucao,t.trabalhado)} nota={horas(t.execucao)+' em OS'}/>
        <StatCard variante="compact" titulo="Deslocamento" valor={horas(t.deslocamento)} nota="Trechos dentro da jornada"/>
        <StatCard variante="compact" titulo="Tempo a classificar" valor={horas(t.semOs)} nota="Sem OS ou deslocamento registrado"/>
        <StatCard variante="compact" titulo="Horas extras" valor={horas(t.extras)}/>
        <StatCard variante="compact" titulo="Absenteísmo por faltas" valor={percentual(t.falta,t.capacidade)} nota={horas(t.falta)+' em faltas apuradas'}/>
        <StatCard variante="compact" titulo="Desvios recorrentes" valor={t.desvios} nota="Pessoas com desvios em dois ou mais dias"/>
        {autorizado&&<StatCard variante="compact" titulo="Mão de obra estimada" valor={custo} nota={t.incompleto?'Custo por hora incompleto':custo&&'Inclui '+dinheiro(t.custoExtra)+' de extras'}/>}
      </StatGrid>
      {financeiro==='erro'&&<p role="alert">Custos indisponíveis. Confira o acesso ao Financeiro e a conexão.</p>}
      {t.sobreposto>0&&<p role="alert">{horas(t.sobreposto)} com registros simultâneos. A execução tem prioridade sobre o deslocamento. Dividimos o tempo entre as OS simultâneas.</p>}
    </section>
    {!area&&<Agenda dados={dados} inicio={inicio} fim={fim} perfil={perfil} planos={fontes.planos}/>}
    {mostrarOs&&<section className="panel">
      <h3>Jornada e serviços executados</h3>
      <p className="muted">HH é a soma das horas dos executores selecionados. O custo inclui o deslocamento vinculado à OS dentro da jornada. Diferenças de horário pedem conferência.</p>
      <DataTable rotulo="Atendimentos e jornada" linhas={linhas} chave={l=>l.ref} vazio={teste?'Sem atendimento no período para a equipe.':'Sem atendimento no período para a equipe selecionada.'} colunas={[
        {id:'id',titulo:'Atendimento',celula:l=><>{rotulo(l.ref)} · {br(l.dia)}<br/>{l.pessoas.map(id=>nome(dados,id)).join(', ')}</>,ordem:l=>l.dia},
        {id:'hh',titulo:'HH da OS',celula:l=>horas(l.hh),tipo:'numero',ordem:l=>l.hh},
        {id:'exec',titulo:'Em jornada',celula:l=>horas(l.execucao),tipo:'numero',ordem:l=>l.execucao},
        {id:'desl',titulo:'Em viagem',celula:l=>horas(l.deslocamento),tipo:'numero'},
        {id:'estado',titulo:'Conferência',celula:l=>l.hh==null?'Sem horário':l.sobreposicao?'Sobreposição':l.execucao+0.001<l.hh?'Conferir horários':'Em jornada'},
        ...(autorizado?[{id:'custo',titulo:'Custo estimado',celula:(l:typeof linhas[number])=>dinheiro(l.incompleto||!l.execucao?null:l.custo),tipo:'numero' as const}]:[])
      ]}/>
    </section>}
    {salvar&&<Deslocamentos key={perfil+inicio+fim} dados={dados} perfil={perfil} inicio={inicio} fim={fim} salvar={salvar} ordens={fontes.ordens}/>}
    {mostrarFin&&<section className="panel">
      <h3>Financeiro · Margem por contrato</h3>
      <p className="muted">A margem desconta da receita apenas a mão de obra estimada. Mostramos os títulos a pagar em separado, sem somá-los ao custo. Para comparar, selecione toda a equipe e meses completos com títulos vinculados ao contrato ou à OS.</p>
      <DataTable rotulo="Estimativa por contrato" linhas={contratos} chave={c=>c.id} vazio="Sem atendimentos para estimar a margem." colunas={[
        {id:'id',titulo:'Contrato',celula:c=>c.id?c.id.slice(0,8):'Vínculo a conferir'},
        {id:'os',titulo:'OS',celula:c=>c.os,tipo:'numero'},
        {id:'custo',titulo:'Mão de obra',celula:c=>c.incompleto?'Incompleta':dinheiro(c.custo),tipo:'numero'},
        {id:'receita',titulo:'A receber',celula:c=>dinheiro(perfil?null:c.receita),tipo:'numero'},
        {id:'pagar',titulo:'A pagar',celula:c=>dinheiro(perfil?null:c.pagar),tipo:'numero'},
        {id:'margem',titulo:'Margem estimada',celula:c=>dinheiro(perfil?null:c.margem),tipo:'numero'}
      ]}/>
    </section>}
  </div>;
}

function Deslocamentos({dados,perfil,inicio,fim,salvar,ordens}:Omit<Props,'db'>&{ordens:Ordem[]}){
  const [id,selecionar]=useState(perfil),[erro,falha]=useState(''),[ocupado,aguardar]=useState(false);
  const trechos=dados.trechos.filter(t=>(!perfil||t.perfil===perfil)&&diaCivil(t.inicio)<=fim&&diaCivil(t.fim)>=inicio);
  async function gravar(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(ocupado)return;
    const form=e.currentTarget,campos=new FormData(form),valor=(n:string)=>String(campos.get(n)??'').trim();
    const instante=(n:string)=>instanteLocal(valor(n).slice(0,10),valor(n).slice(11));
    aguardar(true);falha('');
    try{
      if(!valor('viagem'))return falha('Informe a referência da viagem.');
      const a=instante('inicio'),b=instante('fim');
      if(a>=b)return falha('Confira o início e o fim do deslocamento.');
      if(dados.trechos.some(t=>t.perfil===id&&Date.parse(t.inicio)<Date.parse(b)&&Date.parse(t.fim)>Date.parse(a)))
        return falha('Este período já tem um trecho para a pessoa selecionada.');
      await salvar('trecho',{perfil:id,inicio:a,fim:b,os:valor('os'),viagem:valor('viagem')});
      form.reset();selecionar(perfil);
    }catch{falha('Não foi possível confirmar o trecho. Confira os dados e a conexão antes de repetir.')}
    finally{aguardar(false)}
  }
  return <section className="panel">
    <h3>Trechos de viagem</h3>
    <p className="muted">Informe os horários de Brasília. O trecho serve apenas para comparar o deslocamento com a jornada.</p>
    <form className="pi-campos" onSubmit={gravar}>
      <label>Funcionário<select value={id} required onChange={e=>selecionar(e.target.value)}>
        <option value="">Selecione</option>{dados.pessoas.filter(p=>p.ativo&&(!perfil||p.id===perfil)).map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}
      </select></label>
      <label>Início do trecho<input name="inicio" required type="datetime-local" min={inicio+'T00:00'} max={fim+'T23:59'}/></label>
      <label>Fim do trecho<input name="fim" required type="datetime-local"/></label>
      <label>Viagem<input name="viagem" required maxLength={80} placeholder="Referência da viagem"/></label>
      <label>Atendimento<select name="os" key={id}><option value="">Sem vínculo</option>{ordens.filter(o=>o.pessoas.includes(id)).map(o=>
        <option key={o.ref} value={o.ref}>{rotulo(o.ref)} · {br(o.dia)}</option>)}</select></label>
      <button className="mv-botao mv-botao-destaque" disabled={ocupado||!id}>Registrar trecho</button>
    </form>
    {erro&&<p role="alert">{erro}</p>}
    {trechos.length>0&&<ul>{trechos.map((t,i)=><li key={i}>{nome(dados,t.perfil)} · {t.viagem} · {t.os?rotulo(t.os):'Sem OS'} · {formatoInstante.format(Date.parse(t.inicio))} a {formatoInstante.format(Date.parse(t.fim))}</li>)}</ul>}
  </section>;
}
