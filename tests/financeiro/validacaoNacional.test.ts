import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {gzipSync} from 'node:zlib';
import {recuperarXmlTeste} from '../../supabase/functions/financeiro/dominio/retornoNacional.ts';
// Resolve os mesmos pacotes fixados na Edge Function durante os testes Node.
registerHooks({resolve(specifier,context,next){
 const map:Record<string,string>={'npm:libxml2-wasm@0.7.2':'libxml2-wasm','npm:@xmldom/xmldom@0.9.12':'@xmldom/xmldom','npm:xml-crypto@6.4.0':'xml-crypto'};
 return next(map[specifier]??specifier,context);
}});
const {validarXsd,validarDocumentoTeste}=await import('../../supabase/functions/financeiro/dominio/validacaoNacional.ts');
const {xml,dps,chave,fingerprint}=JSON.parse(readFileSync(new URL('./nfseFicticia.json',import.meta.url),'utf8'));
const id='DPS312770121122233300018110001000000000000001';
const validar=(x=xml,c=chave,d=dps,p=fingerprint)=>validarDocumentoTeste(x,c,d,p);
test('XSD oficial restrito valida DPS 1.02 e NFSe 1.02 sintéticas',()=>{
 validarXsd(dps,'DPS');validarXsd(xml);
 for(const x of ['<NFSe/>',xml.replace('<nNFSe>467</nNFSe>',''),xml.replace('versao="1.02"','versao="1.01"'),xml.replace('<vLiq>21.15</vLiq>','<vLiq>abc</vLiq>')])
  assert.throws(()=>validarXsd(x),/XSD/);
});
test('XMLDSig válido, referência assinada, certificado fixado e vínculo comprovados',()=>{
 const r=validar();assert.equal(r.numero,'467');assert.equal(r.idDps,id);assert.equal(r.chave,chave);assert.equal(r.fingerprint,fingerprint);assert.match(r.sha256,/^[a-f0-9]{64}$/);
});
test('XSD válido com conteúdo adulterado é rejeitado pela criptografia',()=>{
 const alterado=xml.replace('<vLiq>21.15</vLiq>','<vLiq>99.99</vLiq>');
 validarXsd(alterado);assert.throws(()=>validar(alterado),/signature|assinatura|digest/i);
});
test('não confia no certificado embutido sem pin independente',()=>{
 assert.throws(()=>validar(xml,chave,dps,''),/confiança/);
 assert.throws(()=>validar(xml,chave,dps,'a'.repeat(64)),/confiança/);
});
test('DPS, prestação, valores, chave e ambiente divergentes nunca são aceitos',()=>{
 for(const d of [dps.replace('<tpAmb>2</tpAmb>','<tpAmb>1</tpAmb>'),dps.replace('<vServ>21.15</vServ>','<vServ>22.15</vServ>'),dps.replace('<xDescServ>','<xDescServ>OUTRO ')])
  assert.throws(()=>validar(xml,chave,d));
 assert.throws(()=>validar(xml,chave.slice(0,-1)+'1'));
 assert.throws(()=>validar(xml.replace('<ambGer>2</ambGer>','<ambGer>1</ambGer>')));
});
test('XML com DTD, referência externa ou algoritmo não permitido é rejeitado',()=>{
 assert.throws(()=>validar('<!DOCTYPE NFSe [<!ENTITY x SYSTEM "http://example.invalid/">]>'+xml),/proibida/);
 assert.throws(()=>validar(xml.replace('URI="#NFS'+chave+'"','URI="https://example.invalid/documento"')));
 assert.throws(()=>validar(xml.replace('rsa-sha256','rsa-sha1')));
});
test('recuperação compactada só GET, descompacta e entrega ao validador',async()=>{
 const calls:string[]=[];
 const r=await recuperarXmlTeste(id,async(recurso,metodo)=>{
  calls.push(metodo+' '+recurso);
  return recurso.startsWith('dps/')?Response.json({tipoAmbiente:2,idDps:id,chaveAcesso:chave}):
   Response.json({tipoAmbiente:2,chaveAcesso:chave,nfseXmlGZipB64:gzipSync(xml).toString('base64')});
 });
 assert.deepEqual(calls,['GET dps/'+id.slice(3),'GET nfse/'+chave]);
 assert.equal(validar(r.xml,r.chave).numero,'467');
});
test('recuperação rejeita ambiente errado, chave divergente e gzip inválido ou excessivo',async()=>{
 for(const resposta of [
  {tipoAmbiente:1,chaveAcesso:chave,nfseXmlGZipB64:gzipSync(xml).toString('base64')},
  {tipoAmbiente:2,chaveAcesso:chave.slice(0,-1)+'0',nfseXmlGZipB64:gzipSync(xml).toString('base64')},
  {tipoAmbiente:2,chaveAcesso:chave,nfseXmlGZipB64:'aW52YWxpZA=='},
  {tipoAmbiente:2,chaveAcesso:chave,nfseXmlGZipB64:gzipSync('x'.repeat(2000001)).toString('base64')}
 ]){
  await assert.rejects(recuperarXmlTeste(id,async(recurso)=>Response.json(recurso.startsWith('dps/')?{tipoAmbiente:2,chaveAcesso:chave}:resposta)));
 }
});

