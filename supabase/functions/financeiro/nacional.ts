import { resultadoTeste, recuperarXmlTeste } from './dominio/retornoNacional.ts';
import { SignedXml } from 'npm:xml-crypto@6.4.0';
import { gzipSync } from 'node:zlib';
import { X509Certificate, createPrivateKey } from 'node:crypto';
import { FiscalErro } from './dps.ts';

const destino='https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional/';
const c14n='http://www.w3.org/TR/2001/REC-xml-c14n-20010315';
export function assinarTeste(dps:string,cert:string,key:string,cnpj:string){
 // Somente XML produzido pelo servidor. Nunca receber XML livre do navegador.
 const id=dps.match(/<infDPS Id="(DPS31277012\d{34})"><tpAmb>2<\/tpAmb>/)?.[1];
 if(!id||!/^\d{14}$/.test(cnpj)||id.slice(11,25)!==cnpj||!dps.includes('<prest><CNPJ>'+cnpj+'</CNPJ>')||/<!|<Signature/.test(dps))
  throw new FiscalErro('Use uma DPS de teste da empresa configurada em Governador Valadares.');
 const x=new X509Certificate(cert);
 if(!x.checkPrivateKey(createPrivateKey(key))||Date.parse(x.validTo)<=Date.now()||Date.parse(x.validFrom)>Date.now())
  throw new FiscalErro('Verifique a validade e o par de chaves do certificado.');
 const sig=new SignedXml({privateKey:key,publicCert:cert,canonicalizationAlgorithm:c14n,
 signatureAlgorithm:'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256'});
 sig.addReference({xpath:"//*[local-name()='infDPS']",transforms:['http://www.w3.org/2000/09/xmldsig#enveloped-signature',c14n],
 digestAlgorithm:'http://www.w3.org/2001/04/xmlenc#sha256'});
 sig.computeSignature(dps);
 return sig.getSignedXml();
}
export async function homologar(dps:string,env:(s:string)=>string,consultar:boolean,reservar:()=>Promise<void>){
 const cert=env('NFSE_A1_CERT_PEM'),key=env('NFSE_A1_KEY_PEM');
 if(env('NFSE_HOMOLOGAR')!=='sim'||env('NFSE_ATIVAR')==='sim'||!cert||!key)throw new FiscalErro('Homologação nacional desabilitada.');
 const id=dps.match(/<infDPS Id="(DPS31277012\d{34})"><tpAmb>2<\/tpAmb>/)?.[1];
 if(!id||id.slice(11,25)!==env('NFSE_CNPJ_TESTE'))throw new FiscalErro('Confira a DPS de teste.');
 const xml=consultar?'':assinarTeste(dps,cert,key,env('NFSE_CNPJ_TESTE'));
 if(!consultar){const {validarXsd}=await import('./dominio/validacaoNacional.ts'); validarXsd(xml,'DPS');}
 const client=Deno.createHttpClient({cert,key});
 try{
  if(!consultar)await reservar();
  return await resultadoTeste(id,consultar,(recurso,method)=>fetch(destino+recurso,{
   client,method,redirect:'error',signal:AbortSignal.timeout(method==='POST'?18000:10000),
   headers:{'Content-Type':'application/json'},
   body:method==='POST'?JSON.stringify({dpsXmlGZipB64:gzipSync(xml).toString('base64')}):undefined
  }));
 }finally{client.close()}
}


// Consulta a mesma DPS, sem POST. Somente devolve documento integralmente validado.
export async function recuperarDocumentoTeste(dps:string,env:(s:string)=>string){
 const cert=env('NFSE_A1_CERT_PEM'),key=env('NFSE_A1_KEY_PEM');
 const pins=env('NFSE_SEFIN_CERT_SHA256_TESTE');
 const id=dps.match(/<infDPS Id="(DPS31277012\d{34})"><tpAmb>2<\/tpAmb>/)?.[1];
 if(env('NFSE_HOMOLOGAR')!=='sim'||env('NFSE_ATIVAR')==='sim'||!cert||!key||!id||id.slice(11,25)!==env('NFSE_CNPJ_TESTE'))
  throw new FiscalErro('Confira a configuração de homologação e a DPS reservada.');
 if(!pins)throw new FiscalErro('Configure o certificado confiável da assinatura SEFIN de homologação antes de recuperar o XML.');
 const client=Deno.createHttpClient({cert,key});
 try{
  const candidato=await recuperarXmlTeste(id,(recurso,method)=>{
   if(method!=='GET')throw new FiscalErro('Recuperação permite somente consulta.');
   return fetch(destino+recurso,{client,method,redirect:'error',signal:AbortSignal.timeout(10000)});
  });
  const {validarDocumentoTeste}=await import('./dominio/validacaoNacional.ts');
  return validarDocumentoTeste(candidato.xml,candidato.chave,dps,pins);
 }catch(e){
  if(e instanceof Error && e.message.startsWith('SEFIN de homologação recusou o acesso'))throw new FiscalErro(e.message);
  throw e;
 }finally{client.close()}
}
