import {test} from 'node:test';
import assert from 'node:assert/strict';
import {montarDps} from '../../supabase/functions/financeiro/dps.ts';
import {writeFileSync} from 'node:fs';
const f={cnpj:'11222333000181',municipio:'3550308',prestacao:'3550308',im:'12345',serie:'1',simples:'1',regime:'0',codigo:'140101',retencao:'1',competencia:'2026-12-01'};
const m={documento:'52998224725',nome:'A & B',itens:[{day:'2026-12-01',description:'Vistoria <teste>',cents:1025},{day:'2026-12-02',description:'Reparo',cents:1090}]};
test('DPS 1.02 nacional de uma medição sem transmissão',()=>{
 const gerar=()=>montarDps(f,m,'1','2026-12-03T10:00:00-03:00','2');
 const doc=gerar();
 assert.match(doc,/A &amp; B/);assert.match(doc,/&lt;teste&gt;/);assert.match(doc,/<vServ>21.15</);
 assert.match(doc,/Id="DPS35503082\d{34}"/);
 if(process.env.DPS_TEST_XML)writeFileSync(process.env.DPS_TEST_XML,doc);
 assert.throws(()=>montarDps({...f,codigo:'123'},m,'1','','2'));
 assert.throws(()=>montarDps(f,{...m,documento:''},'1','','2'));
});

import {provedor,nfse} from '../../supabase/functions/financeiro/nfse.ts';
test('provedor idempotente, protocolo assíncrono e documentos sem emissão real',async()=>{
 const env=(nome:string)=>nome==='NFSE_URL'?'https://teste.invalid':'ficticio';
 const simular:typeof fetch=async (url,op)=>{
  assert.equal(new Headers(op?.headers).get('Idempotency-Key'),'medicao');
  if(op?.method==='POST'){
   assert.equal(JSON.parse(String(op.body)).dpsXml,'<DPS/>');
   return Response.json({referencia:'medicao',protocolo:'P1',estado:'pendente'});
  }
  assert.match(String(url),/nfse\/medicao$/);
  return Response.json({referencia:'medicao',protocolo:'P1',estado:'autorizada',numero:'99',xml:'<NFSe/>',pdfBase64:'JVBERi0xLjQ='});
 };
 assert.equal((await provedor(env,'medicao','<DPS/>',false,simular)).estado,'pendente');
 const nota=await provedor(env,'medicao','<DPS/>',true,simular);
 assert.equal(nota.numero,'99');assert.equal(nota.xml,'<NFSe/>');assert.equal(nota.pdf,'JVBERi0xLjQ=');
 await assert.rejects(provedor(env,'medicao','',true,async()=>Response.json({referencia:'outra'})),/referência/);
});
test('sem provedor permite prévia e anexo externo, bloqueia transmissão',async()=>{
 let registro:any=null;
 const db={from(t:string){
  const q:any={select:()=>q,eq:()=>q,order:()=>q,limit:async()=>({data:m.itens.map(i=>({...i,document_type:'NF',client_id:'c'}))}),
   single:async()=>({data:t==='clients'?{tax_document:m.documento,name:m.nome}:registro}),
   maybeSingle:async()=>({data:registro}),insert:async (v:any)=>{registro={...v,sequencia:1};return{}},
   update:(v:any)=>{registro={...registro,...v};return q}};
  return q;
 }};
 const id='00000000-0000-4000-8000-000000000010';
 const call=(acao:string,extra={})=>nfse(db as never,{acao,id,...extra},()=> '');
 const r=await call('nfse_preparar',{campos:f});
 assert.equal(r.ativo,false);assert.match(r.nota!.dps,/<tpAmb>2</);
 await assert.rejects(call('nfse_emitir',{confirmar:id}),/Configure/);
 await call('nfse_externa',{numero:'77',xml:'<NFSe/>',pdf:'JVBERi0xLjQ='});
 assert.equal(registro.estado,'externa');assert.equal(registro.numero,'77');
});
