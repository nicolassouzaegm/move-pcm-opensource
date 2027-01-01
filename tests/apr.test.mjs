import test from 'node:test';
import assert from 'node:assert/strict';
import {alertasEquipe,documento,problemas} from '../src/domain/apr.mjs';

const pessoas=[{id:'a',name:'Pessoa A'},{id:'b',name:'Pessoa B'}];
const base={local:'Hotel',atividade:'Troca',data:'2026-12-28',responsavel:'R',emergencia:'',pessoas:['a'],outros:' Ajudante \n\n',etapas:[{id:'1',etapa:'e',perigo:'p',medidas:'m'}],permissao:false,tipo:'',inicio:'',fim:'',autorizador:'',condicoes:''};

test('APR completa gera; sem equipe, etapa ou medida não gera',()=>{
 assert.deepEqual(problemas(base,pessoas),[]);
 assert.equal(problemas({...base,pessoas:[],outros:''},pessoas).length,1);
 assert.equal(problemas({...base,etapas:[{id:'1',etapa:'e',perigo:'p',medidas:' '}]},pessoas).length,1);
 assert.deepEqual(documento(base,pessoas).equipe,['Pessoa A','Ajudante']);assert.equal(documento(base,pessoas).permissao,null);
});
test('permissão exige horário coerente, autorizador e condições escritas',()=>{
 const pt={...base,permissao:true,tipo:'Altura',inicio:'08:00',fim:'08:00',autorizador:'G',condicoes:'Área isolada'};
 assert.equal(problemas(pt,pessoas).length,1);
 assert.equal(problemas({...pt,fim:'17:00',condicoes:' '},pessoas).length,1);
 assert.deepEqual(documento({...pt,fim:'17:00'},pessoas).permissao.condicoes,['Área isolada']);
});
test('alerta da equipe: vencido e sem treinamento; anulado não conta',()=>{
 const r=[{profile_id:'a',kind:'treinamento',situacao:'vencido',voided_at:null},{profile_id:'b',kind:'treinamento',situacao:'anulado',voided_at:'2026-12-01'}];
 assert.deepEqual(alertasEquipe(['a','b'],r,pessoas),['Pessoa A: 1 registro(s) vencido(s).','Pessoa B: nenhum treinamento lançado.']);
});
