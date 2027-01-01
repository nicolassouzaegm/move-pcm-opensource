import { DOMParser, type Element } from 'npm:@xmldom/xmldom@0.9.12';
import {gunzipSync} from 'node:zlib';
import {Buffer} from 'node:buffer';
import type {A1} from './a1.ts';
import {chaveValida, CNPJ, idConsulta, type Resposta} from './fiscal.ts';
import {FiscalErro} from '../financeiro/dps.ts';
import {rootCertificates} from 'node:tls';
import {pedir,TlsErro} from './tls12.ts';

const base='https://sefin.nfse.gov.br/v2/';
const adn='https://adn.nfse.gov.br/',adnTeste='https://adn.producaorestrita.nfse.gov.br/';
const ns='http://www.sped.fazenda.gov.br/nfse';
const baseTeste='https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional/';
export function conectar(a:A1,ambiente:'1'|'2'='1'){
 const buscar=async(endereco:string,envio?:Record<string,string>,ms=15000)=>{
  const url=new URL(endereco);
  let conexao:Deno.TcpConn|undefined,relogio:ReturnType<typeof setTimeout>|undefined,encerrada=false;
  const fechar=()=>{if(encerrada)return;encerrada=true;try{conexao?.close()}catch{ /* já fechada */ }};
  const tarefa=(async()=>{
   const c=conexao=await Deno.connect({hostname:url.hostname,port:443});
   if(encerrada){try{c.close()}catch{ /* já fechada */ }throw new TlsErro('Tempo esgotado.')}
   const area=new Uint8Array(32768);
   return pedir({ler:async()=>{const n=await c.read(area);return n===null?null:area.slice(0,n)},
    escrever:async b=>{for(let i=0;i<b.length;)i+=await c.write(b.subarray(i))},fechar},
   {host:url.hostname,metodo:envio?'POST':'GET',caminho:url.pathname,cert:a.cert,key:a.key,raizes:rootCertificates,
    cabecalhos:{Accept:'application/json, application/xml, application/pdf',...(envio?{'Content-Type':'application/json'}:{})},corpo:envio?JSON.stringify(envio):undefined});
  })();
  // Fechar a conexão faz a leitura pendente falhar com o estado correto de `enviado`.
  relogio=setTimeout(fechar,ms);
  try{return await tarefa}finally{clearTimeout(relogio)}
 };
 return {
  async requisicao(rota:string,envio?:Record<string,string>):Promise<Resposta>{
   const r=await buscar((ambiente==='1'?base:baseTeste)+rota,envio,envio?40000:15000);
   const texto=r.corpo.toString('utf8');
   if(texto.length>5_000_000)throw new FiscalErro('Resposta fiscal muito grande.');
   if(texto.trimStart().startsWith('<'))return {http:r.status,dados:{xml:texto}};
   try{return {http:r.status,dados:JSON.parse(texto)||{}}}catch{return {http:r.status,dados:{}}}
  },
  async pdf(chave:string){
   if(!chaveValida(chave))throw new FiscalErro('Chave inválida.');
   for(const rota of ['danfse/','v2/danfse/']){
    const r=await buscar((ambiente==='1'?adn:adnTeste)+rota+chave).catch(()=>null);
    if(r?.status===200&&r.corpo.length<=5_000_000&&r.corpo.subarray(0,5).toString()==='%PDF-')return r.corpo.toString('base64');
   }
   throw new FiscalErro('DANFSe indisponível na SEFIN. Baixe pela consulta pública. A nota continua válida, não emita outra.');
  }
 };
}
export function descompactar(valor:unknown):string{
 if(typeof valor!=='string'||!valor||valor.length>4000000)throw new FiscalErro('XML não recebido.');
 if(valor.trimStart().startsWith('<'))return valor;
 return gunzipSync(Buffer.from(valor,'base64'),{maxOutputLength:2000000}).toString('utf8');
}
function ler(xml:string,nome:string){
 if(!xml||xml.length>2000000||/<!DOCTYPE|<!ENTITY/i.test(xml))throw new FiscalErro('XML fiscal inválido.');
 const doc=new DOMParser({onError:()=>{throw new FiscalErro('XML inválido.')}}).parseFromString(xml,'application/xml');
 if(!doc.documentElement||doc.documentElement.localName!==nome||doc.documentElement.namespaceURI!==ns)throw new FiscalErro('Documento fiscal inesperado.');
 return doc.documentElement;
}
function unico(no:Element,caminho:string):Element{
 for(const nome of caminho.split('/')){
  const filhos=Array.from(no.childNodes).filter(e=>e.nodeType===1&&e.namespaceURI===ns&&e.localName===nome);
  if(filhos.length!==1)throw new FiscalErro('Campo fiscal ausente ou duplicado.');
  no=filhos[0] as Element;
 }
 return no;
}
const valor=(no:Element,caminho:string)=>unico(no,caminho).textContent?.trim()||'';
export function conferirNota(xml:string,dps:string,chave:string,ambiente='1'){
 const orig=unico(ler(dps,'DPS'),'infDPS');
 const nf=unico(ler(xml,'NFSe'),'infNFSe');
 const recebido=unico(nf,'DPS/infDPS');
 const id=orig.getAttribute('Id')||'';
 idConsulta(id);
 const numero=valor(nf,'nNFSe');
 if(!chaveValida(chave)||nf.getAttribute('Id')!=='NFS'+chave||recebido.getAttribute('Id')!==id||
    valor(nf,'cStat')!=='100'||valor(nf,'emit/CNPJ')!==CNPJ||valor(recebido,'tpAmb')!==ambiente||
    !/^\d{1,13}$/.test(numero)||BigInt(numero)!==BigInt(chave.slice(23,36)))throw new FiscalErro('Identificação da nota divergente.');
 // Só a DPS de teste não tem tomador.
 const toma=!orig.getElementsByTagNameNS(ns,'toma').length&&ambiente==='2'?[]:['toma/'+(orig.getElementsByTagNameNS(ns,'CPF').length?'CPF':'CNPJ')];
 for(const caminho of ['tpAmb','prest/CNPJ','serie','nDPS','dCompet',...toma,'serv/cServ/cTribNac','serv/locPrest/cLocPrestacao','serv/cServ/xDescServ','valores/vServPrest/vServ','valores/trib/tribMun/tpRetISSQN']){
  if(valor(orig,caminho)!==valor(recebido,caminho))throw new FiscalErro('O XML não pertence à medição preparada.');
 }
 return numero;
}
export function conferirEvento(xml:string,chave:string,ambiente='1'){
 const evento=unico(ler(xml,'evento'),'infEvento');
 const pedido=unico(evento,'pedRegEvento/infPedReg');
 if(!chaveValida(chave)||pedido.getAttribute('Id')!=='PRE'+chave+'101101'||valor(pedido,'chNFSe')!==chave||
   valor(pedido,'tpAmb')!==ambiente||valor(pedido,'CNPJAutor')!==CNPJ||!unico(pedido,'e101101'))
   throw new FiscalErro('Evento divergente.');
 return xml;
}
export function lerEvento(r:Resposta,chave:string,ambiente='1'){
 if(r.http<200||r.http>=300)return null;
 const d=r.dados;
 for(const item of [d,...(Array.isArray(d.eventos)?d.eventos:[]),...(Array.isArray(d.listaEventos)?d.listaEventos:[])]){
  try{return conferirEvento(descompactar(typeof item==='string'?item:item.eventoXmlGZipB64??item.arquivoXml??item.xml),chave,ambiente)}catch{ /* procurar evento correspondente */ }
 }
 return null;
}
