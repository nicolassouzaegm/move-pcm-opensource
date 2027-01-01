import {test} from 'node:test'
import assert from 'node:assert/strict'
import {calcular,instanteLocal,modeloMove,jornada,validarJornada,alertasJornada} from '../src/ponto/motor.ts'

const seg='2027-02-01',ter='2027-02-02',qua='2027-02-03'
const agora='2027-03-06T12:00:00Z'
const regular=['08:00','12:00','13:00','18:00']
const modelo=(op={})=>({...modeloMove(seg),...op})
const h=n=>n*3600
function dia(horas=[],op={},extras={}){
  const dados={
    agora,pessoas:[{id:'a',pre:null,admissao:'2026-12-01'}],jornadas:[modelo(op)],
    marcas:horas.map((v,i)=>{
      const [data,hora]=Array.isArray(v)?v:[seg,v]
      return {perfil:'a',nsr:i+1,instante:instanteLocal(data,hora)}
    }),pedidos:[],ausencias:[],feriados:[],...extras
  }
  return dados
}
const apurar=(d,quando=seg,agora=d.agora)=>calcular(d,'a',quando,quando,agora)[0]
const pedido=(acao,op={})=>({id:'1',perfil:'a',data:seg,hora:'08:00',motivo:'Conferência',criado:agora,status:'aprovado',acao,...op})
const ausencia=(tipo,abonar=true)=>({perfil:'a',inicio:seg,fim:ter,tipo,abonar})
const acordo={banco:true,modalidade:'individual',acordo:'Acordo escrito',vencimento:'2027-08-01'}

