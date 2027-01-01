// A SEFIN só pede o A1 depois de receber o pedido HTTP (renegociação do TLS 1.2, RFC 5746).
// O fetch do Deno/Supabase usa rustls, que não renegocia: a conexão cai com "connection reset".
// Este cliente faz um único pedido HTTP/1.1. As primitivas são do node:crypto e a cadeia do servidor é sempre conferida.
import {Buffer} from 'node:buffer';
import {createCipheriv,createDecipheriv,createECDH,createHash,createHmac,createPublicKey,randomBytes,sign,timingSafeEqual,verify} from 'node:crypto';
import 'npm:reflect-metadata@0.2.2';
import * as x509 from 'npm:@peculiar/x509@3.1.1';

export type Canal={ler:()=>Promise<Uint8Array|null>;escrever:(b:Uint8Array)=>Promise<void>;fechar:()=>void};
export type Pedido={host:string;metodo:'GET'|'POST';caminho:string;cabecalhos?:Record<string,string>;corpo?:string;cert:string;key:string;raizes:readonly string[];limite?:number};
export type RespostaHttp={status:number;corpo:Buffer};
// `enviado` indica se o pedido HTTP pode ter chegado ao servidor.
export class TlsErro extends Error{enviado=false}
const falha=(m:string):never=>{throw new TlsErro(m)};

const u8=(n:number)=>Buffer.from([n]);
const u16=(n:number)=>Buffer.from([n>>8,n&255]);
const u24=(n:number)=>Buffer.from([n>>16&255,n>>8&255,n&255]);
const v8=(b:Buffer)=>Buffer.concat([u8(b.length),b]);
const v16=(b:Buffer)=>Buffer.concat([u16(b.length),b]);
const v24=(b:Buffer)=>Buffer.concat([u24(b.length),b]);
class Leitor{
 private p=0;private b:Buffer;
 constructor(b:Buffer){this.b=b}
 get resta(){return this.b.length-this.p}
 tirar(n:number){if(n>this.resta)falha('Mensagem TLS truncada.');const r=this.b.subarray(this.p,this.p+n);this.p+=n;return r}
 num(n:number){return this.tirar(n).readUIntBE(0,n)}
 vetor(n:number){return this.tirar(this.num(n))}
 fim(){if(this.resta)falha('Sobra em mensagem TLS.')}
}

type Suite={hash:'sha256'|'sha384';chave:16|32;auth:'rsa'|'ec'};
const suites:Record<number,Suite>={
 0xc02f:{hash:'sha256',chave:16,auth:'rsa'},0xc030:{hash:'sha384',chave:32,auth:'rsa'},
 0xc02b:{hash:'sha256',chave:16,auth:'ec'},0xc02c:{hash:'sha384',chave:32,auth:'ec'}
};
const curvas:Record<number,string>={23:'prime256v1',24:'secp384r1'};
const assinaturas:Record<number,{hash:string;tipo:'rsa'|'ec'}>={
 0x0401:{hash:'sha256',tipo:'rsa'},0x0501:{hash:'sha384',tipo:'rsa'},0x0601:{hash:'sha512',tipo:'rsa'},
 0x0403:{hash:'sha256',tipo:'ec'},0x0503:{hash:'sha384',tipo:'ec'}
};
function prf(hash:string,segredo:Buffer,rotulo:string,semente:Buffer,n:number){
 const s=Buffer.concat([Buffer.from(rotulo),semente]),partes:Buffer[]=[];
 const mac=(d:Buffer)=>createHmac(hash,segredo).update(d).digest();
 for(let a=mac(s),t=0;t<n;a=mac(a)){const p=mac(Buffer.concat([a,s]));partes.push(p);t+=p.length}
 return Buffer.concat(partes).subarray(0,n);
}

class Cifra{
 private seq=0n;private chave:Buffer;private iv:Buffer;
 constructor(chave:Buffer,iv:Buffer){this.chave=chave;this.iv=iv}
 private aad(tipo:number,n:number){const s=Buffer.alloc(8);s.writeBigUInt64BE(this.seq++);return Buffer.concat([s,u8(tipo),u16(0x0303),u16(n)])}
 private nome(){return this.chave.length===16?'aes-128-gcm':'aes-256-gcm'}
 cifrar(tipo:number,b:Buffer){
  const exp=Buffer.alloc(8);exp.writeBigUInt64BE(this.seq);
  const c=createCipheriv(this.nome() as 'aes-128-gcm',this.chave,Buffer.concat([this.iv,exp]));
  c.setAAD(this.aad(tipo,b.length));
  const corpo=Buffer.concat([c.update(b),c.final()]);
  return Buffer.concat([exp,corpo,c.getAuthTag()]);
 }
 abrir(tipo:number,b:Buffer){
  if(b.length<24)return falha('Registro TLS inválido.');
  const d=createDecipheriv(this.nome() as 'aes-128-gcm',this.chave,Buffer.concat([this.iv,b.subarray(0,8)]));
  d.setAAD(this.aad(tipo,b.length-24));d.setAuthTag(b.subarray(-16));
  try{return Buffer.concat([d.update(b.subarray(8,-16)),d.final()])}catch{return falha('Registro TLS adulterado.')}
 }
}

