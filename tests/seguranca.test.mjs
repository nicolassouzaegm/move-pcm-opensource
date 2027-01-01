import test from 'node:test';
import assert from 'node:assert/strict';
import {classificar,dossie,filtrar,porConfirmar} from '../src/domain/seguranca.mjs';

const r=(id,o={})=>({id,profile_id:'u',kind:'treinamento',title:'NR-35',issued_on:'2026-01-01',expires_on:null,reference:'',note:'',acknowledged_at:null,voided_at:null,void_reason:null,...o});

test('renovação substitui o anterior; anulado não substitui nada', () => {
  const lista = classificar([r(1, { expires_on: '2026-06-01' }), r(2, { issued_on: '2026-06-01', title: 'nr-35 ', expires_on: '2027-06-01' }),
    r(3, { kind: 'aso', title: 'Periódico', expires_on: '2026-12-25' }), r(4, { kind: 'aso', title: 'Periódico', issued_on: '2026-12-01', voided_at: 'x' }),
    r(5, { profile_id: 'v', expires_on: '2027-01-25' }), r(6, { profile_id: 'w' })], '2026-12-26');
  assert.deepEqual(lista.map(x => x.situacao), ['substituido', 'valido', 'vencido', 'anulado', 'vencendo', 'sem']);
  assert.deepEqual(lista.filter(porConfirmar).map(x => x.id), [2, 3, 5, 6]);
  const nomes = new Map([['u', 'A'], ['v', 'B'], ['w', 'C']]);
  assert.deepEqual(filtrar(lista, {}, nomes).map(x => x.id), [3, 5, 2, 6, 1, 4]);
  assert.deepEqual(filtrar(lista, { pessoa: 'u', situacao: 'confirmar' }, nomes).map(x => x.id), [3, 2]);
});

test('a planilha neutraliza texto que começaria como fórmula', () => {
  const t = dossie(classificar([r(1, { title: '=1+1', note: '@x' })], '2026-12-26'), new Map([['u', 'Pessoa']]));
  assert.match(t, /"'=1\+1"/);
  assert.match(t, /"'@x"/);
});