test('entrada e saída em Brasília, sem dependência do fuso do aparelho e sem mutar os dados',()=>{
  const dados=dia(regular)
  dados.marcas.push({...dados.marcas[0],nsr:12,perfil:'b'})
  dados.marcas.reverse()
  const original=structuredClone(dados)
  const d=apurar(dados)
  assert.deepEqual(dados,original)
  assert.equal(instanteLocal(seg,'08:00'),'2027-02-01T11:00:00.000Z')
  assert.deepEqual(d.marcas.map(m=>m.tipo),['E','S','E','S'])
  assert.equal(d.trabalhado,h(9))
  assert.equal(d.normal,h(9))
  assert.equal(d.intervalo,h(1))
  assert.equal(d.extra,0)
  assert.equal(d.blocos.length,2)
  assert.deepEqual(d.avisos,[])
})
test('período inclusivo, folgas, jornada padrão de 44 h e avisos de compensação',()=>{
  const dados=dia([],{}, {jornadas:[]})
  const dias=calcular(dados,'a',seg,'2027-02-07')
  assert.deepEqual(dias.map(d=>d.previsto),[9,9,9,9,8,0,0].map(h))
  assert.equal(dias[6].estado,'Folga')
  assert.deepEqual(validarJornada(modelo()),[])
  assert.match(alertasJornada(modelo()).join(' '),/compensação/)
  assert.deepEqual(alertasJornada(modelo({acordo:'Teste'})),[])
  assert.throws(()=>calcular(dados,'a',seg,'2027-02-29'))
  assert.throws(()=>calcular(dados,'a',ter,seg))
  assert.throws(()=>instanteLocal(seg,'24:30'))
})
test('40, 42 e 44 h, jornadas individuais temporárias e retorno após vigência',()=>{
  const gerar=(horas,id,extra={})=>{
    const j=modelo({horas,id,...extra})
    j.semana.forEach((t,i)=>{if(t&&i>horas-40)t.saida='17:00'})
    assert.deepEqual(validarJornada(j),[])
    return j
  }
  const dados=dia([],{}, {jornadas:[gerar(44,'base'),gerar(42,'geral',{inicio:ter}),gerar(40,'temp',{perfil:'a',inicio:ter,fim:ter})]})
  assert.deepEqual([seg,ter,qua].map(t=>jornada(dados,'a',t).horas),[44,40,42])
  assert.equal(jornada(dados,'b',ter).horas,42)
  assert.deepEqual(calcular(dados,'a',seg,qua).map(d=>d.previsto),[h(9),h(8),h(8)])
})
test('rejeita escala inconsistente, pausa sobreposta, tolerância excessiva e adicional insuficiente',()=>{
  const j=modelo()
  j.semana[1].intervalos.push(['12:50','13:30'])
  for(const op of [j,{horas:43},{fim:'2026-12-31'},{tolerancia:6},{limite:11},{extra:49},{extraFeriado:50},{noturno:19},{semana:[]}])
    assert.ok(validarJornada(modelo(op)).length)
})
test('pré-assinalação somente no tratamento e preferência pessoal',()=>{
  const dados=dia(['08:00','18:00'],{pre:true})
  const d=apurar(dados)
  assert.equal(dados.marcas.length,2)
  assert.deepEqual(d.marcas.map(m=>m.fonte),['O','P','P','O'])
  assert.equal(d.trabalhado,h(9))
  dados.jornadas.push(modelo({perfil:'a',pre:false}))
  const pessoal=apurar(dados)
  assert.equal(pessoal.marcas.length,2)
  assert.equal(pessoal.trabalhado,h(10))
  assert.match(pessoal.avisos.join(' '),/Intervalo insuficiente/)
})
test('intervalo informado e aprovado substitui a pré-assinalação e respeita intervalo real manual',()=>{
  const pausa=pedido('intervalo',{hora:'12:30',retorno:'13:10'})
  const d=apurar(dia(['08:00','18:00'],{pre:true},{pedidos:[pausa]}))
  assert.deepEqual(d.marcas.map(m=>m.fonte),['O','I','I','O'])
  assert.equal(d.intervalo,40*60)
  assert.equal(d.extra,20*60)
  const manual=apurar(dia(['08:00','11:55','13:05','18:00'],{pre:true}))
  assert.equal(manual.intervalo,70*60)
  assert.equal(manual.marcas.some(m=>m.fonte==='P'),false)
})
test('limites inclusivos de 5 por marcação e 10 acumulados preservam tempo bruto',()=>{
  const d=apurar(dia(['07:55','12:00','13:00','18:05']))
  assert.equal(d.extra,0)
  assert.equal(d.normal,h(9))
  assert.equal(d.trabalhado,h(9)+600)
  const atrasado=apurar(dia(['08:05','12:00','13:00','17:55']))
  assert.equal(atrasado.atraso+atrasado.antecipada,0)
  assert.equal(atrasado.normal,h(9))
})
test('excedeu por um segundo ou no dia, apura variação integral sem franquia',()=>{
  assert.equal(apurar(dia(['07:54:59',...regular.slice(1)])).extra,301)
  assert.equal(apurar(dia(['07:56','12:04','12:57','18:00'])).extra,660)
  const atrasado=apurar(dia(['08:06','12:00','13:00','17:56']))
  assert.equal(atrasado.atraso,360)
  assert.equal(atrasado.antecipada,240)
  assert.equal(atrasado.normal,h(9)-600)
})
test('mantém milissegundos de registro',()=>{
  const dados=dia(regular)
  dados.marcas[3].instante='2027-02-01T18:05:00.001-03:00'
  assert.equal(apurar(dados).extra,300.001)
})
test('estados em tempo real e ausência de débito em jornada aberta',()=>{
  const agora=h=>instanteLocal(seg,h)
  const d=dia(['08:00'],acordo)
  assert.equal(apurar(d,seg,agora('10:00')).estado,'Em jornada')
  assert.equal(apurar(dia(['08:00'],{pre:true}),seg,agora('12:25')).estado,'Em intervalo')
  assert.equal(apurar(dia(['08:00','12:00']),seg,agora('12:45')).estado,'Em intervalo')
  assert.equal(apurar(d).estado,'Inconsistente')
  assert.equal(apurar(d).banco,0)
  assert.equal(apurar(dia(),seg,agora('08:30')).falta,0)
  assert.equal(apurar(dia()).falta,h(9))
})
test('férias, afastamento e falta injustificada têm efeitos distintos',()=>{
  for(const tipo of ['Férias','Licença','Atestado','Afastamento']){
    const dados=dia([],{}, {ausencias:[ausencia(tipo)]})
    const [a,b,c]=calcular(dados,'a',seg,qua)
    assert.equal(a.previsto+b.previsto+a.falta+b.falta,0)
    assert.equal(a.estado,tipo==='Férias'?'Férias':'Afastado')
    assert.deepEqual(a.avisos,[])
    assert.equal(c.falta,h(9))
  }
  const semAbono=apurar(dia([],{}, {ausencias:[ausencia('Falta injustificada',false)]}))
  assert.equal(semAbono.falta,h(9))
  const comPonto=apurar(dia(regular,{}, {ausencias:[ausencia('Férias')]}))
  assert.equal(comPonto.trabalhado,h(9))
  assert.match(comPonto.avisos.join(' '),/durante ausência/)
})
test('antes da admissão não contabiliza falta',()=>{
  assert.equal(apurar(dia([],{}, {pessoas:[{id:'a',admissao:ter}]})).falta,0)
})
test('banco exige instrumento vigente e respeita seis ou doze meses incluindo fim de mês',()=>{
  assert.equal(apurar(dia(['07:00',...regular.slice(1)])).banco,0)
  for(const op of [{modalidade:undefined},{vencimento:undefined},{acordo:''},{vencimento:'2027-08-02'},{vencimento:'2028-02-02',modalidade:'coletivo'}]){
    assert.ok(validarJornada(modelo({...acordo,...op})).length)
    assert.equal(apurar(dia(regular,{...acordo,...op})).bancoAtivo,false)
  }
  for(const op of [acordo,{...acordo,inicio:'2027-08-31',vencimento:'2028-02-29'},{...acordo,vencimento:'2028-02-01',modalidade:'coletivo'}])
    assert.deepEqual(validarJornada(modelo(op)),[])
  assert.equal(apurar(dia([],acordo),'2027-08-02').bancoAtivo,false)
})
test('banco apura créditos, déficits e folgas compensatórias, sem descontar faltas automaticamente',()=>{
  assert.equal(apurar(dia(['07:00',...regular.slice(1)],acordo)).banco,h(1))
  assert.equal(apurar(dia(['09:00',...regular.slice(1)],acordo)).banco,-h(1))
  assert.equal(apurar(dia([],acordo)).banco,0)
  assert.equal(apurar(dia([],acordo,{ausencias:[ausencia('Folga compensatória')]})).banco,-h(9))
})
test('feriado mantém trabalho, retira meta e discrimina adicional',()=>{
  const d=apurar(dia(regular,{...acordo,extraFeriado:110},{feriados:[{data:seg}]}))
  assert.equal(d.previsto,0)
  assert.equal(d.banco,0)
  assert.deepEqual(d.faixas,[{segundos:h(9),percentual:110,noturnos:0}])
})
test('correções dependem de aprovação, preservam original e isolam perfis',()=>{
  const p=pedido('substituir',{nsr:1,hora:'08:15'})
  const dados=dia(regular,acordo,{pedidos:[p]})
  const d=apurar(dados)
  assert.deepEqual(d.marcas.map(m=>m.tipo),['D','E','S','E','S'])
  assert.equal(d.marcas[1].fonte,'I')
  assert.equal(d.marcas[1].nsr,1)
  assert.equal(d.atraso,900)
  assert.deepEqual(dados.marcas,dia(regular).marcas)
  for(const op of [{status:'pendente'},{status:'rejeitado'},{perfil:'b'}]){
    const outro=apurar({...dados,pedidos:[{...p,...op}]})
    assert.equal(outro.atraso,0)
    assert.equal(outro.avisos.length,op.status==='pendente'?1:0)
  }
  const incluir=apurar(dia(regular.slice(1),{},{pedidos:[pedido('incluir')]}))
  assert.equal(incluir.trabalhado,h(9))
  assert.equal(incluir.marcas[0].fonte,'I')
  const remover=apurar(dia(regular,{},{pedidos:[pedido('desconsiderar',{nsr:4})]}))
  assert.equal(remover.marcas.at(-1).tipo,'D')
  assert.equal(remover.estado,'Inconsistente')
})
test('duplicidade alerta sem apagar NSR distintos ou duplicar cópia do mesmo registro',()=>{
  const dados=dia(['08:00',...regular],acordo)
  dados.marcas.push({...dados.marcas[1]})
  const d=apurar(dados)
  assert.equal(d.marcas.length,5)
  assert.equal(d.banco,0)
  assert.match(d.avisos.join(' '),/duplicidade/)
})
const madrugada=()=>{
  const j=modelo()
  j.semana[1]={entrada:'22:00',saida:'06:00',intervalos:[['01:00','02:00']]}
  j.horas=42
  return j
}
const noturna=['22:00',[ter,'01:00'],[ter,'02:00'],[ter,'06:00']]
test('noite integral, prorrogação, redução e intervalo após meia-noite sem contar saída duas vezes',()=>{
  assert.deepEqual(validarJornada(madrugada()),[])
  const dados=dia([...noturna,...regular.map(s=>[ter,s])],madrugada())
  const [a,b]=calcular(dados,'a',seg,ter)
  assert.equal(a.trabalhado,h(7))
  assert.equal(a.noturno,h(7))
  assert.equal(a.reduzida,h(8))
  assert.equal(a.extra,h(1))
  assert.equal(a.faixas[0].noturnos,h(1))
  assert.equal(b.descanso,h(2))
  assert.equal(b.trabalhado,h(9))
  assert.match(b.avisos.join(' '),/inferior a 11/)
  assert.deepEqual(apurar(dados,ter),b)
})
test('a virada de dia separa a faixa de feriado da extra normal',()=>{
  const d=apurar(dia(['21:00',...noturna.slice(1)],madrugada(),{feriados:[{data:ter}]}))
  assert.equal(d.feriado,h(5))
  assert.equal(d.previsto,h(2))
  assert.equal(d.faixas.length,2)
  assert.equal(d.faixas[0].percentual,50)
  assert.equal(d.faixas[1].percentual,100)
  assert.equal(d.faixas[1].noturnos,h(5)*8/7)
})
test('pré-assinalação e pausa informada em turno noturno',()=>{
  const dados=dia(['22:00',[ter,'06:00']],{...madrugada(),pre:true})
  assert.equal(apurar(dados).intervalo,h(1))
  dados.pedidos=[pedido('intervalo',{hora:'00:40',retorno:'02:00'})]
  assert.equal(apurar(dados).intervalo,80*60)
})
test('serviço emergencial depois do expediente com término na madrugada',()=>{
  const dados=dia([...regular,'23:00',[ter,'01:00']])
  const d=apurar(dados)
  assert.equal(d.trabalhado,h(11))
  assert.equal(d.noturno,h(2))
  assert.equal(d.marcas.length,6)
  assert.match(d.avisos.join(' '),/Excesso de jornada/)
})
test('descanso semanal e sétimo dia em consultas limitadas a um único dia',()=>{
  const semana=Array.from({length:7},(_,i)=>'2027-02-0'+(i+1))
  const dados=dia(semana.flatMap(data=>regular.map(h=>[data,h])))
  const d=apurar(dados,semana.at(-1))
  assert.equal(d.semanal,h(14))
  assert.match(d.avisos.join(' '),/Sétimo dia/)
  assert.match(d.avisos.join(' '),/semanal/)
})

