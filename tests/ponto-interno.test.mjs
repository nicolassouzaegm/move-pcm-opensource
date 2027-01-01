import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {montarBanco} from '../scripts/banco-isolado.mjs'
import {u} from './banco-dados.mjs'
import {calcular} from '../src/ponto/motor.ts'

test('ponto interno no Move Gestão · isolamento, acesso inicial e suspensão',async()=>{
 const db=await montarBanco()
 const criar=async(id,role='technician',active=true)=>{
  await db.query('insert into auth.users(id) values($1)',[id])
  await db.query('insert into public.profiles(id,name,role,active) values($1,$2,$3,$4)',[id,'Pessoa',role,active])
 }
 const como=async(id,q,args=[])=>{
  await db.exec(`begin;select set_config('teste.uid','${id}',true);set local role authenticated`)
  try{const r=await db.query('select '+q+' x',args);await db.exec('commit');return r.rows[0].x}
  catch(e){await db.exec('rollback');throw e}
 }
 const bater=(id,key=randomUUID())=>como(id,'ponto_interno_registrar($1)',[key])
 const ler=id=>como(id,'ponto_interno_dados()')
 try{
  await db.exec('set check_function_bodies=on')
  await db.exec(readFileSync('docs/sql/080-move-ponto.sql','utf8'))
  await criar(u.gestor,'admin');await criar(u.tecnico);await criar(u.inativo,'technician',false)
  await db.exec(readFileSync('docs/sql/081-move-ponto-interno.sql','utf8'))
  await criar(u.outro)
  assert.equal(await como(u.tecnico,'ponto_dados()'),null)
  assert.equal((await ler(u.tecnico)).pessoas[0].ativo,true)
  assert.equal((await ler(u.outro)).pessoas[0].ativo,true)
  await assert.rejects(bater(u.inativo))
  await assert.rejects(bater(u.gestor))
  const chave=randomUUID(),r=await bater(u.tecnico,chave)
  assert.deepEqual(await bater(u.tecnico,chave),r)
  assert.equal(r.cpf,'')
  const dh=t=>new Date(Date.parse(t)-10800000).toISOString().slice(0,16)+':00-0300'
  assert.equal(r.hash,createHash('sha256').update('0000000017'+dh(r.instante)+u.tecnico+dh(r.gravado)+'020').digest('hex'))
  assert.equal((await ler(u.outro)).marcas.length,0)
  assert.equal((await bater(u.outro)).nsr,2)
  assert.equal((await ler(u.gestor)).marcas.length,2)
  assert.equal((await como(u.gestor,'ponto_dados()')).marcas.length,0)
  const d=await ler(u.tecnico)
  assert.equal(calcular(d,u.tecnico,'2025-01-06','2025-01-06')[0].previsto,0)
  for(const q of ['(select count(*) from ponto_rep_interno.arp)','ponto_interno_publicar(null,null,null)','ponto_interno_salvar(\'perfil\',\'{}\')'])await assert.rejects(como(u.tecnico,q))
  await como(u.gestor,"ponto_interno_salvar('perfil',$1)",[JSON.stringify({perfil:u.tecnico,ativo:false,cpf:'',pre:null})])
  assert.equal(await ler(u.tecnico),null)
  await assert.rejects(bater(u.tecnico))
  assert.equal((await ler(u.gestor)).marcas.length,2)
 }finally{await db.close()}
})

test('gestão · ficha privada, pausa, ajustes auditados e assinatura vinculada ao fechamento',async()=>{
 const db=await montarBanco()
 const criar=async(id,role='technician',active=true)=>{
  await db.query('insert into auth.users(id) values($1)',[id])
  await db.query('insert into public.profiles(id,name,role,active) values($1,$2,$3,$4)',[id,'Pessoa',role,active])
 }
 const como=async(id,q,args=[])=>{
  await db.exec(`begin;select set_config('teste.uid','${id}',true);set local role authenticated`)
  try{const r=await db.query('select '+q+' x',args);await db.exec('commit');return r.rows[0].x}
  catch(e){await db.exec('rollback');throw e}
 }
 const bater=(id,key=randomUUID())=>como(id,'ponto_interno_registrar($1)',[key])
 const ler=id=>como(id,'ponto_interno_dados()')
 try{
  await db.exec('set check_function_bodies=on')
  await db.exec(readFileSync('docs/sql/080-move-ponto.sql','utf8'))
  await criar(u.gestor,'admin');await criar(u.tecnico);await criar(u.inativo,'technician',false)
  await db.exec(readFileSync('docs/sql/081-move-ponto-interno.sql','utf8'))

  await db.exec(readFileSync('docs/sql/082-move-ponto-gestao.sql','utf8'))
  await criar(u.outro)
  const operar=(id,acao,payload)=>como(id,'ponto_gestao($1,$2)',[acao,JSON.stringify(payload)])
  const perfil=u.tecnico, ficha={nome:'Ana Alves',telefone:'123'}
  const cadastro={perfil,ativo:true,cpf:'12345678901',matricula:'ABC',pre:null,ficha}
  await assert.rejects(operar(perfil,'ficha',cadastro))
  await operar(u.gestor,'ficha',cadastro)
  assert.deepEqual((await ler(u.gestor)).fichas[perfil],ficha)
  assert.equal((await ler(u.outro)).fichas,undefined)
  await operar(perfil,'pausa',{ativo:true,perfil:u.outro})
  assert.equal((await ler(perfil)).historico[0].motivo,'Automático')
  const m=await bater(perfil)
  const data=new Date(Date.parse(m.instante)-10800000).toISOString().slice(0,10)
  const ajuste={perfil,data,hora:'08:01',acao:'substituir',motivo:'Ajuste',justificativa:'Conferido',nsr:m.nsr}
  await assert.rejects(operar(perfil,'ajustar',ajuste))
  await operar(u.gestor,'ajustar',ajuste)
  const d=await ler(perfil)
  assert.equal(d.pedidos[0].status,'aprovado')
  assert.equal(d.marcas[0].instante,m.instante)
  const id=randomUUID()
  await db.query("insert into ponto_interno.diario(id,tipo,autor,perfil,dados) values($1,'fechar',$2,$3,$4)",[id,u.gestor,perfil,JSON.stringify({inicio:data,fim:data,dias:[]})])
  await assert.rejects(operar(u.gestor,'ajustar',ajuste))
  const assinar=(p,foto)=>como(p,"ponto_interno_salvar('ciencia',$1)",[JSON.stringify({referencia:id,nome:'Falso',foto})])
  const foto=Buffer.from([255,216,255,...Array(500).fill(1),255,217]).toString('base64')
  await assert.rejects(assinar(perfil,''))
  await assert.rejects(assinar(u.outro,foto))
  await assinar(perfil,foto)
  await assert.rejects(assinar(perfil,foto))
  assert.equal(await como(u.outro,'ponto_assinatura($1)',[id]),null)
  const a=await como(u.gestor,'ponto_assinatura($1)',[id])
  assert.equal(a.nome,ficha.nome)
  assert.equal(a.cpf,cadastro.cpf)
  assert.equal(a.foto,foto)
  assert.equal((await ler(perfil)).fechamentos[0].ciencia,a.data)
 }finally{await db.close()}
})
