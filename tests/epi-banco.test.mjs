import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

const sql=n=>readFile(new URL('../docs/sql/'+n,import.meta.url),'utf8');
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC6kAAAAASUVORK5CYII=';
const hoje=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());

async function preparar(){
 const db=await montarBanco();
 await semear(db,['safety_records','epi_requests']);
 if(!(await db.query("select to_regclass('public.epi_requests') r")).rows[0].r)await db.exec(await sql('064-epi-solicitacoes.sql'));
 return db;
}
const banco=db=>{
 const como=async(uid,q,p=[],papel='authenticated')=>{
  await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
  try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
 };
 const um=(...a)=>como(...a).then(r=>Object.values(r[0]??{})[0]);
 const rpc=(uid,nome,...args)=>um(uid,`select public.${nome}(${args.map((_,i)=>'$'+(i+1)).join()})`,args);
 return {como,um,rpc};
};

let db,como,um,rpc,antigos;
before(async()=>{
 db=await preparar();({como,um,rpc}=banco(db));
 // Linhas no formato antigo (064), gravadas pelas funções antigas antes da migração.
 await rpc(u.tecnico,'pcm_epi_request',['Óculos','Luva','Bota','Capacete']);
 const id=async item=>um(u.gestor,'select id from public.epi_requests where item=$1',[item]);
 await rpc(u.gestor,'pcm_epi_stock',await id('Capacete'));
 await rpc(u.gestor,'pcm_epi_deliver',await id('Óculos'),'111');
 await rpc(u.gestor,'pcm_epi_deliver',await id('Luva'),'222');
 await rpc(u.tecnico,'pcm_epi_receive',await id('Óculos'),png);
 antigos=(await como(u.gestor,'select id,item,status,ca,requested_at,delivered_at,received_at,signature_png,safety_record_id from public.epi_requests order by id'));
 await db.exec(await sql('076-epi-gestao.sql'));
});
after(()=>db?.close());

const cat=nome=>um(u.gestor,'select id::int from public.pcm_epi_catalog where name=$1',[nome]);
const entregar=(itens,{chave=randomUUID(),pessoa=u.tecnico,quem=u.gestor,data=hoje}={})=>rpc(quem,'pcm_epi_deliver_direct',chave,pessoa,data,JSON.stringify(itens));
const linha=id=>como(u.gestor,'select * from public.epi_requests where id=$1',[id]).then(r=>r[0]);
const saldo=async(nome,estado='available')=>await um(u.gestor,'select quantity from public.pcm_epi_balances b join public.pcm_epi_catalog c on c.id=b.catalog_id where c.name=$1 and b.state=$2',[nome,estado])??0;
const unidade=codigo=>como(u.gestor,'select state,holder_id,request_id from public.pcm_epi_units where code=$1',[codigo]).then(r=>r[0]);
const devolver=(id,q=1,{quem=u.tecnico,chave=randomUUID(),cond='bom',foto=null}={})=>rpc(quem,'pcm_epi_return',chave,id,q,cond,'Troca de equipamento','',foto);
const confirmar=(id,q,cond,destino,{quem=u.gestor,chave=randomUUID(),codigo=''}={})=>rpc(quem,'pcm_epi_return_confirm',chave,id,q,cond,destino,'',codigo);
const pelaGestao=(pedido,q,cond,destino,{quem=u.gestor,chave=randomUUID(),motivo='Desligamento do colaborador',codigo=''}={})=>rpc(quem,'pcm_epi_return_by_manager',chave,pedido,q,cond,destino,motivo,codigo);
const pendente=async pedido=>um(u.gestor,"select id::int from public.pcm_epi_returns where request_id=$1 and status='pending'",[pedido]);

