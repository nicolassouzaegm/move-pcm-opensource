import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmedTaskId } from '../supabase/functions/auvo-delivery/preflight.mjs';
test('identifica tarefa Auvo confirmada nos formatos aceitos',()=>{
 assert.equal(confirmedTaskId({taskID:123456}),'123456');
 assert.equal(confirmedTaskId({taskId:'7004419'}),'7004419');
 assert.equal(confirmedTaskId({id:'123'}),'123');
});
test('rejeita identificadores ausentes ou inválidos',()=>{
 for(const input of [null,{}, {id:0},{id:-1},{id:'abc'},{id:'12.3'},{id:'12a'},{id:' 123'},{id:'\\ddd'}]) assert.throws(()=>confirmedTaskId(input),/não confirmado/);
});
