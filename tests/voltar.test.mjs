import test from 'node:test';
import assert from 'node:assert/strict';
import {criarVoltar} from '../src/domain/voltar.mjs';

// Histórico de navegador em memória; popstate é assíncrono, como no navegador.
function navegador(podeSair){
 let pilha=[{state:null}],i=0;const fila=[],ouvintes=[],timers=[],avisos=[];
 const janela={
  history:{
   get state(){return pilha[i].state},
   pushState(s){pilha=pilha.slice(0,i+1);pilha.push({state:structuredClone(s)});i++},
   replaceState(s){pilha[i]={state:structuredClone(s)}},
   forward(){fila.push(()=>{if(i<pilha.length-1){i++;ouvintes.forEach(f=>f({state:pilha[i].state}))}})},
   back(){fila.push(()=>{if(i===0){janela.saiu=true;return}i--;ouvintes.forEach(f=>f({state:pilha[i].state}))})},
  },
  addEventListener:(_,f)=>ouvintes.push(f),setTimeout:f=>timers.push(f),saiu:false,
 };
 const micro=[];
 const v=criarVoltar(janela,f=>micro.push(f),t=>avisos.push(t),()=>{},podeSair);
 const rodar=()=>{while(micro.length||fila.length){while(micro.length)micro.shift()();fila.shift()?.()}};
 return {janela,v,rodar,avisos,timers,entradas:()=>pilha.length,voltarDoUsuario:()=>{janela.history.back();rodar()}};
}
function tela(n,id,inicial){const t={valor:inicial};n.v.ouvir(id,x=>{t.valor=x});t.ir=x=>{t.valor=x;n.v.tela(id,x);n.rodar()};t.ir(inicial);return t}

test('volta tela por tela, sem repetir entradas seguidas',()=>{
 const n=navegador(),p=tela(n,'pagina','Início');
 p.ir('Agenda');p.ir('Agenda');p.ir('Serviços');
 assert.equal(n.entradas(),4,'guarda, Início, Agenda, Serviços');
 n.voltarDoUsuario();assert.equal(p.valor,'Agenda');
 n.voltarDoUsuario();assert.equal(p.valor,'Início');
});

test('estado guardado não cria entrada e volta junto com a tela',()=>{
 const n=navegador(),p=tela(n,'pagina','Agenda');
 n.v.guardar('dia','2026-12-10');n.rodar();
 assert.equal(n.entradas(),2);
 p.ir('Serviços');n.voltarDoUsuario();
 assert.equal(p.valor,'Agenda');assert.equal(n.v.ler('dia'),'2026-12-10');
});

test('voltar fecha a camada de cima antes de trocar de tela',()=>{
 const n=navegador(),p=tela(n,'pagina','Início');p.ir('Agenda');
 const fechadas=[];
 n.v.camada(()=>{fechadas.push('modal')});n.v.camada(()=>{fechadas.push('filtros')});
 n.voltarDoUsuario();n.voltarDoUsuario();
 assert.deepEqual(fechadas,['filtros','modal']);assert.equal(p.valor,'Agenda');
 n.voltarDoUsuario();assert.equal(p.valor,'Início');
});

test('camada que recusa fechar continua aberta',()=>{
 const n=navegador(),p=tela(n,'pagina','Início');p.ir('Agenda');
 let pode=false,vezes=0;n.v.camada(()=>{vezes++;return pode});
 n.voltarDoUsuario();assert.equal(vezes,1);assert.equal(p.valor,'Agenda');
 pode=true;n.voltarDoUsuario();assert.equal(vezes,2);assert.equal(p.valor,'Agenda');
});

test('fechar pelo X remove a entrada; navegar no mesmo instante não se perde',()=>{
 const n=navegador(),p=tela(n,'pagina','Início');
 const fecharMenu=n.v.camada(()=>{});
 // o menu fecha e a tela troca na mesma passada
 fecharMenu();p.valor='Agenda';n.v.tela('pagina','Agenda');n.rodar();
 n.voltarDoUsuario();assert.equal(p.valor,'Início');assert.equal(n.janela.saiu,false);
});

test('na tela inicial o primeiro voltar avisa; o segundo sai',()=>{
 const n=navegador();tela(n,'pagina','Início');
 n.voltarDoUsuario();assert.equal(n.avisos.length,1);assert.equal(n.janela.saiu,false);
 n.voltarDoUsuario();assert.equal(n.janela.saiu,true);
});

test('passado o aviso, o app volta a segurar o voltar',()=>{
 const n=navegador(),p=tela(n,'pagina','Início');
 n.voltarDoUsuario();n.timers.shift()();n.rodar();
 n.voltarDoUsuario();assert.equal(n.janela.saiu,false);assert.equal(n.avisos.length,2);assert.equal(p.valor,'Início');
});

test('recarregar mantém a tela',()=>{
 const n=navegador(),p=tela(n,'pagina','Início');p.ir('Agenda');
 assert.equal(criarVoltar(n.janela,f=>f()).ler('pagina'),'Agenda');
});

test('o que foi escolhido com a camada aberta continua na tela depois que ela fecha',()=>{
 for(const como of ['voltar','sozinha']){
  const n=navegador();tela(n,'pagina','Agenda');
  const fechou=n.v.camada(()=>true);n.v.guardar('filtro','Hotel');n.rodar();
  if(como==='voltar')n.voltarDoUsuario();else{fechou();n.rodar()}
  assert.equal(n.janela.history.state.mv.telas.filtro,'Hotel',como);
 }
});

test('com formulário não salvo dá para ficar na tela, e depois sair',()=>{
 let deixa=false;const n=navegador(()=>deixa),p=tela(n,'pagina','Início');p.ir('Cadastro');
 n.voltarDoUsuario();assert.equal(p.valor,'Cadastro');assert.equal(n.v.temAnterior(),true);
 deixa=true;n.voltarDoUsuario();assert.equal(p.valor,'Início');
});