const der=(pem:string)=>Buffer.from(pem.replace(/-----[^-]+-----|\s/g,''),'base64');
const nomeConfere=(nome:string,host:string)=>{
 const n=nome.toLowerCase(),h=host.toLowerCase();
 return n===h||n.startsWith('*.')&&n.indexOf('.',2)>0&&h.indexOf('.')>0&&h.slice(h.indexOf('.')+1)===n.slice(2);
};
/** Confere nome, validade, assinaturas e raiz. Qualquer dúvida encerra a conexão. */
export async function conferirCadeia(cadeia:Buffer[],host:string,raizes:readonly string[],agora=new Date()){
 if(!cadeia.length||cadeia.length>10)return falha('Cadeia do servidor inválida.');
 const certs=cadeia.map(c=>new x509.X509Certificate(new Uint8Array(c)));
 const folha=certs[0];
 const nomes=folha.getExtension(x509.SubjectAlternativeNameExtension)?.names.items.filter(n=>n.type==='dns').map(n=>n.value)??[];
 if(!nomes.some(n=>nomeConfere(n,host)))return falha('O certificado do servidor não corresponde ao endereço.');
 const usos=folha.getExtension(x509.ExtendedKeyUsageExtension)?.usages;
 if(usos&&!usos.includes('1.3.6.1.5.5.7.3.1'))return falha('Certificado do servidor com uso indevido.');
 const vigente=(c:x509.X509Certificate)=>c.notBefore<=agora&&c.notAfter>=agora;
 const emissor=(c:x509.X509Certificate,nivel:number)=>{
  const b=c.getExtension(x509.BasicConstraintsExtension),u=c.getExtension(x509.KeyUsagesExtension);
  return vigente(c)&&!!b?.ca&&(b.pathLength===undefined||b.pathLength>=nivel)&&(!u||(u.usages&x509.KeyUsageFlags.keyCertSign)!==0);
 };
 const assinou=(c:x509.X509Certificate,e:x509.X509Certificate)=>c.verify({publicKey:e.publicKey,signatureOnly:true}).catch(()=>false);
 const lista=raizes.map(der);
 let ancoras:x509.X509Certificate[]|undefined;
 const abrirAncoras=()=>ancoras??=lista.flatMap(b=>{try{return [new x509.X509Certificate(new Uint8Array(b))]}catch{return []}});
 let atual=folha;
 if(!vigente(atual))return falha('Certificado do servidor fora da validade.');
 for(let nivel=0;nivel<8;nivel++){
  for(const r of abrirAncoras())if(r.subject===atual.issuer&&emissor(r,nivel)&&await assinou(atual,r))return;
  let proximo:x509.X509Certificate|undefined;
  for(const c of certs.slice(1))if(c!==atual&&c.subject===atual.issuer&&c.subject!==c.issuer&&emissor(c,nivel)&&await assinou(atual,c)){proximo=c;break}
  if(!proximo)break;
  atual=proximo;
 }
 return falha('Certificado do servidor sem raiz confiável.');
}

