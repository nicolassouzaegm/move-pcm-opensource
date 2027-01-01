import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {documentName,orderNumber} from '../src/domain/nome-arquivo.mjs';
const html=fs.readFileSync(new URL('../public/propostas/index.html',import.meta.url),'utf8');
const code=html.slice(html.indexOf('const nameSkip='),html.indexOf('// O navegador sugere'));
const proposta=new Function(code+';return documentName')();
const cases=[
 ['RST 01 EMPREENDIMENTOS IMOBILIARIOS SPE LTDA','85841682','RST Empreendimentos - 85841682'],
 ['RST Empreendimentos','85841683','RST Empreendimentos - 85841683'],
 ['Maria Exemplo','#12/2026','Maria Exemplo - 12-2026'],
 ['Maria Exemplo','#12.1/2026','Maria Exemplo - 12.1-2026'],
 ['MARIA DA SILVA SOUZA','7','Maria Silva - 7'],
 ['ÓTICA e Cia/Centro: "A"','7','Ótica Cia - 7'],
 ['Fulano','7','Fulano - 7'],['','7','Cliente - 7'],
];
test('nome do arquivo usa os dois primeiros nomes do cliente e o número, igual na OS e na proposta',()=>{
 for(const [client,number,expected] of cases)for(const name of [documentName,proposta])assert.equal(name('X',client,number),'X - '+expected);
});
test('número da OS é o da tarefa integrada ou o começo da identificação',()=>{
 assert.equal(orderNumber('5d90f773-d78b-4e38-b776-ed3b7eb17c5b',85841682),'85841682');
 assert.equal(orderNumber('5d90f773-d78b-4e38-b776-ed3b7eb17c5b',null),'5D90F773');
});
