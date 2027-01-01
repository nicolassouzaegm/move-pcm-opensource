import {zipSync,strToU8} from 'fflate'
import type {Dados} from '../../../src/ponto/modelo.ts'
import {interno} from '../../../registrador/ambiente.ts'
import {afd} from '../../../registrador/afd.ts'
import {cades,verificarTeste} from '../../../registrador/assinatura.ts'
import {comprovante} from '../../../registrador/pdf.ts'
import {aviso,versao,instante,ErroDocumento,periodo,type Arquivo} from '../../../registrador/leiaute.ts'
import {aej} from './aej.ts'
import {espelho,atestado} from './relatorios.ts'

type Pedido={tipo:'afd'|'aej'|'comprovante'|'espelho'|'atestado',perfil:string,inicio:string,fim:string,nsr?:number}
export function pedido(obj:unknown):Pedido {
  if(!obj || typeof obj!=='object' || Array.isArray(obj) || Object.keys(obj).some(k=>!['tipo','perfil','inicio','fim','nsr'].includes(k)))throw new ErroDocumento('Pedido inválido.')
  const p=obj as Pedido
  if(!['afd','aej','comprovante','espelho','atestado'].includes(p.tipo) || typeof p.perfil!=='string')throw new ErroDocumento('Informe o documento e o vínculo.')
  if(p.tipo==='comprovante' && (!Number.isSafeInteger(p.nsr)||Number(p.nsr)<1))throw new ErroDocumento('Marcação inválida.')
  if(['afd','aej','espelho'].includes(p.tipo)) {
    periodo(p.inicio,p.fim)
    if(p.tipo!=='afd' && Date.parse(p.fim)-Date.parse(p.inicio)>365*86400000)throw new ErroDocumento('Divida a apuração em períodos de até 366 dias.')
  }
  return p
}
async function zip(doc:Arquivo) {
  const p7s=await cades(doc.bytes)
  if(!await verificarTeste(doc.bytes,p7s))throw new ErroDocumento('Assinatura inválida.')
  const notas=[aviso,'Move Ponto '+versao,'Certificado temporário, sem confiança ICP-Brasil. Não entregar à fiscalização.','',...doc.pendencias]
  return zipSync({[doc.nome]:doc.bytes,[doc.nome+'.p7s']:p7s,[interno?'LEIA-ME-INTERNO.txt':'LEIA-ME-TESTE.txt']:strToU8(notas.join('\r\n'))},{level:1})
}
function exigirCpf(valor:unknown) {
  if(typeof valor!=='string'||!/^\d{11}$/.test(valor))throw new ErroDocumento('Falta CPF nos registros do período. O AFD interno não pode ser emitido.')
}
export async function emitir(d:Dados,solicitacao:Pedido,logo:string) {
  const {tipo,perfil,nsr,inicio,fim}=pedido(solicitacao)
  const pessoa=d.pessoas.find(p=>p.id===perfil)
  const erro=()=>new ErroDocumento('Documento indisponível para este acesso.')
  if(!d.gestor && perfil!==d.eu)throw erro()
  if(tipo==='comprovante'){
    const marca=d.marcas.find(x=>x.nsr===nsr && x.perfil===perfil)
    if(!marca)throw erro()
    return comprovante(logo,marca,d.config,d.agora)
  }
  if(tipo==='espelho'){
    if(!pessoa)throw erro()
    return espelho(logo,d,pessoa,inicio,fim)
  }
  if(!d.gestor)throw erro()
  if(tipo==='atestado')return atestado(logo,d)
  if(tipo==='afd'){
    if(interno){
      for(const e of d.eventos){
        const data=instante(e.instante).data
        if(data<inicio||data>fim)continue
        if([2,4,5].includes(e.tipo))exigirCpf(e.autorCpf)
        if([5,7].includes(e.tipo))exigirCpf(e.dados.cpf)
      }
    }
    return zip(await afd(d,inicio,fim))
  }
  if(perfil&&!pessoa)throw erro()
  const equipe=pessoa?[pessoa]:d.pessoas.filter(p=>p.ativo||p.cpf||d.marcas.some(m=>m.perfil===p.id))
  return zip(aej(d,equipe,inicio,fim))
}
