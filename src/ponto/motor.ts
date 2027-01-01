import type { Dados, Dia, Jornada, Pedido, Turno } from './modelo.ts'

type Batida = Dia['marcas'][number]
type Par = [number,number]
const hora = 3600000
const dia = 24*hora
const civil = new Intl.DateTimeFormat('sv-SE', {
  timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
})
const dataDe = (ms:number) => civil.format(ms).slice(0,10)
const somar = (data:string, n:number) => new Date(Date.parse(data)+n*dia).toISOString().slice(0,10)
const valida = (data:string) => /^\d{4}-\d{2}-\d{2}$/.test(data) && Number.isFinite(Date.parse(data)) && somar(data,0)===data
const diaSemana = (data:string) => new Date(data).getUTCDay()

function relogio(hhmm:string):number {
  if(!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(hhmm)) throw new RangeError('Horário inválido')
  const [h,m,s=0] = hhmm.split(':').map(Number)
  return h*hora+m*60000+s*1000
}

// O fuso do computador do funcionário não participa da conversão.
function local(data:string, ms=0):number {
  const alvo=Date.parse(data)+ms
  let valor=alvo+3*hora
  for(let i=0;i<3;i++){
    const convertido=Date.parse(civil.format(valor).replace(' ','T')+'Z')
    if(convertido===alvo) return valor
    valor+=alvo-convertido
  }
  throw new RangeError('Horário civil inexistente em America/Sao_Paulo')
}

export function instanteLocal(data:string, hhmm:string):string {
  if(!valida(data)) throw new RangeError('Data inválida')
  return new Date(local(data,relogio(hhmm))).toISOString()
}

export function modeloMove(inicio='2026-12-01'):Jornada {
  const semana=Array.from({length:7},(_,i):Turno|null=>i===0||i===6 ? null : {
    entrada:'08:00',saida:i===5?'17:00':'18:00',intervalos:[['12:00','13:00']]
  })
  return {id:'move44',perfil:'',nome:'Move • 44 horas',inicio,semana,horas:44,pre:false,
    compensar:true,acordo:'',tolerancia:5,limite:10,extra:50,extraFeriado:100,noturno:20,
    banco:false,criado:instanteLocal(inicio,'00:00')}
}

// Instantes crescentes relativos à meia-noite da data de entrada. Não se
// acrescenta um dia a uma pausa apenas porque a anterior está fora de ordem.
function horarios(t:Turno):number[] {
  if([t.entrada,t.saida,...t.intervalos.flat()].some(h=>h.length!==5)) throw new RangeError('Use HH:mm')
  const inicio=relogio(t.entrada)
  const deslocar=(s:string)=>{
    const h=relogio(s)
    return h<inicio?h+dia:h
  }
  const pontos=[inicio,...t.intervalos.flatMap(([a,b])=>[deslocar(a),deslocar(b)]),deslocar(t.saida)]
  if(pontos.some((p,i)=>i>0&&p<=pontos[i-1])) throw new RangeError('Horários incompatíveis')
  return pontos
}

function pares(ms:number[]):Par[] {
  const resultado:Par[]=[]
  for(let i=0;i+1<ms.length;i+=2) resultado.push([ms[i],ms[i+1]])
  return resultado
}
const duracao=(blocos:Par[])=>blocos.reduce((s,[a,b])=>s+b-a,0)
const totalDia=(t:Turno|null)=>t?duracao(pares(horarios(t))):0
const acima=(v:number,min:number)=>Number.isFinite(v)&&v>=min

function validadeBanco(j:Jornada) {
  if(!j.acordo?.trim() || !j.vencimento || !valida(j.vencimento) || j.vencimento<j.inicio) return false
  if(j.modalidade!=='individual'&&j.modalidade!=='coletivo') return false
  // Equivalente a date + interval no PostgreSQL, incluindo fins de mês.
  const [ano,mes,numero]=j.inicio.split('-').map(Number)
  const destino=mes-1+(j.modalidade==='individual'?6:12)
  const ultimo=new Date(Date.UTC(ano,destino+1,0)).getUTCDate()
  return Date.parse(j.vencimento)<=Date.UTC(ano,destino,Math.min(numero,ultimo))
}

