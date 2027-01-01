import test from 'node:test';
import assert from 'node:assert/strict';
import {clientContact,clientPayload} from '../supabase/functions/auvo-sync/client-payload.mjs';

test('telefones e e-mails do Auvo vêm em listas e voltam iguais',()=>{
 const lido=clientContact({phoneNumber:['(33) 1',' ','(33) 2'],email:['a@x.invalid']});
 assert.deepEqual(lido,{phone:'(33) 1; (33) 2',email:'a@x.invalid'});
 const p=clientPayload({id:'1',name:'X',...lido});assert.deepEqual([p.phoneNumber,p.email],[['(33) 1','(33) 2'],['a@x.invalid']]);
 assert.deepEqual(clientContact({phoneNumber:[],email:null}),{phone:'',email:''});
 assert.ok(!('phoneNumber' in clientPayload({id:'1',name:'X',phone:null})),'sem telefone no PCM, o do Auvo não é apagado');
});

test('cliente envia name e não description, conserva externalId e normaliza CPF/CNPJ',()=>{
 const p=clientPayload({id:'test-fixture',name:'  Cliente Exemplo  ',tax_document:'529.982.247-25'});
 assert.equal(p.name,'Cliente Exemplo');assert.ok(!('description' in p));
 assert.equal(p.externalId,'MOVE-PCM-CLIENT-test-fixture');assert.equal(p.cpfCnpj,'52998224725');
 assert.equal(clientPayload({id:'1',name:'Empresa',tax_document:'04.252.011/0001-10'}).cpfCnpj,'04252011000110');
 assert.ok(!('cpfCnpj' in clientPayload({id:'1',name:'Sem documento',tax_document:' '})));
});
test('documento informado inválido impede envio e informa a correção',()=>{
 for(const tax_document of ['529.982.247-26','111.111.111-11','04.252.011/0001-11','123','529A98224725']){
  assert.throws(()=>clientPayload({id:'1',name:'Cliente',tax_document}),/CPF\/CNPJ inválido/);
 }
 assert.throws(()=>clientPayload({id:'1',name:' '}),/Cliente sem nome/);
});