class Sessao{
 private entrada=Buffer.alloc(0);private msgs=Buffer.alloc(0);
 private lendo?:Cifra;private escrevendo?:Cifra;
 private log:Buffer[]=[];
 private vCliente=Buffer.alloc(0);private vServidor=Buffer.alloc(0);
 private servidor?:Buffer;private estabelecida=false;
 private usouA1=false;
 private canal:Canal;private p:Pedido;
 constructor(canal:Canal,p:Pedido){this.canal=canal;this.p=p}
 async registro(tipo:number,b:Buffer){
  for(let i=0;i===0||i<b.length;i+=16000){
   const parte=b.subarray(i,i+16000),c=this.escrevendo?this.escrevendo.cifrar(tipo,parte):parte;
   await this.canal.escrever(Buffer.concat([u8(tipo),u16(0x0303),v16(c)]));
  }
 }
 private async proximo():Promise<{tipo:number;b:Buffer}|null>{
  const faltam=async(n:number)=>{
   while(this.entrada.length<n){
    const r=await this.canal.ler();
    if(!r)return true;
    this.entrada=Buffer.concat([this.entrada,Buffer.from(r)]);
   }
   return false;
  };
  if(await faltam(5))return null;
  const tipo=this.entrada[0],n=this.entrada.readUInt16BE(3);
  if(tipo<20||tipo>23||this.entrada[1]!==3||n>16384+2048)return falha('Registro TLS inesperado.');
  if(await faltam(5+n))return null;
  const cru=Buffer.from(this.entrada.subarray(5,5+n));
  this.entrada=this.entrada.subarray(5+n);
  const b=this.lendo?this.lendo.abrir(tipo,cru):cru;
  if(tipo===21){
   if(b.length===2&&b[1]===0)return null;
   return falha('A SEFIN encerrou a conexão segura (alerta '+(b[1]??'?')+').');
  }
  return {tipo,b};
 }
 private async mensagem(tipo:number|number[]):Promise<{t:number;b:Buffer}>{
  for(;;){
   if(this.msgs.length>=4){
    const n=this.msgs.readUIntBE(1,3);
    if(n>200000)return falha('Mensagem TLS muito grande.');
    if(this.msgs.length>=4+n){
     const cru=this.msgs.subarray(0,4+n);this.msgs=this.msgs.subarray(4+n);
     const t=cru[0];
     if(t===0){if(n)return falha('Mensagem TLS inesperada.');continue}
     if(!([] as number[]).concat(tipo).includes(t))return falha('Mensagem TLS inesperada.');
     this.log.push(cru);
     return {t,b:cru.subarray(4)};
    }
   }
   const r=await this.proximo();
   if(!r)return falha('Conexão encerrada durante a negociação.');
   // Na renegociação o servidor ainda não respondeu: dados de aplicação aqui seriam indevidos.
   if(r.tipo!==22)return falha('Registro TLS fora de ordem.');
   this.msgs=Buffer.concat([this.msgs,r.b]);
  }
 }
 private montar(t:number,b:Buffer){const m=Buffer.concat([u8(t),v24(b)]);this.log.push(m);return m}
 private resumo(hash:string){return createHash(hash).update(Buffer.concat(this.log)).digest()}
 async negociar(){
  this.log=[];
  const re=this.estabelecida,aleatorio=randomBytes(32);
  const ext=(t:number,b:Buffer)=>Buffer.concat([u16(t),v16(b)]);
  const ola=Buffer.concat([u16(0x0303),aleatorio,v8(Buffer.alloc(0)),v16(Buffer.concat(Object.keys(suites).map(s=>u16(+s)))),v8(u8(0)),v16(Buffer.concat([
   ext(0,v16(Buffer.concat([u8(0),v16(Buffer.from(this.p.host))]))),
   ext(10,v16(Buffer.concat(Object.keys(curvas).map(c=>u16(+c))))),ext(11,v8(u8(0))),
   ext(13,v16(Buffer.concat(Object.keys(assinaturas).map(a=>u16(+a))))),
   ext(16,v16(v8(Buffer.from('http/1.1')))),ext(23,Buffer.alloc(0)),ext(0xff01,v8(this.vCliente))
  ]))]);
  await this.registro(22,this.montar(1,ola));
  const sh=new Leitor((await this.mensagem(2)).b);
  if(sh.num(2)!==0x0303)return falha('A SEFIN não aceitou TLS 1.2.');
  const doServidor=Buffer.from(sh.tirar(32));sh.vetor(1);
  const suite=suites[sh.num(2)];
  if(!suite||sh.num(1)!==0)return falha('Cifra TLS não suportada.');
  let segura=false,estendida=false;
  if(sh.resta){
   const es=new Leitor(sh.vetor(2));sh.fim();
   while(es.resta){
    const t=es.num(2),b=es.vetor(2);
    if(t===23)estendida=true;
    if(t===0xff01){
     const r=new Leitor(b).vetor(1),esperado=re?Buffer.concat([this.vCliente,this.vServidor]):Buffer.alloc(0);
     if(r.length!==esperado.length||!timingSafeEqual(r,esperado))return falha('Renegociação TLS adulterada.');
     segura=true;
    }
   }
  }
  if(!segura)return falha('A SEFIN não ofereceu renegociação segura.');
  const lc=new Leitor((await this.mensagem(11)).b),cs=new Leitor(lc.vetor(3)),cadeia:Buffer[]=[];lc.fim();
  while(cs.resta)cadeia.push(Buffer.from(cs.vetor(3)));
  // O A1 só é apresentado ao mesmo servidor já conferido na primeira negociação.
  if(re){if(!cadeia[0]?.equals(this.servidor!))return falha('O certificado do servidor mudou durante a conexão.')}
  else{await conferirCadeia(cadeia,this.p.host,this.p.raizes);this.servidor=cadeia[0]}
  let m=await this.mensagem([22,12]);
  if(m.t===22)m=await this.mensagem(12);
  const ks=new Leitor(m.b);
  if(ks.num(1)!==3)return falha('Curva TLS inválida.');
  const curva=curvas[ks.num(2)];
  if(!curva)return falha('Curva TLS não suportada.');
  const ponto=Buffer.from(ks.vetor(1)),assinado=m.b.subarray(0,4+ponto.length),alg=assinaturas[ks.num(2)],firma=ks.vetor(2);ks.fim();
  const spki=new x509.X509Certificate(new Uint8Array(cadeia[0])).publicKey.rawData;
  const publica=createPublicKey({key:Buffer.from(spki),format:'der',type:'spki'});
  if(!alg||alg.tipo!==suite.auth||publica.asymmetricKeyType!==alg.tipo||
   !verify(alg.hash,Buffer.concat([aleatorio,doServidor,assinado]),publica,firma))return falha('Assinatura do servidor inválida.');
  m=await this.mensagem([13,14]);
  let pedido:number[]|undefined;
  if(m.t===13){
   const cr=new Leitor(m.b);cr.vetor(1);
   const a=new Leitor(cr.vetor(2));pedido=[];while(a.resta)pedido.push(a.num(2));
   m=await this.mensagem(14);
  }
  if(m.b.length||this.msgs.length)return falha('Mensagem TLS inesperada.');
  let algoritmo=0;
  if(pedido){
   algoritmo=[0x0401,0x0501,0x0601].find(a=>pedido!.includes(a))??0;
   if(!algoritmo)return falha('A SEFIN não aceita a assinatura do A1.');
   const blocos=(this.p.cert.match(/-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g)??[]).map(der);
   if(!blocos.length)return falha('A1 indisponível.');
   await this.registro(22,this.montar(11,v24(Buffer.concat(blocos.map(v24)))));
   this.usouA1=true;
  }
  const ecdh=createECDH(curva);ecdh.generateKeys();
  const pre=ecdh.computeSecret(ponto);
  await this.registro(22,this.montar(16,v8(ecdh.getPublicKey())));
  const mestre=estendida?prf(suite.hash,pre,'extended master secret',this.resumo(suite.hash),48)
   :prf(suite.hash,pre,'master secret',Buffer.concat([aleatorio,doServidor]),48);
  if(pedido)await this.registro(22,this.montar(15,Buffer.concat([u16(algoritmo),v16(sign(assinaturas[algoritmo].hash,Buffer.concat(this.log),this.p.key))])));
  const k=suite.chave,bloco=prf(suite.hash,mestre,'key expansion',Buffer.concat([doServidor,aleatorio]),2*k+8);
  await this.registro(20,u8(1));
  this.escrevendo=new Cifra(bloco.subarray(0,k),bloco.subarray(2*k,2*k+4));
  const vc=prf(suite.hash,mestre,'client finished',this.resumo(suite.hash),12);
  await this.registro(22,this.montar(20,vc));
  let r=await this.proximo();
  // NewSessionTicket pode anteceder a troca de cifra e entra no resumo.
  while(r?.tipo===22){
   this.msgs=Buffer.concat([this.msgs,r.b]);
   while(this.msgs.length>=4&&this.msgs.length>=4+this.msgs.readUIntBE(1,3))await this.mensagem(4);
   r=await this.proximo();
  }
  if(r?.tipo!==20||r.b.length!==1||r.b[0]!==1||this.msgs.length)return falha('Troca de cifra inválida.');
  this.lendo=new Cifra(bloco.subarray(k,2*k),bloco.subarray(2*k+4,2*k+8));
  const vs=prf(suite.hash,mestre,'server finished',this.resumo(suite.hash),12);
  const f=(await this.mensagem(20)).b;
  if(f.length!==12||!timingSafeEqual(f,vs))return falha('Negociação TLS adulterada.');
  this.vCliente=Buffer.from(vc);this.vServidor=Buffer.from(vs);this.estabelecida=true;
 }
 /** Próximo bloco da resposta. Atende um HelloRequest renegociando com o A1, uma única vez. */
 async receber():Promise<Buffer|null>{
  for(;;){
   const r=await this.proximo();
   if(!r)return null;
   if(r.tipo===23)return r.b;
   if(r.tipo!==22||!r.b.equals(Buffer.alloc(4))||this.usouA1)return falha('Mensagem TLS inesperada.');
   await this.negociar();
   if(!this.usouA1)return falha('A SEFIN renegociou sem pedir o A1.');
  }
 }
 async encerrar(){await this.registro(21,Buffer.from([1,0]))}
}

