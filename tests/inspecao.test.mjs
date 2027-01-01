import test from 'node:test';
import assert from 'node:assert/strict';
import {unzipSync,strFromU8} from 'fflate';
import {contagem,documento,docx,problemas} from '../src/domain/inspecao.mjs';

const item=x=>({id:'i',situacao:'ok',local:'Casa de máquinas',descricao:'',medicao:'',unidade:'',instrumento:'',criterio:'',referencia:'',recomendacao:'',prazo:'',fotos:[],...x});
const minuta=x=>({id:'m',titulo:'',cliente:'Condomínio <A> & "B"',endereco:'',equipamento:'EL-01',data:'2026-12-26',inspetor:'Pessoa teste',objetivo:'',conclusao:'',soNaoConformes:true,itens:[item({}),item({situacao:'nc',local:'Porta',descricao:'Contato solto\nno 3º andar',medicao:'4,5',unidade:'mm',instrumento:'Paquímetro',fotos:[{name:'a.jpg',bytes:new Uint8Array([255,216,255,217]).buffer,largura:1400,altura:700}]})],...x});

test('só libera documento completo; medição pede unidade e instrumento',()=>{
 assert.deepEqual(problemas(minuta()),[]);
 const p=problemas(minuta({cliente:' ',data:'',itens:[item({situacao:'',local:''}),item({situacao:'nc',medicao:'3'})]}));
 assert.deepEqual(p,['Informe o cliente.','Informe a data da inspeção.','Item 1: escolha a situação.','Item 1: informe o sistema ou local.','Item 2: descreva a não conformidade.','Item 2: medição precisa de unidade e instrumento.']);
 assert.deepEqual(problemas(minuta({itens:[]})),['Inclua ao menos um item.']);
});

test('detalha só as não conformidades e conta todos os itens, mantendo o número de cada um',()=>{
 const d=documento(minuta());
 assert.deepEqual(contagem(minuta().itens),{nc:1,ok:1,na:0,nv:0});
 assert.equal(d.resumo,'2 itens registrados: 1 não conforme, 1 conforme.');
 assert.deepEqual(d.itens.map(i=>i.titulo),['2. Porta — Não conforme']);
 assert.deepEqual(d.itens[0].campos,[['O que foi observado','Contato solto\nno 3º andar'],['Valor medido','4,5 mm'],['Instrumento','Paquímetro']]);
 assert.equal(documento(minuta({soNaoConformes:false})).itens.length,2);
 assert.equal(documento(minuta({itens:[item({})]})).vazio,'Nenhuma não conformidade registrada nos itens desta minuta.');
});

test('Word sai como pacote válido, com texto escapado, foto proporcional e aviso de minuta',()=>{
 const z=unzipSync(docx(minuta(),{name:'Move',cnpj:'1',crea:'2',address:'Rua',phone:'3',email:'x@y'}));
 const doc=strFromU8(z['word/document.xml']);
 assert.ok(doc.includes('Condomínio &lt;A&gt; &amp; &quot;B&quot;'));
 assert.ok(doc.includes('MINUTA'));
 assert.ok(doc.includes('<wp:extent cx="2880000" cy="1440000"/>'));
 assert.equal(z['word/media/foto1.jpg'].length,4);
 assert.ok(strFromU8(z['word/_rels/document.xml.rels']).includes('media/foto1.jpg'));
});