export function validarJornada(j:Jornada):string[] {
  const erros:string[]=[]
  if(!j.nome?.trim()) erros.push('Informe o nome da jornada')
  if(!valida(j.inicio)|| (j.fim&&(!valida(j.fim)||j.fim<j.inicio))) erros.push('Vigência inválida')
  if(!Array.isArray(j.semana)||j.semana.length!==7) erros.push('Informe os sete dias da semana')
  else {
    try {
      const total=j.semana.reduce((s,t)=>s+totalDia(t),0)
      if(!total||Math.abs(total-j.horas*hora)>0.5||!Number.isFinite(j.horas)||j.horas>44)
        erros.push('Confira a carga semanal. A escala soma '+(total/hora).toLocaleString('pt-BR')+' h e o limite regular é 44 h')
    } catch { erros.push('Confira a sequência da entrada, dos intervalos e da saída') }
  }
  if(!acima(j.tolerancia,0)||j.tolerancia>5||!acima(j.limite,0)||j.limite>10||j.tolerancia>j.limite)
    erros.push('Tolerância máxima de 5 minutos por marcação e 10 por dia')
  if(!acima(j.extra,50)||!acima(j.extraFeriado,100)||!acima(j.noturno,20))
    erros.push('Reveja os adicionais de hora extra, feriado sem compensação e trabalho noturno')
  if(j.banco&&!validadeBanco(j)) erros.push('Banco exige modalidade, acordo e vencimento dentro do prazo permitido')
  return erros
}

export function alertasJornada(j:Jornada):string[] {
  const alertas:string[]=[]
  if(validarJornada(j).length) return alertas
  const tempos=j.semana.map(totalDia)
  if((j.compensar||tempos.some(ms=>ms>8*hora))&&!j.acordo?.trim())
    alertas.push('Formalize e registre o acordo de compensação aplicável, inclusive para o sábado')
  if(tempos.some(ms=>ms>10*hora)) alertas.push('Jornada superior a 10 h exige revisão do regime aplicável')
  if(j.banco) alertas.push('Confira o prazo do acordo. Limite de 6 meses para individual escrito e de 1 ano para coletivo')
  for(let i=0;i<7;i++){
    const t=j.semana[i]
    if(!t) continue
    const h=horarios(t), seguinte=j.semana[(i+1)%7]
    if(seguinte&&dia+relogio(seguinte.entrada)-h.at(-1)!<11*hora)
      alertas.push('Escala sem 11 h de descanso entre jornadas')
    if(duracao(pares(h.slice(1)))<intervaloMinimo(tempos[i]))
      alertas.push('Confira o intervalo previsto e a existência de instrumento aplicável')
  }
  if(tempos.every(Boolean)) alertas.push('Confira o descanso semanal')
  return [...new Set(alertas)]
}

export function jornada(dados:Dados, perfil:string, data:string):Jornada {
  // A regra temporária expira sem modificar a versão anterior.
  const aplicaveis=dados.jornadas.filter(j=>(!j.perfil||j.perfil===perfil)&&j.inicio<=data&&(!j.fim||j.fim>=data))
  aplicaveis.sort((a,b)=>Number(!!b.perfil)-Number(!!a.perfil)
    || b.inicio.localeCompare(a.inicio)||Date.parse(b.criado)-Date.parse(a.criado)||b.id.localeCompare(a.id))
  return aplicaveis[0]??modeloMove()
}

const intervaloMinimo=(ms:number)=>ms>6*hora?hora:ms>4*hora?15*60000:0

type Escala = {j:Jornada, plano:number[], pre:boolean, semVinculo:boolean}
type Registro = {marcas:Batida[], pausa?:Pedido, avisos:string[], pendente:boolean}
function ordenar(a:Batida,b:Batida){
  return Date.parse(a.instante)-Date.parse(b.instante)||(a.nsr??0)-(b.nsr??0)
}

