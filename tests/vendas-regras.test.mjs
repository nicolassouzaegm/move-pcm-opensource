import test from 'node:test';
import assert from 'node:assert/strict';
import {classificar,licitacao} from '../supabase/functions/vendas-radar/filtro.ts';
import {cidade,lerFiemg,licitacaoFiemg} from '../supabase/functions/vendas-radar/fiemg.ts';
import {lerPagina} from '../supabase/functions/vendas-radar/portal.ts';
import {lerValor,prazo,situacaoProposta,tarefas,valorPropostas,visiveis,whatsapp} from '../src/vendas/regras.ts';

const compra={numeroControlePNCP:'1-1-1/2026',objetoCompra:'Manutenção preventiva de ELEVADORES',situacaoCompraId:1,valorTotalEstimado:0,dataEncerramentoProposta:'2026-12-28T08:00:00',anoCompra:2026,sequencialCompra:7,orgaoEntidade:{cnpj:'123',razaoSocial:'PREFEITURA'},unidadeOrgao:{municipioNome:'Ipatinga',codigoIbge:'3131307'}};

test('radar separa os serviços da Move e ignora o resto',()=>{
 assert.deepEqual(classificar('Laudo de SPDA e para-raios'),['SPDA / para-raios']);
 assert.deepEqual(classificar('Contratação de manutenção em aparelhos de ar-condicionado'),[]);
 assert.deepEqual(classificar('Aquisição de gêneros alimentícios'),[]);
 assert.deepEqual(classificar('Manutenção de caldeira para equipamentos hospitalares'),[]);
});
test('inspeção, vistoria e laudo de caminhões, tratores e máquinas pesadas entram; outros serviços nessas máquinas não',()=>{
 for(const m of ['trator de esteira','tratores agrícolas','caminhão munck','caminhões-pipa','retroescavadeira','retro-escavadeiras','escavadeira hidráulica','pá carregadeira','pás-carregadeiras','minicarregadeira','motoniveladora','patrol','rolos compactadores','empilhadeira','máquinas pesadas'])
  for(const s of ['Inspeção','Vistoria','Laudo'])assert.deepEqual(classificar(`[Portal de Compras Públicas] - ${s} de ${m}`),['Laudos e inspeções'],`${s} de ${m}`);
 for(const t of ['Manutenção e inspeção de tratores','Inspeção e manutenção de tratores','Locação de caminhão com vistoria do trator','Aquisição de peças e inspeção de escavadeira','Limpeza de caixas de inspeção com caminhão','Laudo médico para caminhoneiro'])assert.deepEqual(classificar(t),[],t);
});
test('mão de obra só em elevadores; nas outras áreas, só trabalho técnico',()=>{
 const casos={
  'Elevadores':['Manutenção preventiva e corretiva de elevadores','Instalação de plataforma elevatória'],
  'SPDA / para-raios':['Inspeção do SPDA','Elaboração de projeto de SPDA','Execução de laudo de para-raios','Projeto para instalação de SPDA'],
  'Elétrica (NR-10, termografia)':['Termografia em quadros','Vistoria e laudo das instalações elétricas','Projeto elétrico da escola','Adequação do prontuário NR-10'],
  'Máquinas (NR-12)':['Inspeção de máquinas para adequação à NR-12'],
  'Ar-condicionado / PMOC':['Elaboração de PMOC - Plano de Manutenção, Operação e Controle','Projeto de climatização do hospital'],
  'Incêndio / AVCB':['Projeto de prevenção e combate a incêndio','Renovação de AVCB','Laudo do sistema de hidrantes'],
  'Caldeiras e vasos (NR-13)':['Inspeção de caldeira conforme NR-13'],
 };
 for(const [servico,textos] of Object.entries(casos))for(const t of textos)assert.ok(classificar(t).includes(servico),t);
 for(const t of ['Manutenção de SPDA','Projeto e execução de SPDA','Projeto e instalação de para-raios','Elaboração de laudo e manutenção elétrica','Execução de instalações elétricas conforme projeto','Manutenção de ar-condicionado com elaboração de PMOC','Instalação de sistema de combate a incêndio','Recarga de extintores para renovação do AVCB','Inspeção e manutenção de caldeiras','Manutenção de grupo gerador','Executar obras de adequação para o AVCB','Fornecimento e instalação de máquinas conforme NR-12'])assert.deepEqual(classificar(t),[],t);
});
test('licitação guarda hora de Brasília, código da cidade e link; zero é valor não informado',()=>{
 const l=licitacao(compra);
 assert.equal(l.encerra,'2026-12-28T08:00:00-03:00');assert.equal(l.valor,null);assert.equal(l.ibge,'3131307');
 assert.equal(l.link,'https://pncp.gov.br/app/editais/123/2026/7');assert.equal(l.aberta,true);
 assert.equal(licitacao({...compra,situacaoCompraId:2}).aberta,false);
 assert.equal(licitacao({...compra,objetoCompra:null}),null);
});
test('portal: corpo vazio é zero resultado; erro e formato estranho não passam por vazio',async()=>{
 const com=(corpo,status=200)=>lerPagina('ES',9,1,new Date('2026-12-23'),async()=>new Response(corpo,{status}));
 assert.deepEqual(await com(''),{compras:[],paginas:0});
 await assert.rejects(com('x',503),/503/);await assert.rejects(com('{"message":"x"}'),/inesperada/);
});
const agora=Date.parse('2026-12-23T12:00:00-03:00');
const l=(x={})=>({id:'a',km:100,encerra:'2026-12-28T08:00:00-03:00',servicos:['Elevadores'],aberta:true,situacao:'nova',...x});
test('lista respeita prazo, raio e serviços; distância desconhecida aparece',()=>{
 const ver=(x,a={})=>visiveis([l(x)],{raio_km:300,servicos_ocultos:[],...a},agora).length;
 assert.equal(ver(),1);assert.equal(ver({km:null}),1);assert.equal(ver({encerra:null}),1);
 assert.equal(ver({km:301}),0);assert.equal(ver({km:301},{raio_km:null}),1);
 assert.equal(ver({encerra:'2026-12-23T11:59:00-03:00'}),0);assert.equal(ver({aberta:false}),0);
 assert.equal(ver({},{servicos_ocultos:['Elevadores']}),0);assert.equal(ver({servicos:['Elevadores','Gás']},{servicos_ocultos:['Elevadores']}),1);
 assert.equal(prazo('2026-12-24T00:30:00-03:00',agora).texto,'Encerra amanhã');
});
test('para fazer agora: contatos e prazos, do mais urgente; fechado não aparece',()=>{
 const n=(id,x)=>({id,etapa:'novo',proximo_contato:null,licitacao_id:null,...x});
 const r=tarefas([n('futuro',{proximo_contato:'2026-12-30'}),n('hoje',{proximo_contato:'2026-12-23'}),n('atrasado',{proximo_contato:'2026-12-20'}),n('ganho',{etapa:'ganho',proximo_contato:'2026-12-01'}),n('edital',{licitacao_id:'a'}),n('enviada',{licitacao_id:'a',etapa:'proposta'})],[l({situacao:'interesse'})],agora);
 assert.deepEqual(r.map(x=>x.negocio.id),['atrasado','hoje','edital']);assert.equal(r[0].motivo,'Contato atrasado há 3 dias');
});
test('valor e WhatsApp',()=>{
 for(const [t,v] of [['12.500,90',12500.9],['R$ 12500,90',12500.9],['12500.90',12500.9],['1.500',1500],['',null]])assert.equal(lerValor(t),v,t);
 for(const t of ['abc','-5','1,2,3'])assert.throws(()=>lerValor(t));
 assert.equal(whatsapp('(33) 99999-0000'),'https://wa.me/5533999990000');assert.equal(whatsapp('+55 33 99999-0000'),'https://wa.me/5533999990000');assert.equal(whatsapp('9999-0000'),null);
});

