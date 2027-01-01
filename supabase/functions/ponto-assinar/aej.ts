import type {Dados,Pessoa,Turno} from '../../../src/ponto/modelo.ts'
import {calcular,jornada} from '../../../src/ponto/motor.ts'
import {interno} from '../../../registrador/ambiente.ts'
import {contexto,instante,linhas,ler,periodo,tipoId,validarDH,ErroDocumento,type Arquivo} from '../../../registrador/leiaute.ts'

const minuto=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3,5))
export function contrato(t:Turno) {
  const pontos=[t.entrada,...t.intervalos.flat(),t.saida]
  const ini=minuto(t.entrada),ordem=pontos.map(x=>minuto(x)+(minuto(x)<ini?1440:0))
  let duracao=0,noturno=0
  for(let i=0;i<ordem.length;i+=2){
    const a=ordem[i],b=ordem[i+1]
    duracao+=b-a
    // Faixa urbana 22h às 5h, inclusive início antes do amanhecer e término no dia seguinte.
    for(const noite of [-120,1320,2760])noturno+=Math.max(0,Math.min(b,noite+420)-Math.max(a,noite))
  }
  return {pontos:pontos.map(x=>x.slice(0,5).replace(':','')),minutos:duracao+noturno/7}
}
export function apuracao(d:Dados,id:string,inicio:string,fim:string) {
  const f=d.fechamentos.find(x=>x.perfil===id && !x.reaberto && x.inicio===inicio && x.fim===fim)
  // Nem um fechamento salvo pelo gestor pode criar ou omitir originais da ARP.
  const apurados=calcular(d,id,inicio,fim,f?.criado??d.agora)
  if(f) {
    const originais=(dia:typeof apurados[number])=>dia.marcas?.filter(m=>m.fonte==='O').map(m=>[m.nsr,m.instante])
    for(const [i,x] of apurados.entries()){
      const y=f.dias[i]
      if(y?.data!==x.data || JSON.stringify(originais(x))!==JSON.stringify(originais(y)))throw new ErroDocumento('O fechamento diverge da ARP. Reabra o período para conferir.')
    }
  }
  return {dias:f?.dias??apurados,fechamento:f}
}

