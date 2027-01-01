import {calcular} from '../src/ponto/motor.ts'
// Exercita o conteúdo efetivamente empacotado, em memória e sem RPCs externas.
import {readFileSync} from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {transformSync} from 'esbuild'
import {createHash} from 'node:crypto'
import {unzipSync,strFromU8} from 'fflate'
import {extractSignature} from '@signpdf/utils'
import {verificarTeste} from '../registrador/assinatura.ts'

const resolver=createRequire(import.meta.url)
const url='https://app.example.com',pages='https://pages.example.com',previa='https://staging.example.com'
const perfil='00000000-0000-4000-8000-000000000101',inicio='2027-02-01',fim=inicio
const documento={tipo:'comprovante',perfil,inicio,fim,nsr:1}
const lote={perfis:[perfil],inicio,fim}
const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'simulacao-leitura',SUPABASE_SERVICE_ROLE_KEY:'simulacao-fechamento'}
function pacote(acao){
  const args=['registrador/empacotar.mjs','--interno']
  if(acao==='fechar')args.push('--fechar')
  const p=JSON.parse(execFileSync(process.execPath,args,{encoding:'utf8'}))
  assert.equal(p.name,'ponto-interno-'+acao)
  const fonte=p.files[0].content
  assert.ok(fonte.includes(JSON.parse(readFileSync('registrador/package.json','utf8')).version))
  assert.doesNotMatch(fonte,/ponto_dados|ponto_publicar_teste|ponto-teste-move-pcm/)
  const {code}=transformSync(fonte,{format:'cjs',target:'node22'})
  return new Function('Deno','require',code)
}
const scripts={assinar:pacote('assinar'),fechar:pacote('fechar')}
function ensaio(acao,cpf=''){
  const dh='2027-02-01T08:00:00-0300'
  const hash=createHash('sha256').update('0000000017'+dh+(cpf?'0'+cpf:perfil)+dh+'020').digest('hex')
  const marca={perfil,cpf,hash,nome:'Funcionário interno',nsr:1,instante:'2027-02-01T11:00:00Z',gravado:'2027-02-01T11:00:00Z'}
  const d={eu:perfil,gestor:true,revisao:'interno01',agora:'2027-02-03T13:00:00Z',config:{empresa:'Ensaio'},
    pessoas:[{id:perfil,ativo:true,nome:marca.nome,cpf}],marcas:[marca],eventos:[{tipo:7,nsr:1,instante:marca.instante,dados:marca}],
    jornadas:[],feriados:[],ausencias:[],pedidos:[],fechamentos:[]}
  let handler
  const publicacoes=[],leituras=[]
  function createClient(_,chave){
    return {auth:{getUser:async token=>({data:{user:token==='local'?{id:perfil}:null}})},rpc:async(nome,args)=>{
      if(chave===env.SUPABASE_ANON_KEY&&nome==='ponto_interno_dados'){
        leituras.push(nome)
        return {data:d}
      }
      if(chave===env.SUPABASE_ANON_KEY&&nome==='ponto_assinatura'&&args.fechamento==='f1'){
        return {data:{nome:'Ana Alves',cpf:'00000000001',data:d.agora,foto:'/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAAUABQDAREAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAcI/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AnJD2bwAAAAAAAH//2Q=='}}
      }
      if(chave===env.SUPABASE_SERVICE_ROLE_KEY&&nome==='ponto_interno_publicar'){
        publicacoes.push(args)
        return {data:args.lotes.length}
      }
      throw Error('RPC não autorizada no ensaio')
    }}
  }
  scripts[acao]({serve:fn=>{handler=fn},env:{get:n=>env[n]}},modulo=>{
    const nome=modulo.replace(/^npm:/,'').replace(/@\d+\.\d+\.\d+$/,'')
    return nome==='@supabase/supabase-js'?{createClient}:resolver(nome)
  })
  const enviar=(body,{origin=url,token='local',method='POST'}={})=>handler(new Request(env.SUPABASE_URL,{method,
    headers:{origin,authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)}))
  return {enviar,d,leituras,publicacoes,marca}
}
test('pacotes internos · origens exatas da Move, sem acesso pela prévia e sem sessão inválida',async()=>{
  for(const acao of ['assinar','fechar']){
    const s=ensaio(acao)
    for(const origin of [url,pages,'http://localhost:5173','http://127.0.0.1:4173']){
      const r=await s.enviar({}, {origin,method:'OPTIONS'})
      assert.equal(r.status,204)
      assert.equal(r.headers.get('access-control-allow-origin'),origin)
    }
    for(const origin of [previa,url+'.invalid','https://teste.pages.example.com','http://localhost.invalid','null']){
      assert.equal((await s.enviar({}, {origin})).status,403)
    }
    assert.equal((await s.enviar(acao==='fechar'?lote:documento,{token:'expirado'})).status,401)
    assert.equal(s.leituras.length,0)
  }
})
test('fechamento interno · gestor inclui técnico ativo sem CPF, sem conceder permissão de gestão ao técnico',async()=>{
  const s=ensaio('fechar')
  assert.equal((await s.enviar(lote)).status,200)
  assert.equal(s.publicacoes[0].lotes[0].versao,'0.1.0-interno.1')
  assert.equal(s.publicacoes[0].lotes[0].dias[0].marcas[0].nsr,1)
  s.d.pessoas[0].ativo=false
  assert.equal((await s.enviar(lote)).status,422)
  s.d.pessoas[0].ativo=true
  s.d.gestor=false
  assert.equal((await s.enviar({...lote,gestor:true})).status,403)
  assert.equal(s.publicacoes.length,1)
})
test('comprovante interno · CPF ausente permanece pendente e hash original é preservado',async()=>{
  const s=ensaio('assinar')
  s.d.gestor=false
  const r=await s.enviar(documento)
  assert.equal(r.status,200)
  const pdf=Buffer.from(await r.arrayBuffer()),{signedData,signature}=extractSignature(pdf)
  assert.ok(await verificarTeste(signedData,Buffer.from(signature,'latin1')))
  if(spawnSync('pdftotext',['-v']).status===0){
    const texto=execFileSync('pdftotext',['-','-'],{input:pdf,encoding:'utf8'}).replace(/\s+/g,' ')
    assert.doesNotMatch(texto,/SEM VALIDADE|TESTE/i)
    assert.match(texto,/certificado temporário/)
    assert.match(texto,/CPF Pendente/)
    assert.doesNotMatch(texto,/00000000000/)
    assert.ok(texto.replace(/ /g,'').includes(s.marca.hash))
  }
  assert.equal((await s.enviar({...documento,tipo:'espelho'})).status,200)
})
test('fiscais internos · CPF faltante no original não é suprido retroativamente pelo vínculo',async()=>{
  const s=ensaio('assinar')
  for(const cpf of ['',null,'00000000001']){
    s.d.pessoas[0].cpf=cpf
    for(const tipo of ['afd','aej']){
      const r=await s.enviar({...documento,tipo})
      assert.equal(r.status,422)
      assert.match((await r.json()).error,/CPF/)
    }
  }
})
test('fiscais internos · com CPF, o ZIP contém a advertência e o certificado de teste',async()=>{
  const s=ensaio('assinar','00000000001')
  for(const tipo of ['afd','aej']){
    const r=await s.enviar({...documento,tipo})
    assert.equal(r.status,200)
    const arquivos=unzipSync(new Uint8Array(await r.arrayBuffer()))
    assert.match(strFromU8(arquivos['LEIA-ME-INTERNO.txt']),/Move Ponto[\s\S]*sem confiança ICP-Brasil/)
    const nome=Object.keys(arquivos).find(x=>x.endsWith('.txt')&&x.startsWith(tipo.toUpperCase()))
    assert.ok(await verificarTeste(arquivos[nome],arquivos[nome+'.p7s']))
  }
})

test('espelho publicado carrega a assinatura correspondente e inclui o carimbo e os totais',async()=>{
  const s=ensaio('assinar','00000000001')
  s.d.fechamentos=[{id:'f1',perfil,inicio,fim,dias:calcular(s.d,perfil,inicio,fim),criado:s.d.agora,ciencia:s.d.agora}]
  const r=await s.enviar({tipo:'espelho',perfil,inicio,fim})
  assert.equal(r.status,200)
  const pdf=Buffer.from(await r.arrayBuffer())
  assert.match(pdf.toString('latin1'),/DCTDecode/)
  if(spawnSync('pdftotext',['-v']).status===0){
    const texto=execFileSync('pdftotext',['-','-'],{input:pdf,encoding:'utf8'}).replace(/\s+/g,' ')
    assert.match(texto,/Ana Alves · 00000000001/)
    assert.match(texto,/100% noite/)
    assert.match(texto,/Total/)
  }
})
