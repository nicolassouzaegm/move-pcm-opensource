import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import tls from 'node:tls';
import net from 'node:net';
import {createRequire,registerHooks} from 'node:module';
import {gunzipSync} from 'node:zlib';
import type {AddressInfo} from 'node:net';

const forge=createRequire(import.meta.url)('node-forge');
registerHooks({resolve(s,c,next){return next(s.startsWith('npm:')?s.slice(4).replace(/(?<=.)@[\d.]+$/,''):s,c)}});
const {pedir,lerHttp,TlsErro}=await import('../../supabase/functions/pcm-nfse/tls12.ts');
const {recuperar,criarDps,criarDpsTeste,semNota,SemNota,NaoEnviado,identificador,CNPJ}=await import('../../supabase/functions/pcm-nfse/fiscal.ts');
const {abrirA1,assinar}=await import('../../supabase/functions/pcm-nfse/a1.ts');
const {validarXsd}=await import('../../supabase/functions/financeiro/dominio/validacaoNacional.ts');

// Certificados fictícios gerados a cada execução.
type Par={cert:any;key:any;pem:string;chave:string};
let serie=1;
function emitir(cn:string,pai?:Par,{ca=false,dns='',dias=1}={}):Par{
 const k=forge.pki.rsa.generateKeyPair({bits:2048}),c=forge.pki.createCertificate();
 c.publicKey=k.publicKey;c.serialNumber='0'+serie++;
 c.validity.notBefore=new Date(Date.now()-864e5*3);c.validity.notAfter=new Date(Date.now()+864e5*dias);
 const nome=[{name:'commonName',value:cn}];
 c.setSubject(nome);c.setIssuer(pai?pai.cert.subject.attributes:nome);
 c.setExtensions([{name:'basicConstraints',cA:ca,critical:true},...(dns?[{name:'subjectAltName',altNames:[{type:2,value:dns}]}]:[])]);
 c.sign(pai?pai.key:k.privateKey,forge.md.sha256.create());
 return {cert:c,key:k.privateKey,pem:forge.pki.certificateToPem(c),chave:forge.pki.privateKeyToPem(k.privateKey)};
}
const raiz=emitir('Raiz ficticia',undefined,{ca:true}),meio=emitir('Intermediaria',raiz,{ca:true});
const srv=emitir('servidor',meio,{dns:'localhost'}),a1=emitir('MOVE FICTICIA:'+CNPJ,raiz),falsa=emitir('Raiz ficticia',undefined,{ca:true});

const abertos:tls.Server[]=[];
after(()=>abertos.forEach(s=>s.close()));
// Como a SEFIN: aceita sem certificado e só o pede depois de ler o pedido.
async function servidor({par=srv,renegociar=true,intermediaria=true}={}){
 const s=tls.createServer({key:par.chave,cert:par.pem+(intermediaria?meio.pem:''),ca:raiz.pem,maxVersion:'TLSv1.2',rejectUnauthorized:false},c=>{
  let b='',ok=false;c.on('error',()=>{});
  c.on('data',d=>{
   b+=d.toString('latin1');const i=b.indexOf('\r\n\r\n');
   if(i<0||ok||b.length<i+4+Number(/content-length: (\d+)/i.exec(b)?.[1]??0))return;ok=true;
   const responder=()=>{
    const t=JSON.stringify({autorizado:c.authorized,cn:c.getPeerCertificate()?.subject?.CN??null,pedido:b.split('\r\n')[0],n:b.length-i-4,extra:'x'.repeat(90000)});
    c.end('HTTP/1.1 200 OK\r\nContent-Length: '+t.length+'\r\n\r\n'+t);
   };
   if(renegociar)c.renegotiate({requestCert:true,rejectUnauthorized:false},e=>e?c.destroy():responder());else responder();
  });
 });
 s.on('tlsClientError',()=>{});abertos.push(s);
 await new Promise<void>(r=>s.listen(0,r));
 return (s.address() as AddressInfo).port;
}
async function chamar(porta:number,extra:Record<string,unknown>={},mexer?:(b:Uint8Array)=>Uint8Array){
 const c=net.connect(porta,'localhost');await new Promise((ok,e)=>{c.once('connect',ok);c.once('error',e)});
 const it=c[Symbol.asyncIterator]();
 return pedir({ler:async()=>{const r=await it.next();return r.done?null:mexer?mexer(r.value):r.value},escrever:async b=>{c.write(b)},fechar:()=>c.destroy()},
  {host:'localhost',metodo:'GET',caminho:'/v2/dps/1',cert:a1.pem,key:a1.chave,raizes:[raiz.pem],...extra});
}
test('apresenta o A1 quando o servidor renegocia depois do pedido (comportamento da SEFIN)',async()=>{
 const porta=await servidor();
 const r=await chamar(porta),d=JSON.parse(r.corpo.toString());
 assert.equal(r.status,200);assert.equal(d.autorizado,true);assert.equal(d.cn,'MOVE FICTICIA:'+CNPJ);assert.equal(d.pedido,'GET /v2/dps/1 HTTP/1.1');
 const p=JSON.parse((await chamar(porta,{metodo:'POST',corpo:'é'.repeat(40000)})).corpo.toString());
 assert.equal(p.n,80000);assert.equal(p.autorizado,true);
 assert.equal(JSON.parse((await chamar(await servidor({renegociar:false}))).corpo.toString()).autorizado,false);
});
test('recusa servidor sem raiz confiável, com nome errado, vencido ou sem intermediária, antes de enviar o pedido',async()=>{
 const porta=await servidor(),vencido=emitir('v',meio,{dns:'localhost',dias:-1}),outro=emitir('o',meio,{dns:'outro.com'});
 const semCa=emitir('filho',a1,{dns:'localhost'});
 for(const [p,x] of [[porta,{raizes:[falsa.pem]}],[porta,{raizes:[]}],[await servidor({par:vencido}),{}],[await servidor({par:outro}),{}],[await servidor({intermediaria:false}),{}],[await servidor({par:semCa}),{}]] as const)
  await assert.rejects(chamar(p,x),(e:any)=>e instanceof TlsErro&&e.enviado===false);
});
test('registro adulterado encerra a conexão',async()=>{
 const porta=await servidor({renegociar:false});let n=0;
 await assert.rejects(chamar(porta,{},b=>{n+=b.length;if(n<20000)return b;const c=Uint8Array.from(b);c[c.length-1]^=1;return c}),TlsErro);
});
test('HTTP: blocos, tamanho, interrupção e contrabando de cabeçalho',async()=>{
 const l=(s:string,f=false)=>lerHttp(Buffer.from(s),f);
 assert.equal(l('HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n3\r\nabc\r\n2\r\nde\r\n0\r\n\r\n')!.corpo.toString(),'abcde');
 assert.equal(l('HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n3\r\nab',true),null);
 assert.equal(l('HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nabc',true),null);
 assert.equal(l('HTTP/1.1 100 Continue\r\n\r\nHTTP/1.1 201 Created\r\nContent-Length: 1\r\n\r\nx')!.status,201);
 assert.throws(()=>l('lixo\r\n\r\n'),TlsErro);
 const nada={ler:async()=>null,escrever:async()=>{},fechar:()=>{}};
 await assert.rejects(pedir(nada,{host:'localhost',metodo:'GET',caminho:'/a\r\nX: 1',cert:'',key:'',raizes:[]}),/Endereço/);
});