/** Lê a resposta quando estiver completa; null enquanto faltar dado. */
export function lerHttp(b:Buffer,fim:boolean):RespostaHttp|null{
 const i=b.indexOf('\r\n\r\n');
 if(i<0)return b.length>65536?falha('Cabeçalho HTTP muito grande.'):null;
 const [linha,...resto]=b.subarray(0,i).toString('latin1').split('\r\n');
 const status=Number(/^HTTP\/1\.[01] (\d{3})/.exec(linha)?.[1]);
 if(!status)return falha('Resposta HTTP inválida.');
 const corpo=b.subarray(i+4);
 if(status>=100&&status<200)return lerHttp(corpo,fim);
 const cab=(n:string)=>resto.filter(l=>l.toLowerCase().startsWith(n+':')).map(l=>l.slice(n.length+1).trim().toLowerCase());
 if(cab('content-encoding').some(v=>v!=='identity'))return falha('Codificação HTTP não suportada.');
 if(status===204||status===304)return {status,corpo:Buffer.alloc(0)};
 if(cab('transfer-encoding').includes('chunked')){
  const partes:Buffer[]=[];
  for(let p=0;;){
   const q=corpo.indexOf('\r\n',p);
   if(q<0)return null;
   const t=corpo.subarray(p,q).toString('latin1').split(';')[0].trim();
   if(!/^[0-9a-f]{1,7}$/i.test(t))return falha('Resposta HTTP inválida.');
   const n=parseInt(t,16);
   if(!n)return {status,corpo:Buffer.concat(partes)};
   if(corpo.length<q+2+n+2)return null;
   partes.push(corpo.subarray(q+2,q+2+n));p=q+2+n+2;
  }
 }
 const tamanho=cab('content-length');
 if(tamanho.length){
  if(!/^\d{1,9}$/.test(tamanho[0])||tamanho.some(t=>t!==tamanho[0]))return falha('Resposta HTTP inválida.');
  return corpo.length>=+tamanho[0]?{status,corpo:corpo.subarray(0,+tamanho[0])}:null;
 }
 return fim?{status,corpo}:null;
}