const campos=[0,10,4,4,0,9,3,6,7]
function validarEstrutura(bytes:Uint8Array) {
  const linhas=ler(bytes).map(s=>s.split('|')),rodape=linhas.pop()
  const n=Array(9).fill(0)
  if(linhas[0]?.[9]!=='002'||rodape?.[0]!=='99'||rodape.length!==9)throw new ErroDocumento('Cabeçalho ou trailer AEJ inválido.')
  const vinculos=new Set<string>(),reps=new Set<string>(),horarios=new Set<string>()
  let anterior=0
  for(const r of linhas){
    const t=Number(r[0])
    if(!/^0[1-8]$/.test(r[0]) || t<anterior || (t===4?r.length<7||r.length%2!==1:r.length!==campos[t]))throw new ErroDocumento('Estrutura AEJ inválida.')
    if(t===1){periodo(r[6],r[7]);validarDH(r[8])}
    if(t===2){if(r[2]!=='3')throw new ErroDocumento('REP inválido.');reps.add(r[1])}
    if(t===4&&(!/^\d{1,12}$/.test(r[2])||r.slice(3).some((h,i)=>!(/^(?:[01]\d|2[0-3])[0-5]\d$/.test(h)||i>=2&&!h))))throw new ErroDocumento('Horário contratual inválido.')
    if(t===5)validarDH(r[2])
    if(t===7){
      periodo(r[3],r[3])
      if(!['1','2','3','4'].includes(r[2]))throw new ErroDocumento('Ausência ou movimento inválido.')
    }
    if(t===3)vinculos.add(r[1])
    if(t===4)horarios.add(r[1])
    if(t>=5&&t<=7&&!vinculos.has(r[1]))throw new ErroDocumento('Vínculo ausente no AEJ.')
    if(t===5&&(!['E','S','D'].includes(r[4])||!['O','I','P'].includes(r[6])||r[6]==='O'&&!reps.has(r[3])||r[7]&&!horarios.has(r[7])))throw new ErroDocumento('Referência inválida no AEJ.')
    n[t]++
    anterior=t
  }
  if(n[1]!==1||n[2]!==1||n[8]!==1||n.slice(1).join('|')!==rodape.slice(1).join('|'))throw new ErroDocumento('Totais inválidos no AEJ.')
  return linhas
}
/** Bloqueia o aceite de arquivo incompleto. A simulação é exportada com as pendências no ZIP. */
export function validarAej(bytes:Uint8Array) {
  const linhas=validarEstrutura(bytes),pares=new Map<string,number>()
  const alertas=new Set<string>()
  for(const r of linhas){
    const [t,v]=r
    if(t==='01'&&(!r[2]||!r[5]))alertas.add('Empregador incompleto.')
    if(t==='02'&&!r[3])alertas.add('INPI não informado.')
    if(t==='03'&&(!/^\d{11}$/.test(r[2])||!r[3]))alertas.add('Identificação do trabalhador incompleta.')
    if(t==='05') {
      if((r[4]==='D'||r[6]==='I')&&!r[8])alertas.add('Falta motivo para inclusão ou desconsideração.')
      if(r[4]==='D')continue
      let pos=pares.get(v)??0
      if(r[4]==='E'&&r[5]==='1'){
        if(pos%2)alertas.add('Jornada com marcação ímpar.')
        if(!r[7])alertas.add('Primeira entrada sem horário contratual.')
        pos=0
      }
      if(r[4]!== (pos%2?'S':'E')||Number(r[5])!==Math.floor(pos/2)+1)alertas.add('Par de entrada/saída inconsistente.')
      pares.set(v,pos+1)
    }
    if(t==='07'&&r[2]==='3'&&(!/^\d+$/.test(r[4])||!['1','2'].includes(r[5])))alertas.add('Movimento de banco incompleto.')
    if(t==='08'&&(r.slice(1).some(x=>!x)||!/^\S+@\S+\.\S+$/.test(r[6])))alertas.add('Identificação do PTRP incompleta.')
  }
  if([...pares.values()].some(pos=>pos%2))alertas.add('Jornada com marcação ímpar.')
  return [...alertas]
}
export function aej(d:Dados,pessoas:Pessoa[],inicio:string,fim:string):Arquivo{
  periodo(inicio,fim)
  const c=d.config,{pendencias,campo,identificador,empresa,desenvolvedor,inpi}=contexto(c)
  const grupos:string[][]=Array.from({length:9},()=>[])
  const adicionar=(n:number,...valores:(string|number)[])=>grupos[n].push(['0'+n,...valores].join('|'))
  adicionar(1,tipoId(empresa),empresa,campo(c.caepf,14,'CAEPF',true),campo(c.cno,12,'CNO',true),campo(c.empresa,150,'empregador'),inicio,fim,instante(d.agora).dh,'002')
  adicionar(2,1,3,inpi)
  const turnos=new Map<string,string>()
  function horario(t:Turno) {
    const {pontos,minutos}=contrato(t)
    const chave=pontos.join('|')
    if(!turnos.has(chave)){
      const codigo='H'+(turnos.size+1)
      turnos.set(chave,codigo)
      if(!Number.isInteger(minutos))pendencias.add('Conferir fração de minuto na jornada contratual noturna.')
      adicionar(4,codigo,Math.round(minutos),...pontos,...(pontos.length===2?['','']:[]))
    }
    return turnos.get(chave)!
  }
  if(!pessoas.length)pendencias.add('Nenhum vínculo no período.')
  const cpfs=new Map(d.marcas.map(m=>[m.nsr,m.cpf]))
  const faltaCpf=()=>new ErroDocumento('Falta CPF no vínculo ou nas marcações do período. O AEJ interno não pode ser emitido.')
  for(const [i,p] of pessoas.entries()){
    if(interno&&!/^\d{11}$/.test(p.cpf))throw faltaCpf()
    const id=i+1
    adicionar(3,id,identificador(p.cpf,'CPF do trabalhador',[11]),campo(p.nome,150,'nome do trabalhador'))
    if(pessoas.filter(x=>x.cpf===p.cpf).length>1)adicionar(6,id,campo(p.matricula,30,'matrícula do eSocial'))
    const {dias}=apuracao(d,p.id,inicio,fim)
    for(const dia of dias){
      const ds=new Date(dia.data).getUTCDay(),escala=jornada(d,p.id,dia.data),t=escala.semana[ds]
      const codigo=t?horario(t):''
      let pos=0
      for(const m of dia.marcas){
        if(interno&&m.fonte==='O'&&!/^\d{11}$/.test(cpfs.get(m.nsr!)??''))throw faltaCpf()
        const seq=Math.floor(pos/2)+1
        adicionar(5,id,instante(m.instante).dh,m.fonte==='O'?'1':'',m.tipo,seq,m.fonte,
          m.tipo==='E'&&seq===1?codigo:'',campo(m.motivo,150,'motivo',m.tipo!=='D'&&m.fonte!=='I'))
        if(m.tipo!=='D')pos++
      }
      const motivo=dia.ausencia||''
      if(/^DSR$|descanso semanal/i.test(motivo) || !t&&ds===0&&escala.id==='move44'&&!dia.marcas.length&&!motivo)adicionar(7,id,1,dia.data,'','')
      if(/falta (injustificada|não justificada)/i.test(motivo))adicionar(7,id,2,dia.data,'','')
      else if(dia.falta)pendencias.add('Revisar ausências sem classificação.')
      if(/folga compensatória de feriado/i.test(motivo))adicionar(7,id,4,dia.data,'','')
      if(dia.banco){
        if(!Number.isInteger(dia.banco/60))pendencias.add('Conferir frações de minuto do banco de horas.')
        adicionar(7,id,3,dia.data,Math.trunc(Math.abs(dia.banco)/60),dia.banco>0?'1':'2')
      }
    }
  }
  adicionar(8,interno?'Move Ponto - PTRP INTERNO':'Move Ponto - PTRP TESTE',interno?'0.1.0-i1':'0.1.0-t1',tipoId(desenvolvedor),desenvolvedor,campo(c.desenvolvedor,150,'desenvolvedor'),campo(c.email,50,'e-mail'))
  const bytes=linhas([...grupos.flat(),['99',...grupos.slice(1).map(g=>g.length)].join('|')])
  for(const a of validarAej(bytes))pendencias.add(a)
  return {nome:(interno?'AEJ-INTERNO-':'AEJ-TESTE-')+inicio+'-'+fim+'.txt',bytes,pendencias:[...pendencias]}
}