import {nfse} from '../../supabase/functions/financeiro/nfse.ts';
function bancoTeste(){
 const batch='00000000-0000-4000-8000-000000000070';
 const nota={estado:'enviando',ambiente:'2',atualizado_em:'v1',dps,numero:null,xml:null};
 let evidencia:Record<string,unknown>|null=null;
 let gravacoes=0;
 const db={from(t:string){
  const q={
   select:()=>q,eq:()=>q,order:()=>q,
   limit:async()=>({data:[{document_type:'NF',client_id:'c',cents:2115,title_id:null}]}),
   maybeSingle:async()=>({data:t==='pcm_nfse'?nota:evidencia}),
   single:async()=>({data:t==='pcm_nfse'?nota:evidencia}),
   insert:async(v:Record<string,unknown>)=>{
    assert.equal(t,'pcm_nfse_documentos_teste');assert.equal(v.batch,batch);
    assert.equal(evidencia,null);evidencia={...v,validado_em:'2026-12-30T00:00:00Z'};
    gravacoes++;return {error:null};
   },
   update:()=>{throw Error('Estado fiscal real não pode ser alterado neste teste.');}
  };return q;
 }};
 const env=(s:string)=>s==='NFSE_HOMOLOGAR'?'sim':s==='NFSE_ATIVAR'||s==='NFSE_CONFIG_TESTE'?'':'fixture';
 return {batch,nota,db:db as never,env,evidencia:()=>evidencia,gravacoes:()=>gravacoes};
}
test('fluxo de medição persiste e permite baixar somente em homologação, sem preencher NF real',async()=>{
 const b=bancoTeste(),v=validar();
 const pedido={id:b.batch,confirmar:b.batch,versao:b.nota.atualizado_em};
 const consulta=async()=>v;
 const r=await nfse(b.db,{...pedido,acao:'nfse_recuperar_teste'},b.env,consulta);
 assert.equal(r.nota?.numero,null);assert.equal(r.documentoTeste?.chave,chave);assert.equal(b.gravacoes(),1);
 const repetir=await nfse(b.db,{...pedido,acao:'nfse_recuperar_teste'},b.env,async()=>{throw Error('Não deve consultar novamente.');});
 assert.equal(repetir.documentoTeste?.chave,chave);assert.equal(b.gravacoes(),1);
 const arquivo=await nfse(b.db,{...pedido,acao:'nfse_baixar_teste'},b.env,consulta);
 assert.equal('xmlTeste' in arquivo&&arquivo.xmlTeste,xml);
 assert.equal(b.nota.numero,null);assert.equal(b.nota.xml,null);
});
test('falha do validador e nota em produção não persistem documento de teste',async()=>{
 const b=bancoTeste(),p={id:b.batch,confirmar:b.batch,versao:b.nota.atualizado_em,acao:'nfse_recuperar_teste'};
 await assert.rejects(nfse(b.db,p,b.env,async()=>{throw Error('Assinatura inválida');}),/Assinatura/);
 assert.equal(b.gravacoes(),0);
 b.nota.ambiente='1';
 await assert.rejects(nfse(b.db,p,b.env,async()=>{throw Error('Não deve consultar.');}),/homologação/);
 assert.equal(b.gravacoes(),0);
});
test('rascunho sem confirmação de emissão não é reservado para download',async()=>{
 const b=bancoTeste();b.nota.estado='rascunho';
 await assert.rejects(nfse(b.db,{id:b.batch,confirmar:b.batch,versao:'v1',acao:'nfse_recuperar_teste'},b.env,async()=>validar()),/Atualize/);
 assert.equal(b.gravacoes(),0);
});
test('certificado A1 inválido impede a reserva antes do POST',async()=>{
 const b=bancoTeste();b.nota.estado='rascunho';
 const env=(s:string)=>s==='NFSE_CNPJ_TESTE'?'11222333000181':b.env(s);
 await assert.rejects(nfse(b.db,{id:b.batch,confirmar:b.batch,versao:'v1',acao:'nfse_homologar'},env),/PEM|certificate|start line|asn1/i);
 assert.equal(b.nota.estado,'rascunho');
});
test('download detecta alteração do XML armazenado',async()=>{
 const b=bancoTeste(),p={id:b.batch,confirmar:b.batch,versao:'v1'};
 await nfse(b.db,{...p,acao:'nfse_recuperar_teste'},b.env,async()=>validar());
 b.evidencia()!.xml='alterado';
 await assert.rejects(nfse(b.db,{...p,acao:'nfse_baixar_teste'},b.env),/indisponível/);
});
