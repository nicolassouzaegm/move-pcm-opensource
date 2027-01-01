import type { Dados, Marca } from '../src/ponto/modelo.ts'
import {contexto,instante,linhas,ler,latin1,periodo,digitos,tipoId,validarDH,ErroDocumento,type Arquivo} from './leiaute.ts'

export function crc16(s:string) {
  let crc=0
  for(const byte of latin1(s)) {
    crc^=byte
    for(let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0x8408:0)
  }
  return crc.toString(16).padStart(4,'0').toUpperCase()
}
export async function sha256(s:string) {
  const digest=await crypto.subtle.digest('SHA-256',latin1(s))
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
}
const numero=(n:number)=>String(n).padStart(9,'0')
const cpf12=(s:string)=>digitos(s).padStart(12,'0')
export function dadosMarca(m:Marca) {
  return numero(m.nsr)+'7'+instante(m.instante).dh+cpf12(m.cpf)+instante(m.gravado).dh+'02'+'0'
}
const tamanhos:Record<string,number>={'1':302,'2':331,'4':73,'5':118,'6':36,'7':137}
const trailer=(n:number[])=>'999999999'+n.slice(2,8).map(numero).join('')+'9'
/** Verificação dos bytes serializados. A cadeia de um recorte começa no hash precedente da ARP. */
export async function validarAfd(bytes:Uint8Array,anterior='') {
  const arquivo=ler(bytes),rodape=arquivo.pop(),n=Array(8).fill(0)
  if(!arquivo[0]?.startsWith('0000000001') || arquivo[0].slice(250,253)!=='004') throw new ErroDocumento('Cabeçalho AFD inválido.')
  periodo(arquivo[0].slice(206,216),arquivo[0].slice(216,226))
  validarDH(arquivo[0].slice(226,250))
  let ultimo=0
  for(const [i,s] of arquivo.entries()) {
    const tipo=s[9],nsr=Number(s.slice(0,9))
    if(s.length!==tamanhos[tipo] || !/^\d{9}/.test(s) || (i>0 && (tipo==='1' || nsr<=ultimo))) throw new ErroDocumento('NSR ou tamanho inválido no AFD.')
    if(['1','2','4','5'].includes(tipo) && crc16(s.slice(0,-4))!==s.slice(-4)) throw new ErroDocumento('CRC inválido no AFD.')
    if(i>0)validarDH(s.slice(10,34))
    if(tipo==='4')validarDH(s.slice(34,58))
    if(tipo==='5'&&!['I','A','E'].includes(s[34]))throw new ErroDocumento('Operação de trabalhador inválida.')
    if(tipo==='6'&&!['02','07','08'].includes(s.slice(34)))throw new ErroDocumento('Evento sensível inválido.')
    if(tipo==='7') {
      validarDH(s.slice(46,70))
      if(!/^0\d{11}$/.test(s.slice(34,46))||s.slice(70,73)!=='020')throw new ErroDocumento('Identificação da marcação inválida.')
      const hash=await sha256(s.slice(0,73)+anterior)
      if(hash!==s.slice(73)) throw new ErroDocumento('Hash de marcação divergente no AFD. Confira a ARP.')
      anterior=hash
    }
    ultimo=nsr
    n[+tipo]++
  }
  if(rodape!==trailer(n))throw new ErroDocumento('Totais inválidos no AFD.')
}
export async function afd(d:Dados,inicio:string,fim:string):Promise<Arquivo> {
  periodo(inicio,fim)
  const c=d.config,{pendencias,campo,identificador,empresa,desenvolvedor,inpi}=contexto(c)
  const fix=(v:unknown,w:number,nome:string,opcional=false)=>campo(v,w,nome,opcional).padEnd(w)
  const id=(valor:string)=> (tipoId(valor)+valor.padEnd(14)).padStart(15)
  const crc=(s:string)=>s+crc16(s)
  const ns=Array(8).fill(0)
  const registros=[crc('0000000001'+id(empresa)+fix(c.cno||c.caepf,14,'CNO ou CAEPF',true)+fix(c.empresa,150,'empregador')+inpi.padEnd(17)+inicio+fim+instante(d.agora).dh+'004'+id(desenvolvedor)+' '.repeat(30))]
  let anterior='',ultimo=0
  for(const e of [...d.eventos].sort((a,b)=>a.nsr-b.nsr)) {
    if(!Number.isSafeInteger(e.nsr)||e.nsr!==ultimo+1||e.nsr>=999999999) throw new ErroDocumento('A sequência da ARP está incompleta.')
    ultimo=e.nsr
    const dt=instante(e.instante),v=e.dados,t=e.tipo
    if(dt.data<inicio) { if(t===7)anterior=v.hash; continue }
    if(dt.data>fim) continue
    const prefixo=numero(e.nsr)+t
    const autor=()=>identificador(e.autorCpf,'CPF do responsável pelo evento',[11])
    switch(t){
      case 2:{
        const doc=identificador(v.cnpj,'identificador do empregador')
        registros.push(crc(prefixo+dt.dh+autor().padEnd(14)+id(doc)+fix(v.cno||v.caepf,14,'CNO ou CAEPF',true)+fix(v.empresa,150,'razão social')+fix(v.endereco,100,'local de serviço')))
        break
      }
      case 4:
        registros.push(crc(prefixo+instante(v.antes).dh+instante(v.depois).dh+autor().padEnd(11)))
        break
      case 5:{
        if(!['I','A','E'].includes(v.operacao))throw new ErroDocumento('Operação de trabalhador inválida.')
        const cpf=identificador(v.cpf,'CPF do trabalhador',[11])
        registros.push(crc(prefixo+dt.dh+v.operacao+(cpf?cpf12(cpf):' '.repeat(12))+fix(v.nome,52,'nome do trabalhador')+'    '+autor().padEnd(11)))
        break
      }
      case 6:{
        const codigo=String(v.codigo).padStart(2,'0')
        if(!['02','07','08'].includes(codigo))throw new ErroDocumento('Evento sensível inválido.')
        registros.push(prefixo+dt.dh+codigo)
        break
      }
      case 7:{
        if(v.nsr!==e.nsr || Date.parse(v.instante)!==Date.parse(e.instante) || !/^\d{11}$/.test(v.cpf) || (v.coletor??'02')!=='02' || v.online===false || !/^[a-f0-9]{64}$/.test(v.hash))throw new ErroDocumento('Dados de marcação inconsistentes.')
        registros.push(dadosMarca(v as Marca)+v.hash)
        break
      }
      default:throw new ErroDocumento('Tipo de registro incompatível com REP-P.')
    }
    ns[t]++
  }
  const bytes=linhas([...registros,trailer(ns)])
  await validarAfd(bytes,anterior)
  return {bytes,nome:'AFD'+inpi+empresa+'REP_P.txt',pendencias:[...pendencias]}
}