test('a migração preserva pedidos abertos, entregas por assinar e recibos; nada é inventado',async()=>{
 const depois=await como(u.gestor,'select id,item,status,ca,requested_at,delivered_at,received_at,signature_png,safety_record_id from public.epi_requests order by id');
 assert.deepEqual(depois,antigos);
 assert.equal(await um(u.gestor,'select count(*)::int from public.epi_requests where catalog_id is null or receipt_hash is not null or delivery_date is not null or stock_tracked'),0);
 assert.equal(await um(u.gestor,'select count(*)::int from public.pcm_epi_movements'),0,'sem movimentação retroativa');
 assert.equal(await um(u.gestor,'select count(*)::int from public.pcm_epi_catalog'),40);
 for(const n of ['Óculos','Capacete','Luva','Protetor auricular','Bota','Cinto paraquedista','Trava-quedas deslizante','Mangote de raspa'])assert.ok(await cat(n),n);
 // O que estava por assinar continua assinável; o que estava na fila continua sendo atendido do jeito antigo.
 const luva=antigos.find(r=>r.item==='Luva').id;
 await rpc(u.tecnico,'pcm_epi_receive',luva,png);
 assert.equal((await linha(luva)).status,'received');
 assert.equal(await rpc(u.tecnico,'pcm_epi_verify',luva),true);
 assert.equal(await rpc(u.gestor,'pcm_epi_verify',antigos.find(r=>r.item==='Óculos').id),null,'recibo antigo não ganha selo retroativo');
});

test('pedido do colaborador usa o catálogo ativo e continua sem repetição',async()=>{
 await assert.rejects(rpc(u.tecnico,'pcm_epi_request',['Óculos','Item inválido']),/lista/);
 await assert.rejects(rpc(u.tecnico,'pcm_epi_request',['Bota']),/andamento/);
 assert.equal(await rpc(u.tecnico,'pcm_epi_request',['Óculos','Perneira']),2);
 await rpc(u.gestor,'pcm_epi_catalog_save',await cat('Perneira'),'Perneira','Membros inferiores',false,true,false,false,true,false);
 await assert.rejects(rpc(u.outro,'pcm_epi_request',['Perneira']),/lista/);
 assert.equal(await um(u.gestor,"select count(*)::int from public.epi_requests where item='Perneira'"),1,'inativar não apaga');
 await assert.rejects(entregar([{catalog_id:await cat('Perneira'),ca:'1',reason:'Perda'}],{pessoa:u.outro}),/inativo/);
 await assert.rejects(rpc(u.tecnico,'pcm_epi_catalog_save',null,'X','Y',false,true,false,false,true,true),/gestão/);
 await assert.rejects(rpc(u.gestor,'pcm_epi_catalog_save',null,'capacete','Cabeça',false,true,false,false,true,true),/Já existe/);
 assert.ok(await rpc(u.gestor,'pcm_epi_catalog_save',null,'Creme de proteção','Outros',true,false,false,false,true,true));
});

test('entrega sem solicitação: vários itens, atômica, idempotente e assinada um a um',async()=>{
 const itens=[{catalog_id:await cat('Capacete de segurança'),ca:'31469',reason:'Admissão',manufacturer:'Fábrica fictícia',model:'M1'},
  {catalog_id:await cat('Respirador PFF2'),ca:'555',quantity:10,reason:'Admissão'},
  {catalog_id:await cat('Balaclava'),reason:'Primeira entrega',size:'U'}];
 await assert.rejects(entregar(itens,{quem:u.tecnico}),/gestão/);
 await assert.rejects(entregar([itens[0],{...itens[1],ca:''}]),/CA/);
 assert.equal(await um(u.gestor,"select count(*)::int from public.epi_requests where origin='direct'"),0,'um item inválido desfaz a operação inteira');
 await assert.rejects(entregar([{...itens[0],reason:''}]),/motivo/);
 await assert.rejects(entregar(itens,{data:'2999-01-01'}),/data/);
 await assert.rejects(entregar(itens,{pessoa:u.inativo}),/indisponível/);
 const chave=randomUUID(),a=await entregar(itens,{chave}),b=await entregar(itens,{chave});
 assert.deepEqual(a,b);assert.equal(a.ids.length,3);
 assert.equal(await um(u.gestor,"select count(*)::int from public.epi_requests where origin='direct'"),3);
 const [capacete,pff,balaclava]=a.ids;
 assert.equal((await linha(capacete)).status,'delivered');assert.equal((await linha(balaclava)).ca,null);
 // Assinatura individual, parcial: um recebido, os outros seguem pendentes.
 await assert.rejects(rpc(u.gestor,'pcm_epi_receive',capacete,png),/Nenhuma entrega/,'gestor não assina pelo colaborador');
 await assert.rejects(rpc(u.outro,'pcm_epi_receive',capacete,png),/Nenhuma entrega/);
 const rec=await rpc(u.tecnico,'pcm_epi_receive',capacete,png);
 await assert.rejects(rpc(u.tecnico,'pcm_epi_receive',capacete,png),/Nenhuma entrega/);
 assert.equal((await linha(pff)).status,'delivered');assert.equal((await linha(balaclava)).status,'delivered');
 const r=await linha(capacete);
 assert.equal(r.received_by,u.tecnico);assert.match(r.receipt_hash,/^[0-9a-f]{64}$/);
 assert.equal(await um(u.gestor,'select created_by from public.safety_records where id=$1',[rec]),u.gestor);
 assert.equal(await um(u.gestor,'select reference from public.safety_records where id=$1',[rec]),'31469');
 // Descartável não fica "com o colaborador" para devolver.
 await rpc(u.tecnico,'pcm_epi_receive',pff,png);
 await assert.rejects(devolver(pff),/não é retornável/);
});