const processo=(n,x={})=>({nCdProcesso:n,nCdModulo:59,sNrProcessoDisplay:'SDE 2026000'+n,sNmEmpresa:'SESI/DRMG - SEDE',sNmModalidadeTipo:'Processo de seleção sem disputa',sDsSituacao:'Em andamento',sDsObjeto:'Conserto do elevador da Escola SESI Ipatinga',tDtFinal:'/Date(1798549200000)/',...x});
test('Fiemg: a cidade sai do texto e a dúvida fica em branco',()=>{
 for(const [texto,nome] of [['Escola SESI Poços de Caldas, Avenida João Pinheiro, 1046, Poços de Caldas/MG.','Poços de Caldas'],['Rua Santo Agostinho, Bairro Horto Florestal, Belo Horizonte - MG','Belo Horizonte'],['Atendimento ao SENAI Ouro Branco','Ouro Branco'],['Unidade SST Governador Valadares.','Governador Valadares']])assert.equal(cidade(texto)?.nome,nome,texto);
 for(const texto of ['Unidades em Betim e Contagem','Todas as unidades de Minas Gerais'])assert.equal(cidade(texto),null,texto);
});
test('Fiemg: vira licitação da Move com prazo, link e situação',()=>{
 const l=licitacaoFiemg(processo(7));
 assert.equal(l.id,'FIEMG-7');assert.equal(l.orgao,'SESI (Sistema Fiemg)');assert.equal(l.ibge,'3131307');assert.equal(l.encerra,'2026-12-29T13:00:00.000Z');assert.equal(l.aberta,true);assert.equal(l.valor,null);
 assert.equal(l.link,'https://compras.fiemg.com.br/Portal/Mural.aspx?nCdModulo=59&sDsProcesso=SDE%2020260007&nCdProcesso=7');
 assert.equal(licitacaoFiemg(processo(8,{sDsSituacao:'Cancelado'})).aberta,false);assert.equal(licitacaoFiemg(processo(9,{sDsObjeto:'Aquisição de lanches'})),null);
});
test('Fiemg: para nos vencidos, segue quando a página vem cheia e recusa resposta estranha',async()=>{
 const agora=new Date('2026-12-24T12:00:00Z'),vencido={tDtFinal:'/Date(1797942600000)/'};
 const responder=(...paginas)=>{const pedidos=[];return {pedidos,buscar:async(_,o)=>{pedidos.push(JSON.parse(o.body).dtoProcesso.dtoPaginacao.nPaginaDe);return new Response(JSON.stringify({d:paginas[pedidos.length-1]}))}}};
 const curta=responder([processo(1),processo(2,vencido)]);assert.deepEqual((await lerFiemg(agora,curta.buscar)).map(p=>p.nCdProcesso),[1]);assert.deepEqual(curta.pedidos,[1]);
 const cheia=responder(Array.from({length:150},(_,n)=>processo(n)),[processo(200),processo(201,vencido)]);assert.equal((await lerFiemg(agora,cheia.buscar)).length,151);assert.deepEqual(cheia.pedidos,[1,151]);
 await assert.rejects(lerFiemg(agora,responder([]).buscar),/inesperada/);await assert.rejects(lerFiemg(agora,async()=>new Response('',{status:500})),/500/);
});
test('propostas: situação e valor do resumo',()=>{
 const p=x=>({id:'1',status:'enviada',number_seq:1,data:'2026-12-01',validade:'30',servicos:[],...x}),s=(x,hoje='2026-12-31')=>situacaoProposta(p(x),hoje);
 assert.equal(s({}),'aberta','no último dia ainda vale');assert.equal(s({},'2027-01-01'),'vencida');assert.equal(s({validade:null},'2027-01-01'),'aberta');
 assert.equal(s({status:'em_revisao',number_seq:null}),'rascunho');assert.equal(s({status:'aprovada_internamente',number_seq:null},'2027-01-01'),'aberta');
 assert.equal(s({status:'aceita'},'2027-01-01'),'aceita');assert.equal(s({status:'recusada'}),'encerrada');assert.equal(s({status:'arquivada'}),'encerrada');
 const v=l=>valorPropostas(l.map(servicos=>p({servicos}))).replace(/\u00a0/g,' ');
 assert.equal(v([]),'R$ 0,00');assert.equal(v([null,[{type:'mensal',price:'100',qty:'2'}]]),'R$ 200,00 por mês');assert.equal(v([[{type:'avulso',price:50,qty:1},{type:'hora',price:9,qty:1}],[{type:'mensal',price:1,qty:1}]]),'R$ 50,00 + R$ 1,00 por mês');
});

