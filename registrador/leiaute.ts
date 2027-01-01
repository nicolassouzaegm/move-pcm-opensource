// Formatação fiscal. O registro original mantém precisão e fuso, o DH do MTE fixa segundos em 00.
import type { Config } from '../src/ponto/modelo.ts'
import {interno} from './ambiente.ts'
export const versao = interno?'0.1.0-interno.1':'0.1.0-teste.1'
export const aviso = interno?'Move Ponto':'TESTE · SEM VALIDADE JURÍDICA OU FISCAL'
export const assinatura = 'ASSINATURA_DIGITAL_EM_ARQUIVO_P7S'.padEnd(100)
export const digitos = (s = '') => String(s ?? '').replace(/\D/g,'')
export const br = (s:string) => s?.slice(0,10).split('-').reverse().join('/') || 'Pendente'
export class ErroDocumento extends Error {}
const local = new Intl.DateTimeFormat('en-US', { timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZoneName:'longOffset' })
export function instante(valor:string) {
  if (!/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d.*(Z|[+-]\d\d:?\d\d)$/.test(valor) || !Number.isFinite(Date.parse(valor))) throw new ErroDocumento('Instante inválido ou sem fuso.')
  const p=Object.fromEntries(local.formatToParts(new Date(valor)).map(x=>[x.type,x.value]))
  const data=[p.year,p.month,p.day].join('-'), hora=p.hour+':'+p.minute, fuso=p.timeZoneName.slice(3).replace(':','')
  return {data,hora,segundo:p.second,fuso,dh:data+'T'+hora+':00'+fuso}
}
export function validarDH(valor:string) {
  if(!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:00[+-]\d{4}$/.test(valor) || instante(valor).dh!==valor) throw new ErroDocumento('Campo de data, hora ou fuso inválido.')
}
export function periodo(inicio:string,fim:string) {
  for (const s of [inicio,fim]) {
    if (!/^\d{4}-\d\d-\d\d$/.test(s) || !Number.isFinite(Date.parse(s)) || new Date(s).toISOString().slice(0,10)!==s) throw new ErroDocumento('Data inválida.')
  }
  if (fim<inicio) throw new ErroDocumento('Período invertido.')
}
export function latin1(s:string) {
  if (/[^\u0000-\u00ff]/.test(s)) throw new ErroDocumento('Caractere fora de ISO-8859-1.')
  return Uint8Array.from(s,c=>c.charCodeAt(0))
}
export function linhas(texto:string[]) {
  if (texto.some(s=>!s || /[\r\n]/.test(s))) throw new ErroDocumento('Quebra de linha inválida.')
  return latin1([...texto,assinatura,''].join('\r\n'))
}
export function ler(bytes:Uint8Array) {
  let s=''
  for(let i=0;i<bytes.length;i+=8192) s+=String.fromCharCode(...bytes.subarray(i,i+8192))
  const itens=s.split('\r\n')
  if (itens.pop()!=='' || itens.pop()!==assinatura || itens.some(s=>!s || /[\r\n]/.test(s))) throw new ErroDocumento('Fim de linha ou assinatura inválida.')
  return itens
}
// Na prévia, campos incompletos ficam vazios e a pendência acompanha o arquivo.
export function contexto(c:Config){
  const pendencias=new Set<string>()
  function campo(valor:unknown,max:number,nome:string,opcional=false) {
    const s=String(valor??'').trim().normalize('NFC')
    if ((!opcional && !s) || /[^\x20-\x7e\xa0-\xff]|[|]/.test(s) || s.length>max) pendencias.add('Conferir '+nome+'.')
    return s.replace(/[^\x20-\x7e\xa0-\xff]|[|]/gu,' ').slice(0,max)
  }
  function identificador(valor:string,nomes:string,tamanhos:number[]=[11,14]){
    const n=String(valor??'').replace(/[.\s\/-]/g,'').toUpperCase()
    if (tamanhos.includes(n.length) && (/^\d+$/.test(n) || /^[A-Z0-9]{12}\d{2}$/.test(n))) return n
    pendencias.add('Conferir '+nomes+'.')
    return ''
  }
  const empresa=identificador(c.cnpj,'CNPJ ou CPF do empregador')
  const desenvolvedor=identificador(c.documento,'CNPJ ou CPF do desenvolvedor')
  const inpi=digitos(c.inpi)
  if (!inpi || inpi.length>17 || !c.registro || !c.certificado) pendencias.add('Registro e certificado do INPI pendentes de comprovação.')
  return {pendencias,campo,identificador,empresa,desenvolvedor,inpi:inpi.length<=17?inpi:''}
}
export function tipoId(doc:string) { return doc.length===11?'2':doc.length===14?'1':'' }
export type Arquivo={nome:string,bytes:Uint8Array,pendencias:string[]}
