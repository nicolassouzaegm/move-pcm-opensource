import test from 'node:test';
import assert from 'node:assert/strict';
import {COLUNAS,definicaoFichaEpi,definicaoRelatorioDevolucoes,linhasDevolucao,linhasEpi,PENDENTE,TERMO,TITULO,TITULO_DEVOLUCOES} from '../src/domain/ficha.mjs';
import {CONDICOES,csv,DESTINOS,destinosDaDevolucao,destinosDe,resumoEstoque} from '../src/domain/epi.mjs';

const png=c=>'data:image/png;base64,'+c.repeat(40);
const pedido=x=>({id:1,item:'Óculos',ca:'1234',status:'received',delivered_at:'2026-01-10T12:00:00Z',signature_png:png('A'),safety_record_id:1,...x});
const registro=x=>({id:1,kind:'epi',title:'Óculos',issued_on:'2026-01-10',reference:'1234',voided_at:null,...x});

test('cada entrega leva só a própria assinatura; sem assinatura fica pendente',()=>{
 const l=linhasEpi([registro(),registro({id:2,title:'Capacete'})],[
  pedido({}),pedido({id:2,item:'Capacete',safety_record_id:2,signature_png:png('B'),delivered_at:'2026-02-01T12:00:00Z'}),
  pedido({id:3,item:'Luva',status:'delivered',signature_png:null,safety_record_id:null,delivered_at:'2026-03-01T12:00:00Z'}),
  pedido({id:4,item:'Bota',status:'requested',delivered_at:null})]);
 assert.deepEqual(l.map(x=>[x.data,x.descricao,x.assinatura]),[['10/01/2026','Óculos',png('A')],['01/02/2026','Capacete',png('B')],['01/03/2026','Luva',null]]);
});
test('lançamento manual entra pendente; anulado e outros tipos ficam de fora; CA é o da época',()=>{
 const l=linhasEpi([registro({id:7,title:'Cinto',reference:'99',issued_on:'2025-05-05'}),registro({id:8,voided_at:'x'}),registro({id:9,kind:'aso'}),registro({id:1,voided_at:'x'})],[pedido({})]);
 assert.deepEqual(l,[{data:'05/05/2025',descricao:'Cinto',ca:'99',assinatura:null}]);
});
test('a data é a de Brasília',()=>{
 assert.equal(linhasEpi([],[pedido({delivered_at:'2026-01-11T01:30:00Z'})])[0].data,'10/01/2026');
});
test('o documento tem só título, termo, identificação e as quatro colunas',()=>{
 const d=definicaoFichaEpi({name:'Fulano',job_title:'Técnico'},[{data:'01/01/2026',descricao:'Luva',ca:'1',assinatura:null}],'<svg/>',{name:'Empresa',cnpj:'0'});
 const texto=JSON.stringify(d);
 assert.equal(d.pageSize,'A4');assert.ok(texto.includes(TITULO)&&texto.includes(TERMO[0].slice(0,40))&&texto.includes(PENDENTE));
 for(const fora of ['Emitida','ASO','Treinamento','Autorização','Ferramentas','Assinatura do colaborador','Responsável'])assert.ok(!texto.includes(fora),fora);
 const tabela=d.content.at(-1).table;
 assert.deepEqual(tabela.body[0].map(c=>c.text),['Data de entrega','Descrição','CA','Assinatura']);
 assert.equal(tabela.headerRows,1);assert.equal(tabela.dontBreakRows,true);
 const total=COLUNAS.reduce((a,b)=>a+b);assert.deepEqual(COLUNAS.map(w=>Math.round(w/total*100)),[18,37,15,30]);
});