test('a mudança de mês não corta o turno nem recoloca uma saída na competência seguinte',()=>{
  const noite=madrugada()
  noite.semana[0]=noite.semana[1]
  noite.semana[1]=modelo().semana[1]
  const ultimo='2027-02-28',proximo='2027-03-01'
  const dados=dia([[ultimo,'22:00'],[proximo,'01:00'],[proximo,'02:00'],[proximo,'06:00']],noite)
  const mes=calcular(dados,'a',seg,ultimo)
  assert.equal(mes.length,28)
  assert.equal(mes.at(-1).marcas.length,4)
  assert.equal(apurar(dados,proximo).marcas.length,0)
})
test('encerramento parcial, tolerância zero e duplicidades exigem conferência de banco',()=>{
  const p=pedido('incluir',{status:'pendente'})
  const dados=dia(['07:59',...regular.slice(1)],{...acordo,tolerancia:0,limite:0},{pedidos:[p]})
  assert.equal(apurar(dados).extra,60)
  assert.equal(apurar(dados).banco,0)
  assert.equal(apurar({...dados,pedidos:[]}).banco,60)
})
test('múltiplas pausas pré-assinaladas, intervalos mínimos e descanso entre turnos no limite',()=>{
  const j=modelo({pre:true})
  j.semana[1].intervalos=[['11:00','11:30'],['14:00','14:30']]
  assert.deepEqual(validarJornada(j),[])
  const d=apurar(dia(['08:00','18:00'],j))
  assert.equal(d.intervalo,3600)
  assert.deepEqual(d.marcas.map(m=>m.fonte),['O','P','P','P','P','O'])
  const dias=calcular(dia(['08:00','12:00','13:00','21:00',[ter,'08:00'],[ter,'12:00']]),'a',seg,ter)
  assert.equal(dias[1].descanso,h(11))
  assert.ok(!dias[1].avisos.some(a=>a.includes('11 h')))
  for(const [saida,alerta] of [['12:00',false],['12:01',true],['14:00',true],['14:01',true]]){
    const teste=apurar(dia(['08:00',saida]))
    assert.equal(teste.avisos.includes('Intervalo insuficiente'),alerta)
  }
})
test('a escala mais recente na mesma vigência substitui a anterior apenas no período aplicável',()=>{
  const base=modelo({id:'base',criado:'2027-01-01T10:00:00Z'})
  const nova={...base,id:'nova',pre:true,criado:'2027-01-03T12:00:00Z',fim:ter}
  const dados=dia([],{}, {jornadas:[nova,base]})
  assert.equal(jornada(dados,'a',seg).id,'nova')
  assert.equal(jornada(dados,'a',qua).id,'base')
})

