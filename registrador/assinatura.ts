// Somente para o ensaio. Nenhum caminho deste módulo carrega uma chave ICP-Brasil.
import {Buffer} from 'node:buffer'
import {Certificate,AttributeTypeAndValue,ContentInfo,Attribute,SignedData,SignedAndUnsignedAttributes,EncapsulatedContentInfo,SignerInfo,IssuerAndSerialNumber} from 'pkijs'
import {Integer,Utf8String,ObjectIdentifier,OctetString,UTCTime,Sequence} from 'asn1js'
import {pdflibAddPlaceholder} from '@signpdf/placeholder-pdf-lib'
import {SUBFILTER_ETSI_CADES_DETACHED} from '@signpdf/utils'
import {SignPdf,Signer} from '@signpdf/signpdf'
import type {PDFDocument} from 'pdf-lib'

import {interno} from './ambiente.ts'
const nome=interno?'Move Ponto - certificado temporário':'Move Ponto - TESTE SEM VALIDADE'
const sha=(data:Uint8Array)=>crypto.subtle.digest('SHA-256',new Uint8Array(data))
async function identidade(){
  const {privateKey,publicKey}=await crypto.subtle.generateKey({
    name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'
  },false,['sign','verify'])
  const cert=new Certificate()
  cert.version=2
  const serial=crypto.getRandomValues(new Uint8Array(16))
  serial[0]=(serial[0]&63)|64
  cert.serialNumber=new Integer({valueHex:serial.buffer})
  const cn=new AttributeTypeAndValue({type:'2.5.4.3',value:new Utf8String({value:nome})})
  cert.subject.typesAndValues.push(cn)
  cert.issuer.typesAndValues.push(cn)
  cert.notBefore.value=new Date(Date.now()-60000)
  cert.notAfter.value=new Date(Date.now()+3600000)
  await cert.subjectPublicKeyInfo.importKey(publicKey)
  await cert.sign(privateKey,'SHA-256')
  const digest=await sha(new Uint8Array(cert.toSchema().toBER()))
  return {cert,privateKey,digest}
}
let cache:ReturnType<typeof identidade>|undefined
async function temporaria(){
  if (!cache || (await cache).cert.notAfter.value.getTime()<Date.now()+60000) {
    cache=identidade().catch(e=>{cache=undefined;throw e})
  }
  return cache
}
// RFC 5035, SigningCertificateV2, ESSCertIDv2 com SHA-256 (algoritmo padrão).
const vinculo=(digest:ArrayBuffer)=>new Sequence({value:[new Sequence({value:[new Sequence({value:[new OctetString({valueHex:digest})]})]})]})
export async function cades(bytes:Uint8Array,emPDF=false) {
  const {cert,privateKey,digest}=await temporaria()
  const atributos=[
    new Attribute({type:'1.2.840.113549.1.9.3',values:[new ObjectIdentifier({value:SignedData.ID_DATA})]}),
    new Attribute({type:'1.2.840.113549.1.9.4',values:[new OctetString({valueHex:await sha(bytes)})]}),
    new Attribute({type:'1.2.840.113549.1.9.16.2.47',values:[vinculo(digest)]})
  ]
  // No PDF o instante da assinatura é associado à chave /M.
  if(!emPDF) atributos.push(new Attribute({type:'1.2.840.113549.1.9.5',values:[new UTCTime({valueDate:new Date()})]}))
  atributos.sort((a,b)=>Buffer.compare(Buffer.from(a.toSchema().toBER()),Buffer.from(b.toSchema().toBER())))
  const assinatura=new SignedData({
    version:1,encapContentInfo:new EncapsulatedContentInfo({eContentType:SignedData.ID_DATA}),certificates:[cert],
    signerInfos:[new SignerInfo({version:1,sid:new IssuerAndSerialNumber({issuer:cert.issuer,serialNumber:cert.serialNumber}),
      signedAttrs:new SignedAndUnsignedAttributes({type:0,attributes:atributos})})]
  })
  await assinatura.sign(privateKey,0,'SHA-256')
  const cms=new ContentInfo({contentType:ContentInfo.SIGNED_DATA,content:assinatura.toSchema(true)})
  return new Uint8Array(cms.toSchema().toBER())
}
/** Confere integridade da simulação, sem atribuir confiança ao certificado temporário. */
export async function verificarTeste(bytes:Uint8Array,assinatura:Uint8Array) {
  try {
    const cms=ContentInfo.fromBER(new Uint8Array(assinatura))
    if(cms.contentType!==ContentInfo.SIGNED_DATA)return false
    const sd=new SignedData({schema:cms.content}),c=sd.certificates?.[0]
    if(!(c instanceof Certificate)||sd.encapContentInfo.eContent || sd.signerInfos.length!==1 || !await c.verify())return false
    const ess=sd.signerInfos[0].signedAttrs?.attributes.find(a=>a.type==='1.2.840.113549.1.9.16.2.47')
    const digest=await sha(new Uint8Array(c.toSchema().toBER()))
    if(!ess||!Buffer.from(vinculo(digest).toBER()).equals(Buffer.from(ess.values[0].toBER())))return false
    return await sd.verify({signer:0,data:new Uint8Array(bytes).buffer,checkChain:false})
  } catch {return false}
}
class AssinadorTeste extends Signer {
  async sign(documento:Buffer) {return Buffer.from(await cades(documento,true))}
}
export async function pades(pdfDoc:PDFDocument) {
  pdflibAddPlaceholder({pdfDoc,reason:interno?'Integridade do arquivo':'Exclusivamente para testes - sem validade',name:nome,location:'BR',contactInfo:'',subFilter:SUBFILTER_ETSI_CADES_DETACHED})
  const bytes=await pdfDoc.save({useObjectStreams:false})
  return new Uint8Array(await new SignPdf().sign(bytes,new AssinadorTeste()))
}
