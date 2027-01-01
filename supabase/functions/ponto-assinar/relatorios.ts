import type {Dados,Pessoa,Turno} from '../../../src/ponto/modelo.ts'
import {jornada} from '../../../src/ponto/motor.ts'
import {papel} from '../../../registrador/pdf.ts'
import {instante,br,versao} from '../../../registrador/leiaute.ts'
import {apuracao} from './aej.ts'

const duracao=(s:number)=>{
  const n=Math.round(Math.abs(s))
  return (s<0?'-':'')+[Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,'0')).join(':')
}
function turno(t:Turno|null) {
  return t?[t.entrada,...t.intervalos.flat(),t.saida].map(v=>v.slice(0,5)).join(' · '):'Folga'
}
export async function espelho(logo:string,d:Dados,pessoa:Pessoa,inicio:string,fim:string) {
  const {dias,fechamento}=apuracao(d,pessoa.id,inicio,fim)
  const p=await papel(logo,'Espelho de Ponto Eletrônico',d.agora)
  p.empresa(d.config)
  p.secao('Trabalhador   /   '+br(inicio)+' a '+br(fim))
  p.info('Nome e CPF',pessoa.nome+'   ·   '+(pessoa.cpf||'CPF pendente'))
  p.info('Admissão e função',br(pessoa.admissao)+'   ·   '+(pessoa.cargo||'Função pendente'))
  p.info('Conferência',fechamento?'Fechado em '+br(instante(fechamento.criado).data)+(fechamento.ciencia?' · Ciência em '+br(instante(fechamento.ciencia).data):' · Ciência pendente'):'Apuração provisória')
  const total=(f:(dia:typeof dias[number])=>number)=>duracao(dias.reduce((s,dia)=>s+f(dia),0))
  p.info('Trabalho e extras',total(x=>x.trabalhado)+' trabalhadas   ·   '+total(x=>x.extra)+' extras')
  p.info('Noturno e banco',total(x=>x.noturno)+' no período noturno   ·   '+total(x=>x.banco)+' em banco')
  p.paragrafo('E = entrada, S = saída, D = desconsiderada. O = original, P = pré-assinalada, I = incluída no tratamento. A duração equivalente considera a redução da hora noturna. +1 e -1 indicam mudança de dia.')
  const linha=p.tabela(['Data','Jornada contratual','Marcações e tratamento','Trabalho','Equivalente','Extras'],[44,115,195,55,60,50])
  for(const x of dias) {
    const j=jornada(d,pessoa.id,x.data),t=j.semana[new Date(x.data).getUTCDay()]
    const marcas=x.marcas.map(m=>{
      const dt=instante(m.instante)
      return m.tipo+'/'+m.fonte+' '+dt.hora+(dt.data===x.data?'':dt.data>x.data?'+1':'-1')+(m.nsr?' #'+m.nsr:'')+(m.motivo&&m.fonte!=='P'?' ('+m.motivo+')':'')
    })
    linha([br(x.data).slice(0,5),turno(t)+' · '+j.horas+' h/sem',marcas.join('    ')||(x.ausencia?'Ausência':x.estado),duracao(x.trabalhado),duracao(x.trabalhado-x.noturno+x.reduzida),duracao(x.extra)])
  }
  linha(['Total',total(x=>x.previsto),'',total(x=>x.trabalhado),total(x=>x.trabalhado-x.noturno+x.reduzida),total(x=>x.extra)])
  p.secao('Faltas e horas extras por adicional')
  const detalhe=p.tabela(['Dia','Faltas','50% dia','50% noite','100% dia','100% noite'],[69,90,90,90,90,90])
  const somas=[0,0,0,0,0]
  for(const x of dias){
    const v=[x.falta,...[50,100].flatMap(taxa=>{
      const fs=(x.faixas??[]).filter(f=>f.percentual===taxa)
      const noite=fs.reduce((s,f)=>s+f.noturnos,0)
      return [fs.reduce((s,f)=>s+f.segundos,0)-noite,noite]
    })]
    v.forEach((n,i)=>somas[i]+=n)
    detalhe([br(x.data),...v.map(duracao)])
  }
  detalhe(['Total',...somas.map(duracao)])
  const a=fechamento?.assinatura
  if(a){
    const dt=instante(a.data)
    p.reservar(240)
    p.secao('Assinatura do funcionário')
    p.info('Nome e CPF',a.nome+' · '+a.cpf)
    p.info('Data e hora',br(dt.data)+' às '+dt.hora+' '+dt.fuso)
    await p.assinatura(a.foto)
  }
  return p.salvar(false)
}
export async function atestado(logo:string,d:Dados) {
  const c=d.config,p=await papel(logo,'Atestado Técnico e Termo de Responsabilidade',d.agora)
  p.paragrafo('MINUTA. Não atesta conformidade. A declaração prevista no art. 89 da Portaria MTP nº 671/2021 depende da validação de cada programa e das assinaturas qualificadas dos responsáveis.')
  p.secao('Fabricante ou desenvolvedor')
  p.info('Razão social ou nome',c.desenvolvedor)
  p.info('CNPJ ou CPF',c.documento)
  p.secao('Programas sujeitos à verificação')
  p.info('Tipo e identificador','REP-P · Move Ponto · '+versao)
  p.info('Registro no INPI',c.inpi)
  p.info('Certificado do INPI',c.certificado?'Anexo cadastrado, aguardando verificação':'Pendente')
  p.info('Programa de tratamento','PTRP · Move Ponto · 0.1.0-t1')
  p.info('Equipamento REP-C','Marca, modelo, fabricação e certificado de conformidade não se aplicam.')
  p.empresa(c)
  p.secao('Assinaturas individuais pendentes')
  p.info('Responsável legal','Nome, CPF e assinatura qualificada PAdES')
  p.info('Responsável técnico','Nome, CPF e assinatura qualificada PAdES')
  p.paragrafo('Na emissão definitiva, usar o modelo oficial para cada programa. Os signatários devem declarar sua conformidade e ciência das consequências legais, cíveis e criminais de falsa declaração, falso atestado e falsidade ideológica. Manter os documentos disponíveis para a Inspeção do Trabalho.')
  return p.salvar(true)
}