test('recibo assinado é íntegro: não se altera nem se apaga',async()=>{
 const id=await um(u.gestor,"select id from public.epi_requests where item='Capacete de segurança' and status='received'");
 assert.equal(await rpc(u.tecnico,'pcm_epi_verify',id),true);
 await assert.rejects(db.query("update public.epi_requests set signature_png='x' where id=$1",[id]),/não pode ser alterado/);
 await assert.rejects(db.query("update public.epi_requests set ca='9' where id=$1",[id]),/não pode ser alterado/);
 await assert.rejects(db.query('delete from public.epi_requests where id=$1',[id]),/não pode ser apagada/);
 await assert.rejects(db.query('delete from public.pcm_epi_movements'),/histórico/);
 await assert.rejects(rpc(u.outro,'pcm_epi_verify',id),/indisponível/);
});

test('entrega atende a solicitação aberta do mesmo item, sem duplicar',async()=>{
 const pedido=await um(u.gestor,"select id from public.epi_requests where item='Bota' and status='requested'");
 const antes=await um(u.gestor,'select count(*)::int from public.epi_requests');
 const r=await entregar([{catalog_id:await cat('Bota'),ca:'777',reason:'Substituição por desgaste',size:'42'}]);
 assert.deepEqual(r.ids,[Number(pedido)]);
 assert.equal(await um(u.gestor,'select count(*)::int from public.epi_requests'),antes);
 const l=await linha(pedido);assert.equal(l.origin,'request');assert.equal(l.status,'delivered');
});

test('não recebi: justificativa volta ao gestor, que reenvia ou cancela',async()=>{
 const luva=await cat('Luva anticorte');
 await rpc(u.gestor,'pcm_epi_entry',randomUUID(),luva,3,null);
 const [id]=(await entregar([{catalog_id:luva,ca:'88',quantity:2,reason:'Necessidade operacional'}])).ids;
 assert.equal(await saldo('Luva anticorte'),1);
 await assert.rejects(rpc(u.tecnico,'pcm_epi_dispute',id,''),/Explique/);
 await assert.rejects(rpc(u.outro,'pcm_epi_dispute',id,'não é minha'),/Nenhuma entrega/);
 await rpc(u.tecnico,'pcm_epi_dispute',id,'Veio só um par');
 await assert.rejects(rpc(u.tecnico,'pcm_epi_receive',id,png),/Nenhuma entrega/);
 await assert.rejects(rpc(u.tecnico,'pcm_epi_resend',id,''),/gestão/);
 await rpc(u.gestor,'pcm_epi_resend',id,'Conferido');
 assert.equal((await linha(id)).status,'delivered');
 await rpc(u.tecnico,'pcm_epi_dispute',id,'Continua faltando');
 await assert.rejects(rpc(u.gestor,'pcm_epi_cancel',id,''),/motivo/);
 await rpc(u.gestor,'pcm_epi_cancel',id,'Entrega lançada errada');
 assert.equal((await linha(id)).status,'cancelled');assert.equal(await saldo('Luva anticorte'),3);
 await assert.rejects(rpc(u.gestor,'pcm_epi_cancel',id,'de novo'),/não assinada/);
});