test('entrega direta: usa a data da entrega e identifica tamanho, quantidade e unidade; divergência e cancelamento ficam fora',()=>{
 const l=linhasEpi([],[pedido({item:'Cinto paraquedista',delivery_date:'2026-01-05',size:'G',unit_code:'CIN-001',safety_record_id:null}),
  pedido({id:2,item:'Manguito',quantity:2,ca:null,status:'delivered',signature_png:null,safety_record_id:null,delivery_date:'2026-02-01'}),
  pedido({id:3,status:'disputed'}),pedido({id:4,status:'cancelled'})]);
 assert.deepEqual(l,[{data:'05/01/2026',descricao:'Cinto paraquedista · Tam. G · CIN-001',ca:'1234',assinatura:png('A')},{data:'01/02/2026',descricao:'Manguito · Qtd. 2',ca:'—',assinatura:null}]);
});
test('devoluções saem em relatório próprio, ligado à entrega, sem mexer na ficha',()=>{
 const l=linhasDevolucao([{id:1,request_id:1,quantity:1,condition:'desgaste',found_condition:'bom',received_quantity:1,status:'confirmed',destination:'inspection',requested_at:'2026-03-01T12:00:00Z',resolved_at:'2026-03-02T12:00:00Z',resolved_by:'g'},
  {id:2,request_id:1,quantity:1,condition:'bom',status:'refused',justification:'Não entregue',requested_at:'2026-04-01T12:00:00Z',resolved_at:'2026-04-01T13:00:00Z',resolved_by:'g'}],
  [pedido({item:'Cinto',unit_code:'CIN-001'})],new Map([['g','Gestora']]),CONDICOES,DESTINOS);
 assert.equal(l[0].equipamento,'Cinto · CIN-001 · CA 1234');assert.match(l[0].situacao,/Confirmada em 02\/03\/2026 por Gestora · Aguardando inspeção/);assert.match(l[1].situacao,/Recusada.*Não entregue/);
 assert.ok(JSON.stringify(definicaoRelatorioDevolucoes({name:'Fulano'},l,'<svg/>',{name:'E',cnpj:'0'})).includes(TITULO_DEVOLUCOES));
});
test('estoque não conta a mesma peça duas vezes e a responsabilidade só encerra no que foi confirmado',()=>{
 const r=resumoEstoque([{id:1}],[{catalog_id:1,state:'available',quantity:3},{catalog_id:1,state:'discarded',quantity:1}],
  [{catalog_id:1,state:'with_employee'},{catalog_id:1,state:'inspection'}],
  [{id:1,catalog_id:1,status:'delivered',quantity:2},{id:2,catalog_id:1,status:'received',quantity:5,returned_qty:1,returnable:true},{id:3,catalog_id:1,status:'received',quantity:9,returnable:false},{id:4,catalog_id:1,status:'cancelled',quantity:7}],
  [{request_id:2,status:'pending',quantity:2},{request_id:2,status:'refused',quantity:4}])[0];
 assert.deepEqual([r.available,r.reserved,r.with_employee,r.return_pending,r.inspection,r.discarded,r.total],[3,2,2,2,1,1,10]);
 assert.ok(!destinosDaDevolucao('bom',true).includes('available'));assert.ok(!destinosDaDevolucao('danificado',false).includes('available'));
 assert.ok(!destinosDe('cleaning',true).includes('available'));assert.ok(destinosDe('inspection',true).includes('available'));
 assert.match(csv([['=1+1','a"b']]),/"'=1\+1";"a""b"/);
});
test('devolução e perda registradas pela gestão aparecem identificadas no relatório',()=>{
 const base={request_id:1,quantity:1,received_quantity:1,by_manager:true,status:'confirmed',requested_at:'2026-05-01T12:00:00Z',resolved_at:'2026-05-01T12:00:00Z',resolved_by:'g'};
 const l=linhasDevolucao([{...base,id:1,condition:'perda',found_condition:'perda',destination:'discarded',reason:'Extraviada'}],[pedido({item:'Luva'})],new Map([['g','Gestora']]),{perda:'Perda ou extravio'},DESTINOS);
 assert.equal(l[0].condicao,'Perda ou extravio');assert.equal(l[0].situacao,'Perda registrada pela gestão em 01/05/2026 por Gestora · Descartado: Extraviada');
});
