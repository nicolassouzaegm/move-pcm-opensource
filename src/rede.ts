/** Toda chamada ao banco tem prazo e volta com mensagem em português: nenhuma tela fica esperando para sempre. */
export const SEM_REDE=/failed to fetch|networkerror|network request failed|sem resposta do servidor/i;

const MENSAGEM={
 lento:'Sem resposta do servidor: o tempo de espera acabou. Se você estava gravando, confira antes de repetir.',
 rede:'Sem resposta do servidor: verifique a conexão. Se você estava gravando, confira antes de repetir.',
 permissao:'Seu usuário não tem permissão para esta ação.',
 sessao:'Sua sessão expirou. Saia e entre novamente.',
};

/** Consultas respondem logo; funções (sincronizar com o banco) levam mais, e um anexo de 10 MB em rede de obra, muito mais. */
export const prazo=(url:string)=>url.includes('/functions/v1/')?160_000:url.includes('/storage/v1/')?600_000:25_000;

const resposta=(status:number,texto:string,code='PCM_REDE')=>new Response(JSON.stringify({code,message:texto,msg:texto,error:texto,erro:texto}),{status,headers:{'content-type':'application/json'}});

/** Traduz só o que é técnico. Mensagens escritas para o usuário (regras do banco e funções) passam como estão. */
async function traduzir(r:Response,corpo:ArrayBuffer){
 let dados:{code?:string;message?:string;erro?:string;error?:string}|null=null;
 try{dados=JSON.parse(new TextDecoder().decode(corpo))}catch{/* página de erro do servidor */}
 const texto=String(dados?.message??'');
 if(/jwt expired/i.test(texto))return resposta(r.status,MENSAGEM.sessao,dados?.code);
 if(dados?.code==='42501'||/permission denied|row-level security/i.test(texto))return resposta(r.status,MENSAGEM.permissao,dados?.code??'42501');
 if(r.status>=500&&dados?.code!=='P0001'&&!dados?.erro)return resposta(r.status,`O servidor falhou (erro ${r.status}). Tente novamente em instantes.`,dados?.code);
 return null;
}

export const fetchSeguro=(buscar:typeof fetch=(...a)=>fetch(...a)):typeof fetch=>async(entrada,opcoes)=>{
 const url=typeof entrada==='string'?entrada:entrada instanceof URL?entrada.href:entrada.url;
 // O login trata sozinho falha de rede; a resposta dele não é alterada.
 const login=url.includes('/auth/v1/');
 const fim=new AbortController();let venceu=false;
 const relogio=setTimeout(()=>{venceu=true;fim.abort()},prazo(url));
 const externo=opcoes?.signal,cancelar=()=>fim.abort();
 if(externo?.aborted)fim.abort();else externo?.addEventListener('abort',cancelar,{once:true});
 try{
  const r=await buscar(entrada,{...opcoes,signal:fim.signal});
  // O corpo é lido dentro do prazo: resposta pela metade também não pode prender a tela.
  const corpo=await r.arrayBuffer();
  const trocada=!login&&!r.ok?await traduzir(r,corpo):null;
  return trocada??new Response([101,204,205,304].includes(r.status)||!corpo.byteLength?null:corpo,{status:r.status,statusText:r.statusText,headers:r.headers});
 }catch(e){
  if(externo?.aborted&&!venceu)throw e;
  if(login)throw new TypeError('network request failed: sem resposta do servidor');
  return resposta(venceu?504:503,venceu?MENSAGEM.lento:MENSAGEM.rede);
 }finally{clearTimeout(relogio);externo?.removeEventListener('abort',cancelar)}
};