test('estoque nunca fica negativo e operação repetida não duplica movimento',async()=>{
 const m=await cat('Manguito');
 const chave=randomUUID();
 await rpc(u.gestor,'pcm_epi_entry',chave,m,5,null);await rpc(u.gestor,'pcm_epi_entry',chave,m,5,null);
 assert.equal(await saldo('Manguito'),5);
 await assert.rejects(entregar([{catalog_id:m,ca:'1',quantity:6,reason:'Outros'}]),/Sem saldo/);
 await assert.rejects(rpc(u.gestor,'pcm_epi_adjust',randomUUID(),m,-6,'contagem'),/Saldo insuficiente/);
 await assert.rejects(rpc(u.gestor,'pcm_epi_adjust',randomUUID(),m,-1,''),/Justifique/);
 await rpc(u.gestor,'pcm_epi_adjust',randomUUID(),m,-1,'Contagem física');
 assert.equal(await saldo('Manguito'),4);
 await assert.rejects(rpc(u.gestor,'pcm_epi_move',randomUUID(),m,null,'available','discarded',9,'descarte'),/Saldo insuficiente/);
 await assert.rejects(rpc(u.gestor,'pcm_epi_move',randomUUID(),m,null,'discarded','available',1,'voltar'),/não permitida/);
 await rpc(u.gestor,'pcm_epi_move',randomUUID(),m,null,'available','discarded',1,'Rasgado');
 assert.equal(await saldo('Manguito'),3);assert.equal(await saldo('Manguito','discarded'),1);
 await assert.rejects(rpc(u.tecnico,'pcm_epi_entry',randomUUID(),m,1,null),/gestão/);
});

test('unidade individual: uma pessoa por vez, devolução, bloqueio até a inspeção e rastreabilidade',async()=>{
 const cinto=await cat('Cinto paraquedista');
 await assert.rejects(entregar([{catalog_id:cinto,ca:'99',reason:'Admissão'}]),/identificação/);
 await rpc(u.gestor,'pcm_epi_entry',randomUUID(),cinto,null,'{cin-001}');
 await assert.rejects(rpc(u.gestor,'pcm_epi_entry',randomUUID(),cinto,null,'{CIN-001}'),/já está cadastrada/);
 await assert.rejects(entregar([{catalog_id:cinto,ca:'99',reason:'Admissão',unit_code:'CIN-002'}]),/não está cadastrada/);
 const [id]=(await entregar([{catalog_id:cinto,ca:'99',reason:'Admissão',unit_code:'cin-001'}])).ids;
 await assert.rejects(entregar([{catalog_id:cinto,ca:'99',reason:'Admissão',unit_code:'CIN-001'}],{pessoa:u.outro}),/não está disponível/);
 assert.deepEqual(await unidade('CIN-001'),{state:'reserved',holder_id:u.tecnico,request_id:id});
 await rpc(u.tecnico,'pcm_epi_receive',id,png);
 assert.equal((await unidade('CIN-001')).state,'with_employee');
 assert.equal(await um(u.tecnico,'select count(*)::int from public.pcm_epi_units'),1);
 assert.equal(await um(u.outro,'select count(*)::int from public.pcm_epi_units'),0);
 await assert.rejects(devolver(id,1,{quem:u.outro}),/não encontrado/);
 const chave=randomUUID(),x=await devolver(id,1,{chave}),y=await devolver(id,1,{chave});assert.deepEqual(x,y);
 await assert.rejects(devolver(id),/aguardando confirmação/);
 assert.equal((await unidade('CIN-001')).state,'return_pending');
 assert.equal((await linha(id)).returned_qty,0,'continua vinculado até a confirmação');
 const d=await pendente(id);
 await assert.rejects(confirmar(d,1,'bom','available',{quem:u.tecnico}),/gestão/);
 await assert.rejects(confirmar(d,1,'bom','available'),/inspeção/);
 await confirmar(d,1,'bom','inspection');
 await assert.rejects(confirmar(d,1,'bom','inspection'),/não está mais pendente/);
 assert.deepEqual(await unidade('CIN-001'),{state:'inspection',holder_id:null,request_id:null});
 await assert.rejects(entregar([{catalog_id:cinto,ca:'99',reason:'Outros',unit_code:'CIN-001'}],{pessoa:u.outro}),/não está disponível/);
 const unit=await um(u.gestor,"select id::int from public.pcm_epi_units where code='CIN-001'");
 await assert.rejects(rpc(u.gestor,'pcm_epi_move',randomUUID(),cinto,unit,'inspection','available',1,''),/justificativa/);
 await rpc(u.gestor,'pcm_epi_move',randomUUID(),cinto,unit,'inspection','available',1,'Inspecionado e liberado');
 const [outra]=(await entregar([{catalog_id:cinto,ca:'99',reason:'Uso temporário',unit_code:'CIN-001'}],{pessoa:u.outro})).ids;
 assert.equal((await unidade('CIN-001')).holder_id,u.outro);
 const historico=(await como(u.gestor,'select kind from public.pcm_epi_movements where unit_id=$1 order by id',[unit])).map(r=>r.kind);
 assert.deepEqual(historico,['entrada','entrega','recebimento','devolucao_solicitada','devolucao_confirmada','liberacao','entrega']);
 assert.ok(outra);
});

