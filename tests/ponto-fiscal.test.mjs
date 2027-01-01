import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {unzipSync,strFromU8} from 'fflate'
import {PDFDocument} from 'pdf-lib'
import {extractSignature} from '@signpdf/utils'
import {ContentInfo,SignedData} from 'pkijs'
import {modeloMove,calcular} from '../src/ponto/motor.ts'
import {afd,validarAfd,crc16,dadosMarca} from '../registrador/afd.ts'
import {assinatura,instante,ler,linhas,versao} from '../registrador/leiaute.ts'
import {verificarTeste} from '../registrador/assinatura.ts'
import {aej,validarAej,contrato} from '../supabase/functions/ponto-assinar/aej.ts'
import {emitir,pedido} from '../supabase/functions/ponto-assinar/emitir.ts'
const dia='2026-12-01',segundo='2026-12-02',perfil='pessoa-teste'
const logo=readFileSync(new URL('../public/logo-move.svg',import.meta.url),'utf8')
const cfg={empresa:'Empresa de ensaio Açúcar',cnpj:'00000000000000',endereco:'Local de teste',desenvolvedor:'Laboratório',documento:'00000000000000',email:'test@example.invalid',inpi:'',registro:''}
const pessoa={id:perfil,nome:'Funcionário de teste',ativo:true,cpf:'00000000001',cargo:'Técnico',pre:true,admissao:dia,matricula:'TESTE'}
const req=(tipo,extras={})=>({tipo,perfil,inicio:dia,fim:dia,...extras})
function amostra(){
  const eventos=[],marcas=[]
  let anterior=''
  function evento(tipo,dados,instante=dia+'T10:00:00.345+00:00') {
    eventos.push({tipo,instante,autorCpf:'00000000002',nsr:eventos.length+1,dados})
  }
  function marcar(data,hora){
    const nsr=eventos.length+1,instante=data+'T'+hora+':07.789-03:00'
    // Vetor de referência independente da implementação do registrador.
    const dh=data+'T'+hora+':00-0300'
    const campos=String(nsr).padStart(9,'0')+'7'+dh+'0'+pessoa.cpf+dh+'020'
    const hash=createHash('sha256').update(campos+anterior).digest('hex')
    const m={perfil,nsr,instante,gravado:instante,hash,nome:pessoa.nome,cpf:pessoa.cpf,empresa:cfg}
    anterior=hash
    evento(7,m,instante)
    marcas.push(m)
  }
  evento(2,cfg)
  evento(4,{antes:dia+'T09:59:59Z',depois:dia+'T10:00:00Z'})
  evento(5,{...pessoa,operacao:'I'})
  evento(6,{codigo:'07'})
  marcar(dia,'08:00')
  evento(6,{codigo:'08'},dia+'T12:00:05Z')
  marcar(dia,'18:00')
  marcar(segundo,'08:00')
  return {eu:perfil,gestor:true,config:cfg,agora:'2027-01-01T12:00:00Z',pessoas:[pessoa],eventos,marcas,jornadas:[modeloMove()],fechamentos:[],pedidos:[],ausencias:[],feriados:[]}
}
test('REP-P 004 · tipos 1, 2, 4, 5, 6, 7, 9, CRC/KERMIT, ISO-8859-1, NSR e SHA-256',async()=>{
  const d=amostra(),r=await afd(d,dia,segundo)
  assert.equal(crc16('123456789'),'2189')
  const registros=ler(r.bytes)
  assert.deepEqual(registros.map(x=>x.length),[302,331,73,118,36,137,36,137,137,64])
  assert.equal(registros[0].slice(250,253),'004')
  assert.equal(registros[0].slice(189,206),' '.repeat(17))
  assert.ok(r.pendencias.some(s=>s.includes('INPI')))
  assert.equal(registros[5],dadosMarca(d.marcas[0])+d.marcas[0].hash)
  assert.equal(registros.at(-1),'9999999990000000010000000000000000010000000010000000020000000039')
  assert.ok(Buffer.from(r.bytes).includes(Buffer.from('Açúcar','latin1')))
  assert.equal(Buffer.from(r.bytes).toString('latin1').split('\r\n').at(-2),assinatura)
  await validarAfd(r.bytes)
  assert.equal(instante('2026-12-02T00:09:44Z').dh,'2026-12-01T21:09:00-0300')
  const parcial=await afd(d,segundo,segundo)
  await validarAfd(parcial.bytes,d.marcas[1].hash)
  await assert.rejects(validarAfd(parcial.bytes),/Hash/)
  assert.equal(ler(parcial.bytes)[1],registros[8])
})
test('AFD rejeita adulteração, quebra da cadeia, NSR repetido e caracteres de fim de linha inválidos',async()=>{
  const d=amostra(),itens=ler((await afd(d,dia,segundo)).bytes)
  const mudar=(n,fn)=>linhas(itens.map((s,i)=>i===n?fn(s):s))
  await assert.rejects(validarAfd(mudar(0,s=>s.replace('Açúcar','Abcdef'))),/CRC/)
  await assert.rejects(validarAfd(mudar(5,s=>s.replace('08:00','08:01'))),/Hash/)
  await assert.rejects(validarAfd(mudar(6,s=>s.replace('000000006','000000005'))),/NSR/)
  await assert.rejects(validarAfd(mudar(9,s=>s.replace('0039','0049'))),/Totais/)
  await assert.rejects(validarAfd(linhas(itens).slice(0,-1)),/linha/)
  d.eventos.splice(0,1)
  await assert.rejects(afd(d,dia,segundo),/sequência/)
})
test('PTRP · pré-assinalação no AEJ 002, sem originais virtuais, e exportação de jornada ímpar como pendência',async()=>{
  const d=amostra(),r=aej(d,d.pessoas,dia,dia),regs=ler(r.bytes)
  assert.match(regs[0],/\|002$/)
  assert.ok(regs.includes('04|H1|540|0800|1200|1300|1800'))
  assert.deepEqual(regs.filter(s=>s.startsWith('05|')),[
    '05|1|2026-12-01T08:00:00-0300|1|E|1|O|H1|',
    '05|1|2026-12-01T12:00:00-0300||S|1|P||Intervalo pré-assinalado',
    '05|1|2026-12-01T13:00:00-0300||E|2|P||Intervalo pré-assinalado',
    '05|1|2026-12-01T18:00:00-0300|1|S|2|O||'
  ])
  assert.equal(regs.at(-1),'99|1|1|1|1|4|0|0|1')
  assert.ok(validarAej(r.bytes).some(s=>s.includes('INPI')))
  assert.ok(aej(d,d.pessoas,segundo,segundo).pendencias.some(s=>s.includes('ímpar')))
  assert.equal(ler((await afd(d,dia,dia)).bytes).filter(s=>s[9]==='7').length,2)
  const alterar=(de,para)=>linhas(regs.map(s=>s.replace(de,para)))
  assert.throws(()=>validarAej(alterar('05|1|','05|9|')),/Vínculo/)
  assert.throws(()=>validarAej(alterar('T12:00:00','T12:00:14')),/fuso/)
  assert.throws(()=>validarAej(alterar('99|1','99|0')),/Totais/)
  assert.throws(()=>validarAej(alterar('|E|1|O','|E|1O')),/Estrutura/)
  assert.equal(contrato({entrada:'22:00',saida:'05:00',intervalos:[]}).minutos,480)
})
test('PTRP · desconsideração motivada, inclusão e banco preservam a ARP',async()=>{
  const d=amostra(),originais=(await afd(d,dia,dia)).bytes
  d.pedidos=[{id:'pedido',perfil,data:dia,acao:'substituir',nsr:7,hora:'19:00',motivo:'Correção|de saída',status:'aprovado',criado:d.agora}]
  d.jornadas[0]={...d.jornadas[0],banco:true,modalidade:'individual',acordo:'Simulação',vencimento:'2027-01-01'}
  const r=aej(d,d.pessoas,dia,dia),regs=ler(r.bytes)
  assert.ok(regs.some(s=>s.includes('|1|D|')&&s.endsWith('Correção de saída')))
  assert.ok(regs.some(s=>s.includes('T19:00:00-0300||S|2|I||Correção de saída')))
  // Entrada às 08:00:07.789 e saída corrigida às 19:00:00. O leiaute exige minutos inteiros.
  assert.equal(Math.round(calcular(d,perfil,dia,dia)[0].banco*1000),3592211)
  assert.ok(regs.some(s=>s==='07|1|3|2026-12-01|59|1'))
  assert.ok(r.pendencias.some(s=>s.includes('frações de minuto')))
  assert.ok(r.pendencias.some(s=>s.includes('motivo')))
  assert.deepEqual((await afd(d,dia,dia)).bytes,originais)
  const dias=calcular(d,perfil,dia,dia)
  d.fechamentos=[{perfil,inicio:dia,fim:dia,dias,criado:d.agora}]
  assert.deepEqual(aej(d,d.pessoas,dia,dia).bytes,r.bytes)
  dias[0].marcas[0].nsr=77
  assert.throws(()=>aej(d,d.pessoas,dia,dia),/diverge da ARP/)
})
test('permissões · funcionário só acessa os próprios documentos e o serviço não aceita bytes externos',async()=>{
  const d={...amostra(),gestor:false}
  for(const tipo of ['afd','aej','atestado'])await assert.rejects(emitir(d,req(tipo),logo),/indisponível/)
  for(const tipo of ['espelho','comprovante'])await assert.rejects(emitir(d,req(tipo,{nsr:5,perfil:'outro'}),logo),/indisponível/)
  await assert.rejects(emitir(d,req('comprovante',{nsr:999}),logo),/indisponível/)
  for(const extra of [{bytes:'externos'},{modo:'oficial'},{inicio:'2026-02-30'},{fim:'2026-11-30'}])assert.throws(()=>pedido(req('afd',extra)))
  assert.throws(()=>pedido(req('espelho',{fim:'2045-01-01'})),/366/)
})
test('ZIP com CAdES destacado, conteúdo exato e recusa de assinatura adulterada',async()=>{
  const d=amostra()
  for(const tipo of ['afd','aej']){
    const arquivos=unzipSync(await emitir(d,req(tipo),logo))
    const nome=Object.keys(arquivos).find(n=>n.startsWith(tipo.toUpperCase())&&n.endsWith('.txt'))
    const txt=arquivos[nome],sig=arquivos[nome+'.p7s']
    assert.match(strFromU8(arquivos['LEIA-ME-TESTE.txt']),/SEM VALIDADE[\s\S]*INPI/)
    assert.ok(await verificarTeste(txt,sig))
    const sd=new SignedData({schema:ContentInfo.fromBER(sig).content})
    assert.equal(sd.encapContentInfo.eContent,undefined)
    assert.match(sd.certificates[0].subject.typesAndValues[0].value.valueBlock.value,/TESTE/)
    assert.ok(sd.signerInfos[0].signedAttrs.attributes.some(a=>a.type==='1.2.840.113549.1.9.16.2.47'))
    const outro=txt.slice()
    outro[0]^=1
    assert.equal(await verificarTeste(outro,sig),false)
    sig[sig.length-1]^=1
    assert.equal(await verificarTeste(txt,sig),false)
  }
})
test('PDF · recibo e minuta PAdES, espelho multipágina, adulteração detectada',async()=>{
  const d=amostra()
  for(const tipo of ['comprovante','atestado','espelho']){
    const pdf=Buffer.from(await emitir(d,req(tipo,{nsr:5,fim:'2026-12-31'}),logo))
    const doc=await PDFDocument.load(pdf)
    assert.match(doc.getTitle(),/TESTE/)
    if(tipo==='espelho'){assert.ok(doc.getPageCount()>1);continue}
    assert.match(pdf.toString('latin1'),/\/SubFilter \/ETSI.CAdES.detached/)
    const {ByteRange,signedData,signature}=extractSignature(pdf),sig=Buffer.from(signature,'latin1')
    assert.equal(ByteRange[0],0)
    assert.equal(ByteRange[2]+ByteRange[3],pdf.length)
    assert.ok(await verificarTeste(signedData,sig))
    signedData[0]^=1
    assert.equal(await verificarTeste(signedData,sig),false)
  }
})
test('verificação independente com OpenSSL, pdfsig e pdftotext',async(t)=>{
  if(['openssl','pdfsig','pdftotext'].some(bin=>spawnSync(bin,['-help']).error?.code==='ENOENT'))return t.skip('Ferramentas opcionais de validação externa não instaladas.')
  const dir=mkdtempSync(join(tmpdir(),'move-ponto-'))
  try{
    const d=amostra()
    for(const tipo of ['afd','aej']){
      const arquivos=unzipSync(await emitir(d,req(tipo),logo))
      const nome=Object.keys(arquivos).find(n=>n.startsWith(tipo.toUpperCase())&&n.endsWith('.txt'))
      writeFileSync(join(dir,'dados.txt'),arquivos[nome])
      writeFileSync(join(dir,'assinatura.p7s'),arquivos[nome+'.p7s'])
      const ok=execFileSync('openssl',['cms','-verify','-binary','-inform','DER','-in','assinatura.p7s','-content','dados.txt','-noverify'],{cwd:dir})
      assert.deepEqual(ok,Buffer.from(arquivos[nome]))
    }
    const pdf=await emitir(d,req('comprovante',{nsr:5}),logo)
    writeFileSync(join(dir,'teste.pdf'),pdf)
    assert.match(execFileSync('pdfsig',['teste.pdf'],{cwd:dir,encoding:'utf8',env:{...process.env,LC_ALL:'C'}}),/Signature is Valid/)
    const texto=execFileSync('pdftotext',['-','-'],{input:pdf,encoding:'utf8'})
    assert.match(texto,/SEM VALIDADE/)
    assert.match(texto,/000000005/)
    assert.match(texto,/08:00:07/)
    assert.ok(texto.replace(/\s/g,'').includes(d.marcas[0].hash))
  }finally{rmSync(dir,{recursive:true,force:true})}
})
test('versão e pacote de publicação independente com autenticação e sem segredos',()=>{
  assert.equal(JSON.parse(readFileSync('registrador/package.json','utf8')).versaoPiloto,versao)
  const p=JSON.parse(execFileSync(process.execPath,['registrador/empacotar.mjs'],{encoding:'utf8'}))
  assert.equal(p.name,'ponto-assinar')
  assert.equal(p.files[0].name,p.entrypoint_path)
  assert.match(p.files[0].content,/auth\.getUser\(/)
  assert.match(p.files[0].content,/ponto_dados/)
  assert.doesNotMatch(p.files[0].content,/SERVICE_ROLE|PRIVATE KEY|MOVE_NFSE/)
})
test('Postgres isolado · sequência, hashes e assinaturas desde a RPC até o AFD e o comprovante',async()=>{
  const {montarBanco}=await import('../scripts/banco-isolado.mjs')
  const {u}=await import('./banco-dados.mjs')
  const db=await montarBanco()
  try{
    await db.exec('set check_function_bodies=on')
    await db.exec(readFileSync('docs/sql/080-move-ponto.sql','utf8'))
    for(const id of [u.gestor,u.tecnico]){
      await db.query('insert into auth.users(id) values($1)',[id])
      await db.query('insert into public.profiles(id,name,role,active) values($1,$2,$3,true)',[id,'Teste',id===u.gestor?'admin':'technician'])
    }
    await db.exec('set role authenticated')
    const user=id=>db.query("select set_config('teste.uid',$1,false)",[id])
    const salvar=(acao,payload)=>db.query('select public.ponto_salvar($1,$2::jsonb)',[acao,JSON.stringify(payload)])
    const dados=async()=>(await db.query('select public.ponto_dados() x')).rows[0].x
    await user(u.gestor)
    await salvar('perfil',{perfil:u.gestor,ativo:true,cpf:'00000000001',pre:null})
    await salvar('config',{empresa:'Ensaio',cnpj:'',endereco:'Ensaio',inpi:''})
    await salvar('perfil',{perfil:u.tecnico,ativo:true,cpf:'00000000002',pre:null})
    await user(u.tecnico)
    for(let i=0;i<2;i++)await db.query('select public.ponto_registrar(gen_random_uuid())')
    const trabalhador=await dados()
    assert.equal(trabalhador.eventos.length,0)
    const pdf=await emitir(trabalhador,req('comprovante',{perfil:u.tecnico,nsr:4}),logo)
    const {signedData,signature}=extractSignature(Buffer.from(pdf))
    assert.ok(await verificarTeste(signedData,Buffer.from(signature,'latin1')))
    await user(u.gestor)
    const d=await dados(),ini=instante(d.eventos[0].instante).data,fim=instante(d.agora).data
    const a=await afd(d,ini,fim)
    await validarAfd(a.bytes)
    assert.deepEqual(ler(a.bytes).map(x=>x.length),[302,118,331,118,137,137,64])
    assert.ok(ler(a.bytes)[5].endsWith(trabalhador.marcas[1].hash))
    assert.ok(validarAej(aej(d,d.pessoas,ini,fim).bytes).some(x=>x.includes('INPI')))
  }finally{await db.close()}
})
