import { test } from 'node:test';
import assert from 'node:assert/strict';
import {chaveTeste,resultadoTeste} from '../../supabase/functions/financeiro/dominio/retornoNacional.ts';

const id='DPS312770121122233300018110001000000000000001';
const chave='312770122112223330001810000000000467261210001AB9W4';
const dados={chaveAcesso:chave,tipoAmbiente:2,idDps:id};
test('Retorno 1.02 aceita letras ou só números, confere ambiente, emitente e DPS',()=>{
 assert.equal(chaveTeste(dados,id),chave);
 const numerica=chave.replace('AB9W','1234');
 assert.equal(chaveTeste({...dados,chaveAcesso:numerica},id),numerica);
 assert.equal(chaveTeste({...dados,tipoAmbiente:1},id),null);
 assert.equal(chaveTeste({...dados,idDps:id+'1'},id),null);
 assert.equal(chaveTeste({...dados,chaveAcesso:chave.replace('11222','11333')},id),null);
});
test('201 sem dados suficientes consulta a mesma DPS sem segundo envio',async()=>{
 const chamadas:string[]=[];
 const resultado=await resultadoTeste(id,false,async(r,m)=>{
  chamadas.push(m+' '+r);
  return m==='POST'?new Response('',{status:201}):Response.json({chaveAcesso:chave});
 });
 assert.deepEqual(chamadas,['POST nfse','GET dps/'+id.slice(3)]);
 assert.ok(resultado.includes(chave));
});
test('Consulta não transmite, nem após falha',async()=>{
 const chamadas:string[]=[];
 const resultado=await resultadoTeste(id,true,async(r,m)=>{chamadas.push(m+' '+r);throw Error();});
 assert.deepEqual(chamadas,['GET dps/'+id.slice(3)]);
 assert.ok(resultado.includes('Não reenvie'));
});
test('201 válido encerra com uma chamada',async()=>{
 const chamadas:string[]=[];
 const resultado=await resultadoTeste(id,false,async(r,m)=>{chamadas.push(m+' '+r);return Response.json(dados,{status:201})});
 assert.deepEqual(chamadas,['POST nfse']);
 assert.ok(resultado.includes(chave));
});

test('consulta SEFIN usa 42 caracteres sem prefixo e preserva os zeros da sequência',async()=>{
 const chamadas:string[]=[];
 const resultado=await resultadoTeste(id,true,async(r,m)=>{
  chamadas.push(m+' '+r);
  return Response.json({tipoAmbiente:2,idDps:id.slice(3),chaveAcesso:chave});
 });
 assert.deepEqual(chamadas,['GET dps/312770121122233300018110001000000000000001']);
 assert.ok(resultado.includes(chave));
});

test('falhas ambiguas nunca repetem POST na mesma tentativa',async()=>{
 for(const status of [401,403,409,429,500,502,503,504]){
  const chamadas:string[]=[];
  const resultado=await resultadoTeste(id,false,async(r,m)=>{
   chamadas.push(m+' '+r);
   return new Response('indisponivel',{status});
  });
  assert.deepEqual(chamadas,['POST nfse','GET dps/'+id.slice(3)]);
  assert.ok(resultado.includes('Não reenvie'));
 }
});
test('timeout de envio recupera chave apenas por consulta',async()=>{
 const chamadas:string[]=[];
 const resultado=await resultadoTeste(id,false,async(r,m)=>{
  chamadas.push(m+' '+r);
  if(m==='POST')throw Error('timeout');
  return Response.json(dados);
 });
 assert.deepEqual(chamadas,['POST nfse','GET dps/'+id.slice(3)]);
 assert.ok(resultado.includes(chave));
});
test('rejeicao fiscal explicita informa codigo sem repetir envio',async()=>{
 const chamadas:string[]=[];
 const resultado=await resultadoTeste(id,false,async(r,m)=>{
  chamadas.push(m+' '+r);
  return Response.json({erros:[{Codigo:'E1234'}]},{status:400});
 });
 assert.deepEqual(chamadas,['POST nfse']);
 assert.ok(resultado.includes('E1234'));
});
test('consulta com ambiente ou DPS divergente nao confirma emissao',async()=>{
 for(const retorno of [{...dados,tipoAmbiente:1},{...dados,idDps:id.slice(0,-1)+'2'}]){
  const resultado=await resultadoTeste(id,true,async()=>Response.json(retorno));
  assert.ok(resultado.includes('Não reenvie'));
  assert.ok(!resultado.includes(chave));
 }
});

test('rejeicao sem codigo reconhecivel permanece incerta e consulta sem retransmitir',async()=>{
 for(const body of [{erros:[]},{erros:[{Codigo:'invalid code'}]},{}]){
  const chamadas:string[]=[];
  const resultado=await resultadoTeste(id,false,async(r,m)=>{
   chamadas.push(m+' '+r);
   return m==='POST'?Response.json(body,{status:400}):new Response('',{status:404});
  });
  assert.deepEqual(chamadas,['POST nfse','GET dps/'+id.slice(3)]);
  assert.ok(resultado.includes('Não reenvie'));
 }
});
test('rejeicao com codigo nao autoriza desbloqueio da reserva',async()=>{
 const resultado=await resultadoTeste(id,false,async()=>Response.json({erros:[{Codigo:'E1234'}]},{status:400}));
 assert.ok(resultado.includes('E1234'));
 assert.ok(resultado.includes('reserva permanece ativa'));
});


import {recuperarXmlTeste} from '../../supabase/functions/financeiro/dominio/retornoNacional.ts';
for(const status of [401,403]){
 test('SEFIN '+status+' identifica a etapa sem expor resposta ou reenviar',async()=>{
  const negar=()=>new Response('dados privados',{status});
  const msg=await resultadoTeste(id,true,async()=>negar());
  assert.ok(msg.includes('HTTP '+status)&&msg.includes('GET /dps')&&!msg.includes('privados'));
  const calls:string[]=[];
  const envio=await resultadoTeste(id,false,async(_,m)=>{
   calls.push(m);return m==='POST'?negar():new Response(null,{status:404});
  });
  assert.deepEqual(calls,['POST','GET']);assert.match(envio,/POST \/nfse/);
  await assert.rejects(recuperarXmlTeste(id,async()=>negar()),/GET \/dps/);
  await assert.rejects(recuperarXmlTeste(id,async r=>r.startsWith('dps/')?Response.json(dados):negar()),/GET \/nfse/);
 });
}