test('devolução parcial, recusa e divergência; foto privada; devolvido não volta sozinho ao estoque',async()=>{
 const luva=await cat('Luva de raspa');
 const [id]=(await entregar([{catalog_id:luva,ca:'12',quantity:5,reason:'Admissão'}])).ids;
 await assert.rejects(devolver(id),/não encontrado/,'sem assinatura não há o que devolver');
 await rpc(u.tecnico,'pcm_epi_receive',id,png);
 await assert.rejects(devolver(id,6),/Quantidade maior/);
 const foto=u.tecnico+'/'+randomUUID()+'.jpg';
 await assert.rejects(devolver(id,2,{foto}),/foto não foi recebida/);
 await assert.rejects(como(u.outro,"insert into storage.objects(bucket_id,name) values('pcm-epi',$1)",[foto]),/row-level security/);
 await como(u.tecnico,"insert into storage.objects(bucket_id,name) values('pcm-epi',$1)",[foto]);
 assert.equal(await um(u.outro,"select count(*)::int from storage.objects where bucket_id='pcm-epi'"),0);
 assert.equal(await um(u.gestor,"select count(*)::int from storage.objects where bucket_id='pcm-epi'"),1);
 await devolver(id,2,{foto});
 let d=await pendente(id);
 await assert.rejects(rpc(u.gestor,'pcm_epi_return_reject',d,'refused',''),/justificativa/);
 await rpc(u.gestor,'pcm_epi_return_reject',d,'refused','Não foi entregue no almoxarifado');
 assert.equal((await linha(id)).returned_qty,0);
 assert.equal(await um(u.tecnico,'select justification from public.pcm_epi_returns where id=$1',[d]),'Não foi entregue no almoxarifado');
 assert.equal(await um(u.outro,'select count(*)::int from public.pcm_epi_returns'),0);
 await rpc(u.tecnico,'pcm_epi_return_ack',d);
 await devolver(id,3);d=await pendente(id);
 await rpc(u.gestor,'pcm_epi_return_reject',d,'disputed','Chegaram só dois pares');
 await devolver(id,3);d=await pendente(id);
 await assert.rejects(confirmar(d,4,'bom','available'),/inválida/);
 await assert.rejects(confirmar(d,2,'danificado','available'),/inspeção/);
 const antes=await saldo('Luva de raspa');
 await confirmar(d,2,'bom','available');
 assert.equal((await linha(id)).returned_qty,2,'responsabilidade encerra só pelo que foi confirmado');
 assert.equal(await saldo('Luva de raspa'),antes+2);
 await devolver(id,3,{cond:'higienizacao'});await confirmar(await pendente(id),3,'higienizacao','cleaning');
 assert.equal(await saldo('Luva de raspa','cleaning'),3);
 assert.equal((await linha(id)).returned_qty,5);
 await assert.rejects(devolver(id),/Quantidade maior/);
});

test('item legado pode ser devolvido sem movimentação inventada',async()=>{
 const id=antigos.find(r=>r.item==='Óculos').id;
 await devolver(id);await confirmar(await pendente(id),1,'desgaste','segregated');
 assert.equal(await saldo('Óculos','segregated'),1);
 assert.equal((await linha(id)).returned_qty,1);
});