function organizar(dados:Dados,perfil:string,primeiro:string,fim:string,escala:(data:string)=>Escala) {
  const dias=new Map<string,Registro>()
  function registro(data:string) {
    if(!dias.has(data)) dias.set(data,{marcas:[],avisos:[],pendente:false})
    return dias.get(data)!
  }
  const pedidos=dados.pedidos.filter(p=>p.perfil===perfil)
  const aprovados=pedidos.filter(p=>p.status==='aprovado').sort((a,b)=>
    Date.parse(a.decidido||a.criado)-Date.parse(b.decidido||b.criado)||a.id.localeCompare(b.id))
  const originais=new Map<number,Batida>()
  for(const m of dados.marcas) if(m.perfil===perfil)
    originais.set(m.nsr,{instante:m.instante,nsr:m.nsr,fonte:'O',tipo:'E'})

  for(const p of pedidos) if(p.status==='pendente'){
    registro(p.data).pendente=true
    registro(p.data).avisos.push('Solicitação pendente de aprovação')
  }
  const inclusoes:Batida[]=[]
  const substituicoes=new Map<number,Batida>()
  for(const p of aprovados) {
    if(p.acao==='intervalo') registro(p.data).pausa=p
    if(p.acao==='incluir'){
      const anterior=p.substitui&&inclusoes.find(m=>m.inclusao===p.substitui)
      if(anterior&&dataDe(Date.parse(anterior.instante))===p.data)anterior.tipo='D'
      inclusoes.push({inclusao:p.id,fonte:'I',tipo:'E',instante:instanteLocal(p.data,p.hora),motivo:p.motivo})
    }
    if(p.acao!=='substituir'&&p.acao!=='desconsiderar') continue
    const m=p.nsr&&originais.get(p.nsr)
    if(!m){registro(p.data).avisos.push('Correção sem marcação original correspondente');continue}
    m.tipo='D'
    m.motivo=p.motivo
    substituicoes.delete(p.nsr!)
    if(p.acao==='substituir')
      substituicoes.set(p.nsr!,{fonte:'I',tipo:'E',instante:instanteLocal(p.data,p.hora),nsr:p.nsr,motivo:p.motivo})
  }

  // Atribui cada registro uma única vez. A consulta de só um dia ou só um
  // mês também considera a entrada da véspera e a saída no dia seguinte.
  const desde=somar(primeiro,-1), ate=somar(fim,1)
  const todas=[...originais.values(),...inclusoes,...substituicoes.values()].sort(ordenar)
  for(const m of todas){
    const ms=Date.parse(m.instante)
    let data=dataDe(ms)
    if(data<desde||data>ate) continue
    const ontem=somar(data,-1)
    const antes=escala(ontem).plano, hoje=escala(data).plano
    const corte=local(data)
    const fimAnterior=antes.at(-1)
    const abertura=hoje[0]??corte+12*hora
    const anteriores=registro(ontem).marcas.filter(r=>r.tipo!=='D')
    const ultima=anteriores.at(-1)
    const aberto=anteriores.length%2===1
    if(fimAnterior!==undefined && fimAnterior>=corte &&
       (ms<=fimAnterior || (aberto && ms<(fimAnterior+abertura)/2))){
      data=ontem
    } else if(aberto && ultima && ms<Math.min(corte+8*hora,abertura-hora)
       && ms-Date.parse(ultima.instante)<=12*hora && (!fimAnterior||fimAnterior<corte)){
      // Retorno de emergência iniciado fora da escala. Exigir conferência.
      data=ontem
      registro(data).avisos.push('Conferir atendimento externo ou jornada atravessando a meia-noite')
    } else if(ms>=corte+23*hora){
      const amanha=somar(data,1)
      const proxima=escala(amanha).plano[0]
      if(!aberto && proxima!==undefined && proxima-ms<=hora) data=amanha
    }
    registro(data).marcas.push(m)
  }
  return registro
}