import {consultaNtp,interpretarNtp,avaliarHora,credenciais} from '../scripts/ponto-hlb.mjs'

test('sonda da HLB compara o intervalo completo de incerteza com o limite de 30 segundos',()=>{
  const referencias=[{desvio:1000,erro:50},{desvio:1000,erro:50}]
  const medir=desvio=>avaliarHora({desvio,erro:50},referencias).status
  assert.equal(medir(30900),'dentro')
  assert.equal(medir(31000),'inconclusivo')
  assert.equal(medir(31101),'fora')
  assert.equal(medir(-29101),'fora')
  assert.equal(avaliarHora(null,referencias).status,'inconclusivo')
  assert.equal(avaliarHora(referencias[0],referencias.slice(1)).status,'inconclusivo')
  assert.equal(avaliarHora(referencias[0],[referencias[0],{desvio:2500,erro:1}]).status,'inconclusivo')
})
test('NTP com carimbo de origem e retorno consistente antes e depois da virada de era',()=>{
  for(const ano of [2027,2037]){
    const t=Date.UTC(ano,0,1)
    const envio=consultaNtp(t),r=consultaNtp(t+125)
    r[0]=0x24;r[1]=1
    envio.copy(r,24,40,48)
    r.copy(r,32,40,48)
    const medida=interpretarNtp(r,envio,t,t+50)
    assert.equal(medida.desvio,100)
    assert.equal(medida.erro,26)
    for(const [indice,valor] of [[0,0xe4],[0,0x23],[1,0],[1,16],[24,r[24]^1]]){
      const ruim=Buffer.from(r)
      ruim[indice]=valor
      assert.throws(()=>interpretarNtp(ruim,envio,t,t+50))
    }
    assert.throws(()=>interpretarNtp(r.subarray(0,46),envio,t,t+50))
  }
})
test('monitor rejeita destino estranho, tokens administrativos e credenciais ausentes antes da conexão',()=>{
  const token=role=>'teste.'+Buffer.from(JSON.stringify({role})).toString('base64url')+'.simulado'
  const env={SUPABASE_URL:'https://your-project-ref.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_simulado',PONTO_USUARIO_JWT:token('authenticated')}
  assert.doesNotThrow(()=>credenciais(env))
  assert.throws(()=>credenciais({}))
  for(const valores of [{SUPABASE_URL:'https://exemplo.invalid'},{PONTO_USUARIO_JWT:token('service_role')},{SUPABASE_PUBLISHABLE_KEY:token('service_role')}])
    assert.throws(()=>credenciais({...env,...valores}))
})

test('a preferência de intervalo só vale a partir da escolha e respeita batidas manuais',()=>{
 const historico=[{tipo:'pausa',perfil:'a',motivo:'Automático',criado:instanteLocal(seg,'09:00')}]
 const dados=dia(['08:00','18:00'],{perfil:'a'},{historico})
 assert.equal(apurar(dados).marcas.filter(x=>x.fonte==='P').length,2)
 assert.equal(apurar(dia(regular,{},{historico})).marcas.filter(x=>x.fonte==='P').length,0)
 historico[0].criado=instanteLocal(ter,'09:00')
 assert.equal(apurar(dados).marcas.filter(x=>x.fonte==='P').length,0)
})
