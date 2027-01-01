// Voltar do navegador, do Android e do app instalado.
// Cada tela ocupa uma entrada do histórico; cada camada aberta (menu, filtros, modal) ocupa outra.
// Voltar fecha primeiro a camada de cima e só depois troca de tela.
export function criarVoltar(janela,agendar=queueMicrotask,aviso=()=>{},rolar=()=>{},podeSair=()=>true){
 const h=janela.history;
 const telas={};            // estado atual: id -> valor
 const ouvintes=new Map();  // id -> quem aplica o valor restaurado
 const camadas=[];
 let ignorar=0,pendente=null,agendado=false,indice=0,saindo=false,rolagem=0;
 const assinantes=new Set();
 const avisar=()=>assinantes.forEach(f=>f());
 // Guardada no evento: quando a tela nova entra, a posição da anterior já se perdeu.
 janela.addEventListener('scroll',()=>{rolagem=janela.scrollY??0},{passive:true});

 const lida=()=>h.state?.mv;
 const entrada=extra=>({mv:{i:indice,telas:{...telas},camadas:camadas.length,...extra}});

 const inicial=lida();
 if(inicial){Object.assign(telas,inicial.telas);indice=inicial.i}
 else{
  // Entrada de guarda: voltar na tela inicial avisa antes de sair do app.
  h.replaceState({mv:{i:0,guarda:true,telas:{},camadas:0}},'');
  indice=1;h.pushState(entrada(),'');
 }

 function gravar(){
  agendado=false;
  if(ignorar||!pendente)return;
  const empurrar=pendente==='push';pendente=null;
  if(empurrar){
   const sai=lida();if(sai)h.replaceState({mv:{...sai,rolagem}},'');
   indice++;rolagem=0;h.pushState(entrada(),'');avisar();
  }
  else h.replaceState(entrada(),'');
 }
 function marcar(tipo){
  if(tipo==='push'||!pendente)pendente=tipo;
  if(!agendado){agendado=true;agendar(gravar)}
 }
 const igual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

 janela.addEventListener('popstate',evento=>{
  if(ignorar){ignorar--;if(!ignorar){pendente??='replace';gravar()}return}
  const e=evento.state?.mv;
  if(!e)return; // âncora comum: não é do app
  if(camadas.length>e.camadas){
   const topo=camadas.at(-1);
   if(topo.fechar()===false){h.pushState(entrada(),'');return}
   const n=camadas.indexOf(topo);if(n>=0)camadas.splice(n,1);
   // A entrada de baixo recebe o que foi escolhido com a camada aberta (filtros, por exemplo).
   indice=e.i;pendente??='replace';gravar();avisar();return;
  }
  if(e.guarda){
   if(saindo){h.back();return}
   aviso('Toque em voltar de novo para sair.');saindo=true;
   janela.setTimeout(()=>{if(!saindo)return;saindo=false;if(lida()?.guarda){indice=1;h.pushState(entrada(),'')}},2000);
   return;
  }
  saindo=false;
  // Entrada de uma camada que já foi fechada: passa direto.
  if(e.camadas>camadas.length){indice=e.i;h.back();return}
  // Formulário preenchido e não salvo: quem protege pode pedir para ficar.
  if(!podeSair()){indice=e.i+1;ignorar++;h.forward();return}
  indice=e.i;
  for(const id of Object.keys(e.telas))telas[id]=e.telas[id];
  for(const [id,aplicar] of ouvintes)if(id in e.telas)aplicar(e.telas[id]);
  rolagem=e.rolagem??0;rolar(rolagem);avisar();
 });

 return {
  /** Valor que a entrada atual do histórico guarda (recarregar a página mantém). */
  ler:id=>telas[id],
  ouvir(id,aplicar){ouvintes.set(id,aplicar);return()=>{if(ouvintes.get(id)===aplicar)ouvintes.delete(id)}},
  /** Troca de tela: cria uma entrada, sem repetir a mesma em sequência. */
  tela(id,valor){if(igual(telas[id],valor))return;const nova=!(id in telas);telas[id]=valor;marcar(nova?'replace':'push')},
  /** Guarda na entrada atual (mês, dia, filtros, página), sem criar outra. */
  guardar(id,valor){if(igual(telas[id],valor))return;telas[id]=valor;marcar('replace')},
  /** Abre uma camada. `fechar` devolve false para continuar aberta. Devolve a função de quando ela fecha sozinha. */
  camada(fechar){
   const c={fechar};
   gravar();camadas.push(c);indice++;h.pushState(entrada(),'');
   return()=>{const n=camadas.indexOf(c);if(n<0)return;camadas.splice(n,1);ignorar++;indice--;h.back()};
  },
  temAnterior:()=>indice-camadas.length>1,
  assinar(f){assinantes.add(f);return()=>assinantes.delete(f)},
 };
}