test('devolução registrada pela gestão: desligado, em mãos ou perda, identificada e sem pedido em nome de ninguém',async()=>{
 const luva=await cat('Luva de vaqueta');
 const [id]=(await entregar([{catalog_id:luva,ca:'21',quantity:3,reason:'Admissão'}],{pessoa:u.outro})).ids;
 await assert.rejects(pelaGestao(id,1,'bom','available'),/não está sob responsabilidade/,'sem assinatura não há responsabilidade');
 await rpc(u.outro,'pcm_epi_receive',id,png);
 await db.query('update public.profiles set active=false where id=$1',[u.outro]);
 try{
  await assert.rejects(devolver(id,1,{quem:u.outro}),/equipe ativa/);
  await assert.rejects(pelaGestao(id,1,'bom','available',{quem:u.tecnico}),/gestão/);
  await assert.rejects(pelaGestao(id,1,'bom','available',{motivo:' '}),/justificativa/);
  await assert.rejects(pelaGestao(id,4,'bom','available'),/Quantidade maior/);
  await assert.rejects(pelaGestao(id,1,'danificado','available'),/inspeção/);
  await assert.rejects(pelaGestao(id,1,'perda','available'),/descarte/);
  const antes=await saldo('Luva de vaqueta'),chave=randomUUID();
  const a=await pelaGestao(id,2,'bom','available',{chave}),b=await pelaGestao(id,2,'bom','available',{chave});
  assert.deepEqual(a,b);assert.equal(await saldo('Luva de vaqueta'),antes+2);assert.equal((await linha(id)).returned_qty,2);
  await pelaGestao(id,1,'perda','discarded',{motivo:'Extraviada na obra'});
  assert.equal(await saldo('Luva de vaqueta','discarded'),1);assert.equal((await linha(id)).returned_qty,3);
  const d=await como(u.gestor,'select by_manager,status,condition,profile_id,resolved_by from public.pcm_epi_returns where request_id=$1 order by id',[id]);
  assert.deepEqual(d.map(x=>[x.by_manager,x.status,x.condition,x.profile_id,x.resolved_by]),[[true,'confirmed','bom',u.outro,u.gestor],[true,'confirmed','perda',u.outro,u.gestor]]);
  assert.deepEqual((await como(u.gestor,"select kind,actor from public.pcm_epi_movements where request_id=$1 and kind in ('devolucao_pela_gestao','perda','devolucao_solicitada') order by id",[id])).map(x=>[x.kind,x.actor]),[['devolucao_pela_gestao',u.gestor],['perda',u.gestor]]);
 }finally{await db.query('update public.profiles set active=true where id=$1',[u.outro])}
});

test('recibo antigo de item com controle individual ganha identificação na devolução, sem saldo em dobro',async()=>{
 const limpo=await preparar(),b=banco(limpo);
 try{
  await b.rpc(u.tecnico,'pcm_epi_request',['Cinto paraquedista']);
  await b.rpc(u.outro,'pcm_epi_request',['Cinto paraquedista']);
  const de=quem=>b.um(u.gestor,'select id::int from public.epi_requests where profile_id=$1',[quem]);
  const primeiro=await de(u.tecnico),segundo=await de(u.outro);
  for(const [quem,id] of [[u.tecnico,primeiro],[u.outro,segundo]]){await b.rpc(u.gestor,'pcm_epi_deliver',id,'99');await b.rpc(quem,'pcm_epi_receive',id,png)}
  await limpo.exec(await sql('076-epi-gestao.sql'));
  await b.rpc(u.tecnico,'pcm_epi_return',randomUUID(),primeiro,1,'bom','Fim da obra','',null);
  const d=await b.um(u.gestor,'select id::int from public.pcm_epi_returns');
  const conf=codigo=>b.rpc(u.gestor,'pcm_epi_return_confirm',randomUUID(),d,1,'bom','inspection','',codigo);
  await assert.rejects(conf(''),/identificação/);
  await conf('cin-010');
  const gestao=codigo=>b.rpc(u.gestor,'pcm_epi_return_by_manager',randomUUID(),segundo,1,'desgaste','inspection','Entregue em mãos',codigo);
  await assert.rejects(gestao(''),/identificação/);
  await assert.rejects(gestao('CIN-010'),/já está cadastrada/);
  await gestao('CIN-011');
  assert.equal(await b.um(u.gestor,'select count(*)::int from public.pcm_epi_balances'),0,'nada vira saldo por quantidade');
  assert.deepEqual((await b.como(u.gestor,'select code,state,holder_id,ca from public.pcm_epi_units order by code')),[{code:'CIN-010',state:'inspection',holder_id:null,ca:'99'},{code:'CIN-011',state:'inspection',holder_id:null,ca:'99'}]);
 }finally{await limpo.close()}
});