const campos={codigo:'140201',retencao:'1',prestacao:'3127701',totalSN:'3.00',competencia:'2026-12-01'};
const medicao={nome:'CLIENTE & FILHOS',documento:'52998224725',itens:[{day:'2026-12-01',description:'Manutenção',cents:12345}]};
const ID=identificador(7),CHAVE='312770112'+CNPJ+'0'.repeat(20)+'01'+'2612'+'5';
test('DPS real e de teste passam no XSD oficial 1.02 depois de assinadas',()=>{
 const pfx=forge.util.encode64(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(a1.key,[a1.cert],'senha',{algorithm:'3des'})).getBytes());
 const a=abrirA1(pfx,'senha'),abrir=(s:string)=>gunzipSync(Buffer.from(s,'base64')).toString();
 const real=criarDps(campos,medicao,7),teste=criarDpsTeste(campos);
 validarXsd(abrir(assinar(real,'infDPS',a)),'DPS');validarXsd(abrir(assinar(teste,'infDPS',a,'2')),'DPS');
 assert.match(teste,/<tpAmb>2<\/tpAmb>/);assert.doesNotMatch(teste,/<toma>/);
 assert.throws(()=>assinar(teste,'infDPS',a),/inválido/);assert.throws(()=>assinar(real,'infDPS',a,'2'),/inválido/);
 assert.throws(()=>abrirA1(pfx,'errada'));
});
test('recuperação: só libera novo envio com prova de que nada foi emitido',async()=>{
 const erro=(enviado:boolean)=>Object.assign(new TlsErro('x'),{enviado});
 const e2404={http:404,dados:{erro:{codigo:'E2404',descricao:'Não foi gerada'}}};
 // Falha antes do POST: seguro repetir.
 await assert.rejects(recuperar(ID,async()=>{throw erro(false)},{x:''}),NaoEnviado);
 // POST enviado e consulta sem conexão: não pode ser tratado como não enviado.
 await assert.rejects(recuperar(ID,async(_r,envio)=>{if(envio)return {http:500,dados:{}};throw erro(false)},{x:''}),(e:any)=>!(e instanceof NaoEnviado));
 // POST com destino desconhecido seguido de 404 imediato: segue pendente.
 await assert.rejects(recuperar(ID,async(_r,envio)=>{if(envio)throw erro(true);return e2404},{x:''}),(e:any)=>!(e instanceof NaoEnviado)&&!(e instanceof SemNota));
 // Consulta posterior com 404 fiscal.
 await assert.rejects(recuperar(ID,async()=>e2404),SemNota);
 await assert.rejects(recuperar(ID,async()=>({http:404,dados:{}})),(e:any)=>!(e instanceof SemNota));
 assert.equal(semNota({http:404,dados:{xml:'<html>'}}),false);
 // Rejeição definitiva e duplicidade.
 const rej=(codigo:string)=>recuperar(ID,async(_r,envio)=>envio?{http:400,dados:{erros:[{codigo,descricao:'x'}]}}:e2404,{x:''});
 assert.match((await rej('E0160')).erro,/E0160/);
 await assert.rejects(rej('E0014'));
 // Timeout no POST, nota localizada na consulta.
 // A SEFIN 1.8.0 devolve em idDps a chave da nota, com prefixo NFS, e não o identificador da DPS.
 assert.equal((await recuperar(ID,async()=>({http:201,dados:{chaveAcesso:CHAVE,idDps:'NFS'+CHAVE,tipoAmbiente:2}}),{x:''})).chave,CHAVE);
 assert.equal((await recuperar(ID,async(_r,envio)=>{if(envio)throw erro(true);return {http:200,dados:{chaveAcesso:CHAVE,tipoAmbiente:1}}},{x:''})).chave,CHAVE);
});
