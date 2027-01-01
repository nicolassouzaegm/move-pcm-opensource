import test,{before,after} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {montarBanco} from '../scripts/banco-isolado.mjs'
import {u} from './banco-dados.mjs'
import {modeloMove} from '../src/ponto/motor.ts'
let db
const sql=(s,p=[])=>db.query(s,p).then(r=>r.rows[0]?.x)
async function como(uid,fn,role='authenticated'){
 await db.exec(`begin; select set_config('teste.uid','${uid}',true);set local role ${role}`)
 try{const r=await fn();await db.exec('commit');return r}catch(e){await db.exec('rollback');throw e}
}
const salvar=(a,p,id=u.gestor)=>como(id,()=>sql('select public.ponto_salvar($1,$2::jsonb) x',[a,JSON.stringify(p)]))
const ler=(id=u.gestor)=>como(id,()=>sql('select public.ponto_dados() x'))
const registrar=(id,k=randomUUID())=>como(id,()=>sql('select public.ponto_registrar($1) x',[k]))
before(async()=>{
 db=await montarBanco()
 await db.exec('set check_function_bodies=on')
 await db.exec(readFileSync('docs/sql/080-move-ponto.sql','utf8'))
 for(const [nome,id] of Object.entries(u)){
  await db.query('insert into auth.users(id) values($1)',[id])
  await db.query('insert into public.profiles(id,name,role,active) values($1,$2,$3,$4)',[id,nome,nome==='gestor'?'admin':'technician',nome!=='inativo'])
 }
})
after(()=>db.close())
test('acesso negado por padrão, inclusive funções internas e ambiente oficial',async()=>{
 assert.equal(await ler(u.tecnico),null)
 await assert.rejects(registrar(u.tecnico))
 await assert.rejects(como(u.gestor,()=>sql('select public.ponto_dados()'),'anon'))
 for(const op of ['select * from ponto_rep_teste.arp','select * from ponto_teste.diario','select ponto_teste.config()','create table ponto_oficial.t(i int)'])await assert.rejects(como(u.gestor,()=>sql(op)))
 assert.equal((await ler()).gestor,true)
 await salvar('config',{cnpj:'',empresa:'Move Teste',endereco:'Teste',inpi:''})
 for(const perfil of [u.gestor,u.tecnico,u.outro])await salvar('perfil',{perfil,ativo:true,cpf:perfil.slice(-11),admissao:'2026-12-01',matricula:'',pre:null,custo:2000})
 assert.equal((await ler(u.tecnico)).pessoas.length,1)
 assert.equal((await ler(u.tecnico)).pessoas[0].custo,null)
})
test('ARP sequencial, repetição, SHA-256, isolamento e originais imutáveis',async()=>{
 const k=randomUUID(),a=await registrar(u.tecnico,k),b=await registrar(u.tecnico,k),c=await registrar(u.outro)
 assert.deepEqual(a,b); assert.equal(a.nsr,5);assert.equal(c.nsr,6)
 const dh=t=>new Date(Date.parse(t)-10800000).toISOString().slice(0,16)+':00-0300'
 for(const [m,h] of [[a,''],[c,a.hash]])assert.equal(m.hash,createHash('sha256').update(String(m.nsr).padStart(9,'0')+'7'+dh(m.instante)+'0'+m.cpf+dh(m.gravado)+'020'+h).digest('hex'))
 assert.equal((await ler(u.tecnico)).marcas.length,1)
 assert.equal((await ler(u.tecnico)).eventos.length,0)
 assert.equal((await ler()).eventos.length,6)
 for(const op of ['update ponto_rep_teste.arp set nsr=88','delete from ponto_rep_teste.arp','truncate ponto_rep_teste.arp','delete from ponto_teste.diario'])await assert.rejects(sql(op),/protegido/)
 await assert.rejects(salvar('perfil',{perfil:u.tecnico},u.tecnico))
 await assert.rejects(registrar(u.inativo))
})
test('valida jornada, limites, vigência e acordos',async()=>{
 const j=modeloMove()
 await salvar('jornada',j)
 for(const props of [{limite:11},{tolerancia:6},{extra:49},{banco:true},{horas:43},{fim:'2026-01-01'}]) await assert.rejects(salvar('jornada',{...j,...props}))
 assert.equal((await ler()).jornadas.length,1)
})
test('tratamento auditável, fechamento, ciência e reabertura',async()=>{
 const data='2026-12-01',pedido={perfil:u.tecnico,acao:'incluir',motivo:'Esqueci',justificativa:'Chegada',data,hora:'08:00'}
 await assert.rejects(salvar('pedido',pedido,u.outro))
 const referencia=await salvar('pedido',pedido,u.tecnico)
 const f={perfil:u.tecnico,inicio:data,fim:data,dias:[{data}]}
 const publicar=async()=>como(u.gestor,()=>sql('select public.ponto_publicar_teste($1,$2,$3::jsonb) x',[u.gestor,rev,JSON.stringify([f])]),'service_role')
 let rev=(await ler()).revisao
 await assert.rejects(salvar('fechar',f))
 await assert.rejects(como(u.gestor,()=>sql("select public.ponto_publicar_teste(null,null,null)")))
 await assert.rejects(publicar(),/pendentes/)
 const parecer={referencia,status:'aprovado',parecer:'Conferido'}
 await salvar('decisao',parecer)
 await assert.rejects(salvar('decisao',parecer))
 assert.equal((await ler(u.tecnico)).pedidos[0].status,'aprovado')
 await assert.rejects(publicar(),/alterados/)
 rev=(await ler()).revisao
 assert.equal(await publicar(),1)
 const id=(await ler()).fechamentos[0].id
 await assert.rejects(salvar('ciencia',{referencia:id},u.outro))
 await salvar('ciencia',{referencia:id},u.tecnico)
 await assert.rejects(salvar('feriado',{data,nome:'Local'}))
 await salvar('reabrir',{referencia:id,motivo:'Revisar'})
 assert.ok((await ler(u.tecnico)).fechamentos[0].reaberto)
 assert.equal((await ler()).marcas.length,2)
})
test('anexo de saúde privado, acesso auditado e restrição médica adicional',async()=>{
 const arquivo=u.tecnico+'/'+randomUUID()+'.pdf'
 await como(u.tecnico,()=>sql("insert into storage.objects(bucket_id,name) values('ponto-teste',$1)",[arquivo]))
 const referencia=await salvar('pedido',{perfil:u.tecnico,acao:'atestado',motivo:'Restrito teste',justificativa:'Privado',data:'2026-12-02',hora:'08:00',arquivo},u.tecnico)
 assert.equal((await ler()).pedidos[0].arquivo,undefined)
 const decidir=()=>salvar('decisao',{referencia,parecer:'ok',status:'aprovado'})
 await assert.rejects(decidir())
 await assert.rejects(salvar('leitura',{arquivo}))
 await db.query('insert into ponto_teste.saude values($1)',[u.gestor])
 await salvar('leitura',{arquivo})
 assert.equal(await como(u.gestor,()=>sql('select name x from storage.objects')),arquivo)
 assert.equal(await como(u.outro,()=>sql('select name x from storage.objects')),undefined)
 await decidir()
 assert.equal((await ler(u.tecnico)).ausencias[0].abonar,true)
})