test('permissões: nada de gravação direta, anônimo ou inativo; colaborador vê só o seu',async()=>{
 await assert.rejects(rpc(u.inativo,'pcm_epi_request',['Capacete']),/equipe ativa/);
 await assert.rejects(como('','select * from public.epi_requests',[],'anon'),/permission denied/);
 await assert.rejects(como('',"select public.pcm_epi_request(array['Bota'])",[],'anon'),/permission denied/);
 await assert.rejects(como('','select public.pcm_epi_return_ack(1)',[],'anon'),/permission denied/);
 for(const t of ['epi_requests','pcm_epi_catalog','pcm_epi_units','pcm_epi_balances','pcm_epi_returns','pcm_epi_movements'])
  await assert.rejects(como(u.gestor,'delete from public.'+t),/permission denied/,t);
 await assert.rejects(como(u.tecnico,"update public.epi_requests set status='received'"),/permission denied/);
 await assert.rejects(como(u.tecnico,'select * from public.pcm_epi_operations'),/permission denied/);
 await assert.rejects(como(u.tecnico,'select pcm_private.epi_hand_over(null,$1,current_date,\'{}\',null)',[u.tecnico]),/permission denied/);
 assert.equal(await um(u.tecnico,'select count(*)::int from public.pcm_epi_balances'),0);
 assert.equal(await um(u.outro,'select count(*)::int from public.epi_requests where profile_id<>$1',[u.outro]),0);
 assert.equal(await um(u.outro,'select count(*)::int from public.pcm_epi_movements where employee_id is distinct from $1',[u.outro]),0);
});

test('078: a gestão anula solicitação em aberto sem mexer no estoque',async()=>{
 await db.exec(await sql('078-epi-anular-solicitacao.sql'));
 await rpc(u.tecnico,'pcm_epi_request',['Manguito']);
 const id=await um(u.gestor,"select id from public.epi_requests where item='Manguito' and status='requested'");
 const saldos=()=>um(u.gestor,'select coalesce(sum(quantity),0)::int from public.pcm_epi_balances');
 const antes=await saldos();
 await assert.rejects(rpc(u.tecnico,'pcm_epi_cancel',id,'não quero'),/gestão/);
 await rpc(u.gestor,'pcm_epi_cancel',id,'Pedido em duplicidade');
 assert.equal(await um(u.gestor,'select status from public.epi_requests where id=$1',[id]),'cancelled');
 assert.equal(await saldos(),antes);
});
test('retorno da 076: recusa com dado novo e volta ao formato antigo sem dado novo',async()=>{
 await assert.rejects(db.exec(await sql('076-epi-gestao-retorno.sql')),/recusado/);
 await db.exec('rollback');
 const limpo=await preparar(),b=banco(limpo);
 try{
  await b.rpc(u.tecnico,'pcm_epi_request',['Luva']);
  await limpo.exec(await sql('076-epi-gestao.sql'));
  await limpo.exec(await sql('076-epi-gestao-retorno.sql'));
  assert.equal(await b.um(u.gestor,'select count(*)::int from public.epi_requests'),1);
  await assert.rejects(b.rpc(u.tecnico,'pcm_epi_request',['Perneira']),/lista/);
  await b.rpc(u.gestor,'pcm_epi_deliver',await b.um(u.gestor,'select id from public.epi_requests'),'1');
  // Um pedido comum, sem estoque nem recibo, mas de item fora dos seis antigos, também impede o retorno.
  await limpo.exec(await sql('076-epi-gestao.sql'));
  await b.rpc(u.tecnico,'pcm_epi_request',['Perneira']);
  await assert.rejects(limpo.exec(await sql('076-epi-gestao-retorno.sql')),/recusado/);
  await limpo.exec('rollback');
  assert.equal(await b.um(u.gestor,"select count(*)::int from public.epi_requests where item='Perneira'"),1);
 }finally{await limpo.close()}
});
