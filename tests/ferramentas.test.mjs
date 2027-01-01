import test from 'node:test';
import assert from 'node:assert/strict';
import {calibracao,filtrar,movimentosPossiveis,termoPendente,ultimas} from '../src/domain/ferramentas.mjs';

const f=(id,o={})=>({id,code:'FER-'+id,name:'Ferramenta '+id,serial_number:'',condition:'boa',calibration_due:null,holder_id:null,lost:false,active:true,...o});

test('o que se pode registrar segue a situação', () => {
  assert.deepEqual(movimentosPossiveis(f('1')), ['entrega', 'perda']);
  assert.deepEqual(movimentosPossiveis(f('1', { holder_id: 'u' })), ['devolucao', 'transferencia', 'perda']);
  assert.deepEqual(movimentosPossiveis(f('1', { holder_id: 'u', lost: true })), ['recuperacao']);
  assert.deepEqual(movimentosPossiveis(f('1', { active: false })), []);
});

test('calibração: vencida, a vencer em 30 dias ou em dia', () => {
  const c = d => calibracao(f('1', { calibration_due: d }), '2026-12-26');
  assert.deepEqual([c('2026-12-25'), c('2026-12-26'), c('2027-01-25'), c('2027-01-26'), c(null)], ['vencida', 'vencendo', 'vencendo', '', '']);
});

test('o termo vale só para a última movimentação, e os filtros contam certo', () => {
  const movimentos = [{ id: 2, tool_id: '1', to_id: 'u', accepted_at: null }, { id: 1, tool_id: '1', to_id: 'x', accepted_at: null },
    { id: 3, tool_id: '2', to_id: 'u', accepted_at: null }, { id: 4, tool_id: '2', to_id: null, accepted_at: null }];
  assert.equal(termoPendente(ultimas(movimentos).get('1')).id, 2);
  assert.equal(termoPendente(ultimas(movimentos).get('2')), null);
  const lista = [f('1', { holder_id: 'u' }), f('2'), f('3', { lost: true }), f('4', { active: false })];
  const ids = (situacao, termo) => filtrar(lista, { situacao, termo }, new Map([['u', 'Pessoa Fictícia']]), '2026-12-26', movimentos).map(x => x.id);
  assert.deepEqual([ids(''), ids('estoque'), ids('entregue'), ids('termo'), ids('perdida'), ids('baixada'), ids('', 'fictícia'), ids('', 'fer-2')],
    [['1', '2', '3'], ['2'], ['1'], ['1'], ['3'], ['4'], ['1'], ['2']]);
});

test('com equipe vale como entregue e falta o recebimento', () => {
  const lista=[f('1',{team_id:7})],mov=[{id:1,tool_id:'1',to_id:null,to_team:7,accepted_at:null}];
  assert.deepEqual(movimentosPossiveis(lista[0]),['devolucao','transferencia','perda']);
  for(const situacao of ['entregue','termo'])assert.equal(filtrar(lista,{situacao},new Map(),'2026-12-26',mov).length,1,situacao);
  assert.equal(filtrar(lista,{termo:'equipe um'},new Map([[7,'Equipe Um']]),'2026-12-26',mov).length,1);
});