export async function pedir(canal:Canal,p:Pedido):Promise<RespostaHttp>{
 if(/[\r\n\s]/.test(p.host+p.caminho)||!p.caminho.startsWith('/')||Object.entries(p.cabecalhos??{}).some(c=>/[\r\n]/.test(c.join(''))))return falha('Endereço inválido.');
 let enviado=false;
 try{
  const s=new Sessao(canal,p);
  await s.negociar();
  const corpo=Buffer.from(p.corpo??'','utf8');
  const cab={Host:p.host,'User-Agent':'MovePCM/1.0',Connection:'close',...p.cabecalhos,...(p.metodo==='POST'?{'Content-Length':String(corpo.length)}:{})};
  enviado=true;
  await s.registro(23,Buffer.concat([Buffer.from(p.metodo+' '+p.caminho+' HTTP/1.1\r\n'+Object.entries(cab).map(c=>c.join(': ')).join('\r\n')+'\r\n\r\n'),corpo]));
  const partes:Buffer[]=[];let total=0,falta=0;
  for(;;){
   const b=await s.receber();
   if(b){partes.push(b);total+=b.length;if(total>(p.limite??6_000_000))return falha('Resposta muito grande.')}
   // Em respostas grandes só remonta quando pode ter terminado (tamanho atingido ou fim de bloco).
   if(b&&total>65536&&(falta?total<falta:b[b.length-1]!==10&&b.length>=8192))continue;
   const tudo=Buffer.concat(partes),r=lerHttp(tudo,!b);
   if(r){await s.encerrar().catch(()=>{});return r}
   if(!b)return falha('Resposta interrompida.');
   const i=tudo.indexOf('\r\n\r\n'),n=i>0?/\r\ncontent-length: *(\d+)/i.exec(tudo.subarray(0,i+2).toString('latin1'))?.[1]:'';
   falta=n?i+4+Number(n):0;
  }
 }catch(e){
  const erro=e instanceof TlsErro?e:new TlsErro(e instanceof Error?e.message:'Falha de conexão.');
  erro.enviado=enviado;
  throw erro;
 }finally{try{canal.fechar()}catch{ /* já encerrado */ }}
}
