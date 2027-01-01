// @ts-ignore node-forge é distribuído sem tipos
import forge from 'npm:node-forge@1.6.0';
import {SignedXml} from 'npm:xml-crypto@6.4.0';
import {gzipSync} from 'node:zlib';
import {Buffer} from 'node:buffer';
import {CNPJ} from './fiscal.ts';
import {FiscalErro} from '../financeiro/dps.ts';

export function abrirA1(pfx:string,senha:string){
 if(!pfx||!senha)throw new FiscalErro('Instale o A1 da MOVE no Supabase para liberar a emissão.');
 try{
  const arquivo=forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.decode64(pfx)),senha);
  const bolsas=arquivo.safeContents.flatMap((s:{safeBags:unknown[]})=>s.safeBags);
  for(const {cert} of bolsas){
   if(!cert?.publicKey?.n||!new RegExp('(^|[^0-9])'+CNPJ+'([^0-9]|$)').test(String(cert.subject.getField('CN')?.value||'')))continue;
   const chave=bolsas.find((b:{key?:{n?:{equals:(n:unknown)=>boolean}}})=>b.key?.n?.equals(cert.publicKey.n))?.key;
   if(!chave||cert.validity.notBefore>new Date()||cert.validity.notAfter<=new Date())continue;
   return {cert:forge.pki.certificateToPem(cert) as string,key:forge.pki.privateKeyInfoToPem(forge.pki.wrapRsaPrivateKey(forge.pki.privateKeyToAsn1(chave))) as string,
    validade:(cert.validity.notAfter as Date).toISOString()};
  }
 }catch{throw new FiscalErro('Não foi possível abrir o A1. Confira os segredos do certificado.');}
 throw new FiscalErro('Confira o CNPJ, a chave privada e a validade do A1 da MOVE.');
}
export type A1=ReturnType<typeof abrirA1>;
export function assinar(xml:string,tipo:'infDPS'|'infPedReg',a1:A1,ambiente:'1'|'2'='1'){
 if(!xml.includes('<'+tipo+' Id="')||!xml.includes('<tpAmb>'+ambiente+'</tpAmb>')||/<!|<Signature/.test(xml))throw new FiscalErro('Documento fiscal inválido.');
 const c14n='http://www.w3.org/TR/2001/REC-xml-c14n-20010315';
 const assinatura=new SignedXml({privateKey:a1.key,publicCert:a1.cert,canonicalizationAlgorithm:c14n,
  signatureAlgorithm:'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256'});
 assinatura.addReference({xpath:"//*[local-name()='"+tipo+"']",transforms:['http://www.w3.org/2000/09/xmldsig#enveloped-signature',c14n],
  digestAlgorithm:'http://www.w3.org/2001/04/xmlenc#sha256'});
 assinatura.computeSignature(xml);
 const assinado=assinatura.getSignedXml();
 const conferir=new SignedXml({publicCert:a1.cert,getCertFromKeyInfo:()=>null});
 conferir.loadSignature(assinado.match(/<Signature .*?<\/Signature>/s)![0]);
 if(!conferir.checkSignature(assinado))throw new FiscalErro('Falha na assinatura da MOVE.');
 return gzipSync(Buffer.from(assinado,'utf8')).toString('base64');
}
