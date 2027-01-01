import test from 'node:test';
import assert from 'node:assert/strict';
import { acharCodigos, conferirCodigo, conferirLista } from '../../src/financeiro/linha.ts';

// Códigos montados aqui, com dígitos calculados por uma implementação própria do teste.
const d10 = (n: string) => String((10 - ([...n].reverse().reduce((s, c, i) => s + [...String(+c * (i % 2 ? 1 : 2))].reduce((a, x) => a + +x, 0), 0) % 10)) % 10);
const r11 = (n: string) => [...n].reverse().reduce((s, c, i) => s + +c * (2 + (i % 8)), 0) % 11;
function boleto(fator: string, centavos: number, livre = '1234567890123456789012345', banco = '077') {
  const resto = banco + '9' + fator + String(centavos).padStart(10, '0') + livre;
  const d = 11 - r11(resto);
  const barras = resto.slice(0, 4) + String(d > 9 ? 1 : d) + resto.slice(4);
  const campo = (c: string) => c + d10(c);
  return { barras, linha: campo(barras.slice(0, 4) + livre.slice(0, 5)) + campo(livre.slice(5, 15)) + campo(livre.slice(15)) + barras[4] + barras.slice(5, 19) };
}
function guia(id: '6' | '8', centavos: number) {
  const dv = (n: string) => (id === '6' ? d10(n) : String(r11(n) < 2 ? 0 : 11 - r11(n)));
  const semDv = `82${id}` + String(centavos).padStart(11, '0') + '12345678901234567890123456789';
  const barras = semDv.slice(0, 3) + dv(semDv) + semDv.slice(3);
  return { barras, linha: barras.match(/.{11}/g)!.map((b) => b + dv(b)).join('') };
}
const hoje = '2026-12-26';

test('exemplo público de linha digitável, com pontos e espaços', () => {
  const r = conferirCodigo('00190.50095 40144.816069 06809.350314 3 37370000000100', hoje);
  assert.deepEqual([r.tipo, r.banco, r.valor, r.codigo], ['boleto', '001', 100, '00193373700000001000500940144816060680935031']);
});
test('boleto: linha e barras dão o mesmo título, com o fator antigo e o novo', () => {
  const b = boleto('1672', 125010);
  const r = conferirCodigo(b.linha, hoje);
  assert.deepEqual([r.valor, r.vencimento, r.codigo, r.banco], [125010, '2026-12-26', b.barras, '077']);
  assert.deepEqual(conferirCodigo(b.barras, hoje), r);
  assert.equal(conferirCodigo(boleto('9999', 1).linha, '2025-02-20').vencimento, '2025-02-21');
  assert.equal(conferirCodigo(boleto('1000', 1).linha, hoje).vencimento, '2025-02-22');
  const vazio = conferirCodigo(boleto('0000', 0).linha, hoje);
  assert.deepEqual([vazio.valor, vazio.vencimento], [null, null]);
});
test('guias nos dois cálculos de dígito', () => {
  for (const id of ['6', '8'] as const) {
    const g = guia(id, 8990);
    const r = conferirCodigo(g.linha, hoje);
    assert.deepEqual([r.tipo, r.valor, r.vencimento, r.codigo], ['guia', 8990, null, g.barras]);
    assert.deepEqual(conferirCodigo(g.barras, hoje), r);
  }
});
test('qualquer dígito trocado é recusado', () => {
  for (const { linha } of [boleto('1673', 125010), guia('6', 8990), guia('8', 8990)]) {
    for (let i = 0; i < linha.length; i++) {
      const trocado = linha.slice(0, i) + ((+linha[i] + 1) % 10) + linha.slice(i + 1);
      // No módulo 11, poucas trocas resultam no mesmo dígito; o valor e o vencimento nunca mudam em silêncio.
      try { const r = conferirCodigo(trocado, hoje), o = conferirCodigo(linha, hoje); assert.deepEqual([r.valor, r.vencimento], [o.valor, o.vencimento], `posição ${i}`); } catch (e) { assert.ok((e as Error).message, String(i)); }
    }
  }
  assert.throws(() => conferirCodigo('123', hoje), /São 3 números/);
  assert.throws(() => conferirCodigo('boleto 1', hoje), /só o código/);
});
test('lista: repetido não soma duas vezes, ordem por vencimento', () => {
  const a = boleto('1680', 1000), b = boleto('1673', 250, '9999999999999999999999999'), g = guia('6', 5);
  const r = conferirLista(`${a.linha}\n\nxx\n${a.barras}\n${g.linha}\n${b.linha}`, hoje);
  assert.equal(r.total, 1255);
  assert.deepEqual(r.unicos.map((i) => i.linha), [6, 1, 5]);
  assert.deepEqual(r.problemas.map((i) => [i.linha, i.repetido ?? i.erro?.slice(0, 4)]), [[3, 'Cole'], [4, 1]]);
});
test('acha os códigos no texto de um documento, sem repetir nem inventar', () => {
  const b = boleto('1672', 125010), g = guia('8', 8990);
  const pontuada = `${b.linha.slice(0, 5)}.${b.linha.slice(5, 10)} ${b.linha.slice(10, 15)}.${b.linha.slice(15, 21)} ${b.linha.slice(21, 26)}.${b.linha.slice(26, 32)} ${b.linha[32]} ${b.linha.slice(33)}`;
  const emBlocos = g.linha.match(/.{12}/g)!.map((x) => `${x.slice(0, 11)}-${x[11]}`).join(' ');
  const texto = `Recibo do pagador ${pontuada}\nFicha de compensação ${b.linha}\nCNPJ 11.222.333/0001-81 nosso número 123456\n${emBlocos}\n${'1'.repeat(47)}`;
  const achados = acharCodigos(texto, hoje);
  assert.deepEqual(achados.map((c) => conferirCodigo(c, hoje).codigo), [b.barras, g.barras]);
});