// A pré-assinalação só integra o tratamento. Uma pausa real informada tem
// prioridade e não pode suprimir marcações manuais sem decisão específica.
function tratar(data:string, registro:Registro, e:Escala):number[] {
  const {marcas,pausa,avisos}=registro
  const efetivas=marcas.filter(m=>m.tipo!=='D')
  const a=efetivas[0], b=efetivas[1]
  if(efetivas.length===2 && (pausa||e.pre)){
    const previstas=pares(e.plano.slice(1,-1))
    const [inicio,fim]=[Date.parse(a.instante),Date.parse(b.instante)]
    let incluir=previstas
    if(pausa){
      let saida=relogio(pausa.hora)
      if(e.plano.length && e.plano.at(-1)!>=local(somar(data,1)) && local(data,saida)<e.plano[0]) saida+=dia
      let volta=relogio(pausa.retorno!)
      if(volta<saida%dia) volta+=dia
      if(saida>=dia) volta+=dia
      incluir=[[local(data,saida),local(data,volta)]]
    }
    for(const [x,y] of incluir){
      if(inicio<x && x<y && y<fim){
        for(const instante of [x,y]) marcas.push({instante:new Date(instante).toISOString(),tipo:'E',
          pausa:true,fonte:pausa?'I':'P',motivo:pausa?.motivo||'Intervalo pré-assinalado'})
      }else if(pausa) avisos.push('Intervalo informado incompatível com as marcações')
    }
    marcas.sort(ordenar)
  } else if(pausa) avisos.push('Conferir intervalo informado e marcações manuais')
  const pontos:number[]=[]
  for(const m of marcas){
    if(m.tipo==='D') continue
    const ms=Date.parse(m.instante)
    if(pontos.length && ms-pontos.at(-1)!<60000) avisos.push('Possível duplicidade de marcações')
    m.tipo=pontos.length%2?'S':'E'
    pontos.push(ms)
  }
  return pontos
}

type Trecho = {ms:number,feriado:boolean,noite:boolean}
function dividir(blocos:Par[],feriados:Set<string>):Trecho[] {
  const partes:Trecho[]=[]
  if(!blocos.length) return partes
  const primeira=blocos[0][0]
  for(const [inicio,fim] of blocos){
    let cursor=inicio
    while(cursor<fim){
      const data=dataDe(cursor), seguinte=somar(data,1)
      const cinco=local(data,5*hora), vinteDuas=local(data,22*hora)
      const limite=cursor<cinco?cinco:cursor<vinteDuas?vinteDuas:local(seguinte)
      const ate=Math.min(limite,fim)
      const prorrogacao=cursor>=cinco&&primeira<=local(somar(data,-1),22*hora)
      partes.push({ms:ate-cursor,feriado:feriados.has(data),noite:cursor<cinco||cursor>=vinteDuas||prorrogacao})
      cursor=ate
    }
  }
  return partes
}

// Sete unidades por milissegundo comum e oito por milissegundo noturno.
// A razão 3.600 / 3.150 só é convertida para segundos na saída.
function remunerar(d:Dia,partes:Trecho[],j:Jornada,meta:number) {
  const faixas=new Map<number,{segundos:number,percentual:number,noturnos:number}>()
  let normal=0, extra=0
  for(const t of partes){
    const quantidade=t.ms*(t.noite?8:7)
    const base=t.feriado?0:Math.min(quantidade,Math.max(0,meta*7-normal))
    normal+=base
    const excesso=quantidade-base
    if(!excesso) continue
    extra+=excesso
    const percentual=t.feriado?Math.max(100,j.extraFeriado):Math.max(50,j.extra)
    const faixa=faixas.get(percentual)??{segundos:0,percentual,noturnos:0}
    faixa.segundos+=excesso
    if(t.noite) faixa.noturnos+=excesso
    faixas.set(percentual,faixa)
  }
  d.normal=normal/7000
  d.extra=extra/7000
  d.faixas=[...faixas.values()].map(f=>({...f,segundos:f.segundos/7000,noturnos:f.noturnos/7000}))
  d.percentual=d.faixas[0]?.percentual??d.percentual
}

function descansoSemanal(blocos:Par[],inicio:number,agora:number):number|null {
  if(agora<=inicio) return null
  let max=0,anterior=inicio
  for(const [a,b] of blocos){
    if(a>=agora) break
    if(b<=inicio) continue
    max=Math.max(max,a-anterior)
    anterior=Math.max(anterior,b)
  }
  return Math.max(max,agora-anterior)/1000
}

function tolerado(pontos:number[],plano:number[],j:Jornada){
  if(!plano.length||pontos.length!==plano.length) return false
  const variacoes=pontos.map((p,i)=>Math.abs(p-plano[i]))
  return variacoes.every(v=>v<=Math.min(j.tolerancia,5)*60000)
    && variacoes.reduce((s,v)=>s+v,0)<=Math.min(j.limite,10)*60000
}