test('retorno de proposta: 3, 7 e 15 dias depois do último envio, até haver resposta', async () => {
  const { retornos } = await import('../src/vendas/regras.ts');
  const p = (id, status = 'enviada') => ({ id, status, cliente: 'C', titulo: 'T', number_seq: 1, data: null, validade: null, servicos: null });
  const envio = (proposal_id, d) => ({ proposal_id, created_at: d + 'T15:00:00Z' });
  const r = retornos([p('a'), p('b'), p('c'), p('d', 'aceita'), p('e'), p('f')],
    [envio('a', '2026-12-24'), envio('b', '2026-12-23'), envio('c', '2026-12-01'), envio('c', '2026-12-19'), envio('d', '2026-12-01'), envio('e', '2026-12-11')], '2026-12-26');
  assert.deepEqual(r.map((x) => [x.id, x.dias, x.retorno]), [['e', 15, 3], ['c', 7, 2], ['b', 3, 1]]);
});

test('conversão por origem ignora abertos e não inventa taxa', async () => {
 const { porOrigem } = await import('../src/vendas/regras.ts');
 const n=(origem,etapa,valor=null)=>({origem,etapa,valor});
 const r=porOrigem([n('Indicação','ganho',0.1),n('Indicação','ganho',0.2),n('Indicação','perdido'),n('Indicação','novo',50),n('Site ou Google','proposta')]);
 assert.deepEqual(r[0],{origem:'Indicação',total:4,abertos:1,ganhos:2,perdidos:1,taxa:67,valorGanho:0.3});
 assert.equal(r[1].taxa,null);
});

test('perdas por motivo somam em centavos e ignoram o que não foi perdido',async()=>{
 const {porMotivo}=await import('../src/vendas/regras.ts');
 const n=(etapa,motivo_perda,valor)=>({etapa,motivo_perda,valor});
 assert.deepEqual(porMotivo([n('perdido','Preço',0.1),n('perdido','Preço',0.2),n('perdido','',null),n('ganho','Preço',99)]),
  [{motivo:'Preço',total:2,valor:0.3},{motivo:'Não informado',total:1,valor:0}]);
});
