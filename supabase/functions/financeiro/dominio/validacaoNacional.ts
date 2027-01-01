// Validação no servidor. Nunca confia em certificado obtido do próprio retorno.
import { XmlDocument, XsdValidator, XmlBufferInputProvider, xmlRegisterInputProvider, ParseOption } from 'npm:libxml2-wasm@0.7.2';
import { DOMParser, type Element } from 'npm:@xmldom/xmldom@0.9.12';
import { SignedXml } from 'npm:xml-crypto@6.4.0';
import { X509Certificate, createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { Buffer } from 'node:buffer';
import { xsdNacional } from './xsdNacional.ts';
import { chaveTeste } from './retornoNacional.ts';

const NS='http://www.sped.fazenda.gov.br/nfse';
const DS='http://www.w3.org/2000/09/xmldsig#';
const C14N='http://www.w3.org/TR/2001/REC-xml-c14n-20010315';
const RSA256='http://www.w3.org/2001/04/xmldsig-more#rsa-sha256';
const SHA256='http://www.w3.org/2001/04/xmlenc#sha256';
const opcoes=ParseOption.XML_PARSE_NONET|ParseOption.XML_PARSE_NO_XXE;
export const versaoXsd='1.02-20261208-restrita';
export const hashPacoteXsd='1674752917cda3f7d7ba318c4550e2dd9a1c5af93009680f24f42616db4529e3';
const hash=(s:string)=>createHash('sha256').update(s,'utf8').digest('hex');
let schemas:Record<string,Uint8Array>|undefined;
function conferirEntrada(xml:string){
 if(typeof xml!=='string'||!xml||new TextEncoder().encode(xml).length>2000000||/<!DOCTYPE|<!ENTITY/i.test(xml))
  throw Error('XML fiscal vazio, grande ou com declaração proibida.');
}
export function validarXsd(xml:string,tipo:'NFSe'|'DPS'='NFSe'){
 conferirEntrada(xml);
 if(!schemas){
  const arquivos=Object.fromEntries(Object.entries(xsdNacional).map(([n,b64])=>[n,gunzipSync(Buffer.from(b64,'base64'))]));
  if(!xmlRegisterInputProvider(new XmlBufferInputProvider(arquivos)))throw Error('Não foi possível carregar o XSD oficial.');
  schemas=arquivos;
 }
 const nome=tipo+'_v1.02.xsd';
 let doc:XmlDocument|undefined,schema:XmlDocument|undefined,validator:XsdValidator|undefined;
 try{
  schema=XmlDocument.fromString(new TextDecoder().decode(schemas[nome]),{url:nome,option:opcoes});
  validator=XsdValidator.fromDoc(schema);
  doc=XmlDocument.fromString(xml,{option:opcoes});
  validator.validate(doc);
 }catch{throw Error('XML não validado pelo XSD oficial '+versaoXsd+'.');}
 finally{doc?.dispose();validator?.dispose();schema?.dispose();}
}
const parse=(xml:string)=>{
 conferirEntrada(xml);
 const doc=new DOMParser({onError:()=>{throw Error('XML malformado.')}}).parseFromString(xml,'application/xml');
 if(!doc.documentElement)throw Error('XML sem raiz.');
 return doc.documentElement;
};
const filhos=(e:Element,ns:string,nome:string)=>Array.from(e.childNodes).filter(n=>n.nodeType===1&&(n as Element).namespaceURI===ns&&(n as Element).localName===nome) as Element[];
function filho(e:Element,ns:string,nome:string){
 const l=filhos(e,ns,nome);if(l.length!==1)throw Error('Elemento fiscal ausente ou duplicado: '+nome+'.');
 return l[0];
}
const texto=(e:Element,ns:string,nome:string)=>filho(e,ns,nome).textContent??'';
const raiz=(e:Element,nome:string)=>{if(e.namespaceURI!==NS||e.localName!==nome||e.getAttribute('versao')!=='1.02')throw Error('Raiz ou versão fiscal divergente.');return e;};
// Compara a DPS reservada com o conteúdo efetivamente assinado pela SEFIN. Desconsidera
// apenas detalhes de serialização XML (prefixo, xmlns, indentação e ordem de atributos).
function estrutura(e:Element):unknown{
 const attrs=Array.from(e.attributes).filter(a=>a.namespaceURI!=='http://www.w3.org/2000/xmlns/').map(a=>[a.namespaceURI??'',a.localName,a.value]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 const el=Array.from(e.childNodes).filter(n=>n.nodeType===1) as Element[];
 return [e.namespaceURI,e.localName,attrs,el.length?el.map(estrutura):e.textContent??''];
}
function conferirVinculo(inf:Element,chave:string,dpsOriginal:string){
 const dps=raiz(parse(dpsOriginal),'DPS'), original=filho(dps,NS,'infDPS');
 const id=original.getAttribute('Id')??'';
 if(!chaveTeste({chaveAcesso:chave,tipoAmbiente:2,idDps:id},id)||chave[7]!=='2'||chave.slice(40,45)!==id.slice(25,30))
  throw Error('Chave não corresponde à DPS reservada.');
 if(inf.namespaceURI!==NS||inf.localName!=='infNFSe'||inf.getAttribute('Id')!=='NFS'+chave||texto(inf,NS,'ambGer')!=='2')
  throw Error('Identificador ou ambiente gerador da NFS-e divergente.');
 const emit=filho(inf,NS,'emit');
 if(texto(emit,NS,'CNPJ')!==id.slice(11,25))throw Error('Prestador divergente.');
 const recebida=filho(raiz(filho(inf,NS,'DPS'),'DPS'),NS,'infDPS');
 if(texto(original,NS,'tpAmb')!=='2'||texto(recebida,NS,'tpAmb')!=='2'||JSON.stringify(estrutura(original))!==JSON.stringify(estrutura(recebida)))
  throw Error('Conteúdo da DPS retornada diverge da reserva de homologação.');
 const numero=texto(inf,NS,'nNFSe');
 if(!/^\d{1,13}$/.test(numero)||numero.padStart(13,'0')!==chave.slice(23,36))throw Error('Número da NFS-e diverge da chave.');
 return {idDps:id,numero};
}
export function validarDocumentoTeste(xml:string,chave:string,dps:string,fingerprints:string){
 validarXsd(xml);
 const root=raiz(parse(xml),'NFSe');
 const inf=filho(root,NS,'infNFSe');
 const vinculo=conferirVinculo(inf,chave,dps);
 const assinatura=filho(root,DS,'Signature'), signedInfo=filho(assinatura,DS,'SignedInfo');
 const reference=filho(signedInfo,DS,'Reference');
 const algo=(e:Element,n:string)=>filho(e,DS,n).getAttribute('Algorithm');
 if(reference.getAttribute('URI')!=='#NFS'+chave||algo(signedInfo,'CanonicalizationMethod')!==C14N||algo(signedInfo,'SignatureMethod')!==RSA256||algo(reference,'DigestMethod')!==SHA256)
  throw Error('Algoritmos ou referência XMLDSig não permitidos.');
 const transforms=filhos(filho(reference,DS,'Transforms'),DS,'Transform').map(e=>e.getAttribute('Algorithm'));
 if(JSON.stringify(transforms)!==JSON.stringify([DS+'enveloped-signature',C14N]))
  throw Error('Transformações XMLDSig não permitidas.');
 const chaveInfo=filho(assinatura,DS,'KeyInfo');
 const cert64=texto(filho(chaveInfo,DS,'X509Data'),DS,'X509Certificate').replace(/\s/g,'');
 if(!/^[A-Za-z0-9+/]+=*$/.test(cert64)||cert64.length>20000)throw Error('Certificado da assinatura inválido.');
 const cert=new X509Certificate(Buffer.from(cert64,'base64'));
 const fingerprint=cert.fingerprint256.replaceAll(':','').toLowerCase();
 const pins=fingerprints.split(/[,;\s]+/).map(x=>x.replaceAll(':','').toLowerCase()).filter(Boolean);
 if(!pins.length||pins.some(p=>!(/^[0-9a-f]{64}$/).test(p))||!pins.includes(fingerprint))
  throw Error('Certificado SEFIN não consta da lista de confiança configurada.');
 const instante=Date.parse(texto(inf,NS,'dhProc'));
 if(!Number.isFinite(instante)||instante<Date.parse(cert.validFrom)||instante>Date.parse(cert.validTo)||instante>Date.now()+300000)
  throw Error('Certificado fora da validade na data de processamento.');
 const sig=new SignedXml({publicCert:cert.toString(),getCertFromKeyInfo:()=>null});
 sig.loadSignature(assinatura.toString());
 if(!sig.checkSignature(xml))throw Error('Assinatura XMLDSig inválida.');
 const refs=sig.getSignedReferences();
 if(refs.length!==1)throw Error('Quantidade de referências assinadas divergente.');
 // Os dados utilizados precisam vir da referência autenticada, não de uma tag externa.
 const autenticado=conferirVinculo(parse(refs[0]),chave,dps);
 if(autenticado.numero!==vinculo.numero)throw Error('Conteúdo assinado divergente.');
 return {...autenticado,chave,xml,sha256:hash(xml),fingerprint,versaoXsd,hashPacoteXsd};
}