function estadoDoDia(d:Dia,plano:number[],pontos:number[],agora:number,terminou:boolean,pre:boolean) {
  const n=pontos.length
  if(!n){
    if(d.ausencia) return /f[eé]rias/i.test(d.ausencia)?'Férias':'Afastado'
    if(!d.previsto) return d.estado
    if(terminou) return 'Falta'
    if(agora>plano[0]) d.avisos.push('Marcação de entrada ausente')
    return 'Sem marcação'
  }
  if(n%2){
    if(terminou) {
      d.avisos.push('Marcação de saída ausente')
      return 'Inconsistente'
    }
    if(n===1&&pre&&pares(plano.slice(1,-1)).some(([a,b])=>a<=agora&&agora<b)) return 'Em intervalo'
    if(!pre && n<plano.length-1 && agora>plano[n]) d.avisos.push('Conferir marcação de intervalo')
    return 'Em jornada'
  }
  if(!terminou&&n<plano.length&&pontos[n-1]<plano.at(-1)!-hora){
    if(agora>plano[n]) d.avisos.push('Marcação de retorno ausente')
    return 'Em intervalo'
  }
  return 'Encerrada'
}

export function pausaAutomatica(d:Dados,perfil:string,data:string,j=jornada(d,perfil,data)){
  const escolha=d.historico?.find(h=>h.tipo==='pausa'&&h.perfil===perfil&&dataDe(Date.parse(h.criado))<=data)
  return escolha?escolha.motivo==='Automático':j.perfil?j.pre:d.pessoas.find(p=>p.id===perfil)?.pre??j.pre
}

export function calcular(dados:Dados,perfil:string,inicio:string,fim:string,agora=dados.agora):Dia[] {
  if(!valida(inicio)||!valida(fim)||inicio>fim) throw new RangeError('Período inválido')
  const agoraMs=Date.parse(agora)
  if(!Number.isFinite(agoraMs)) throw new RangeError('Hora de referência inválida')
  const pessoa=dados.pessoas.find(p=>p.id===perfil)
  const escalas=new Map<string,Escala>()
  const escala=(data:string):Escala=>{
    const anterior=escalas.get(data)
    if(anterior) return anterior
    const j=jornada(dados,perfil,data)
    const semVinculo=data<(pessoa?.admissao||'')||data<(pessoa?.inicioControle||'')
    const turno=semVinculo?null:j.semana[diaSemana(data)]
    const plano=turno?horarios(turno).map(h=>local(data,h)):[]
    const valor={j,plano,semVinculo,pre:pausaAutomatica(dados,perfil,data,j)}
    escalas.set(data,valor)
    return valor
  }
  const feriados=new Set(dados.feriados.map(f=>f.data))
  const primeiro=somar(inicio,-7)
  const registro=organizar(dados,perfil,primeiro,fim,escala)
  const saida:Dia[]=[]
  const historico:Par[]=[]
  const diasTrabalhados:string[]=[]
  let ultimaSaida:number|null=null
  for(let data=primeiro;data<=fim;data=somar(data,1)){
    const e=escala(data)
    const {j,plano}=e
    const r=registro(data)
    const ausencias=dados.ausencias.filter(a=>a.perfil===perfil&&a.inicio<=data&&a.fim>=data)
    const ausencia=ausencias.find(a=>a.abonar)??ausencias[0]
    const feriado=feriados.has(data)
    const previsto=dividir(pares(plano),feriados).reduce((s,t)=>s+(t.feriado?0:t.ms),0)
    const meta=ausencia?.abonar?0:previsto
    const pontos=tratar(data,r,{...e,pre:e.pre&&meta>0})
    const blocos=pares(pontos)
    const madrugada=local(somar(data,1))
    const terminou=agoraMs>=(plano.at(-1)??madrugada)
    const bancoAtivo=j.banco&&validadeBanco(j)&&data<=j.vencimento!
    const d:Dia={
      data,estado:feriado?'Feriado':'Folga',marcas:r.marcas,previsto:meta/1000,
      ausencia:ausencia?.tipo,trabalhado:duracao(blocos)/1000,normal:0,extra:0,
      percentual:feriado?Math.max(100,j.extraFeriado):Math.max(50,j.extra),
      atraso:0,antecipada:0,falta:0,intervalo:duracao(pares(pontos.slice(1)))/1000,
      noturno:0,reduzida:0,banco:0,bancoAtivo,adicionalNoturno:Math.max(20,j.noturno),
      descanso:null,avisos:r.avisos,
      blocos:blocos.map(([a,b])=>({inicio:new Date(a).toISOString(),fim:new Date(b).toISOString()}))
    }
    d.estado=estadoDoDia(d,plano,pontos,agoraMs,terminou,e.pre)
    if(ausencias.length>1) d.avisos.push('Afastamentos sobrepostos')
    if(ausencia&&pontos.length) d.avisos.push('Marcação durante ausência')
    if(e.semVinculo&&pontos.length) d.avisos.push('Marcação anterior ao início do vínculo')
    if(j.banco&&!bancoAtivo) d.avisos.push('Banco suspenso. Confira o acordo e o vencimento')

    const partes=dividir(blocos,feriados)
    d.feriado=partes.reduce((s,t)=>s+(t.feriado?t.ms:0),0)/1000
    d.noturno=partes.reduce((s,t)=>s+(t.noite?t.ms:0),0)/1000
    d.reduzida=d.noturno*8/7
    const tolerancia=meta>0&&!d.feriado&&tolerado(pontos,plano,j)
    remunerar(d,tolerancia?dividir(pares(plano),feriados):partes,j,meta)
    const fechada=d.estado==='Encerrada'
    if(meta&&pontos.length&&!tolerancia){
      d.atraso=Math.max(0,pontos[0]-plano[0])/1000
      if(fechada) d.antecipada=Math.max(0,plano.at(-1)!-pontos.at(-1)!)/1000
      if(pontos.length===plano.length){
        for(let i=2;i<pontos.length;i+=2) d.atraso+=Math.max(0,pontos[i]-plano[i])/1000
      }
    }
    if(terminou&&!pontos.length&&meta){
      d.falta=meta/1000
      if(!ausencia) d.avisos.push('Marcações ausentes')
    }
    if(fechada){
      const equivalentes=d.trabalhado-d.noturno+d.reduzida
      if(d.intervalo*1000<intervaloMinimo(equivalentes*1000)) d.avisos.push('Intervalo insuficiente')
      if(pontos.length<plano.length&&meta) d.avisos.push('Conferir marcações ausentes de intervalo')
    }
    if(d.extra>7200||d.trabalhado>36000) d.avisos.push('Excesso de jornada')
    if(bancoAtivo&&terminou&&!r.pendente&&!d.avisos.some(a=>/duplicidade|incompatível|sem marcação original/.test(a))){
      if(ausencia?.abonar&&/folga compensat/i.test(ausencia.tipo)&&!pontos.length) d.banco=-previsto/1000
      else if(fechada&&!ausencia&&!d.feriado) d.banco=d.normal+d.extra-d.previsto
    }

    if(pontos.length){
      if(ultimaSaida!==null){
        d.descanso=(pontos[0]-ultimaSaida)/1000
        if(d.descanso<11*3600) d.avisos.push('Descanso entre jornadas inferior a 11 h')
      }
      ultimaSaida=pontos.length%2?null:pontos.at(-1)!
      diasTrabalhados.push(data)
    }
    historico.push(...blocos)
    const desde=local(somar(data,-6))
    while(historico.length&&historico[0][1]<=desde) historico.shift()
    d.semanal=descansoSemanal(historico,desde,Math.min(agoraMs,madrugada))
    if(pontos.length&&diasTrabalhados.at(-7)===somar(data,-6)) d.avisos.push('Sétimo dia consecutivo de trabalho')
    if(madrugada<=agoraMs&&d.semanal!==null&&d.semanal<86400) d.avisos.push('Descanso semanal inferior a 24 h')
    d.avisos=[...new Set(d.avisos)]
    if(data>=inicio) saida.push(d)
  }
  return saida
}
