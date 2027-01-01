import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
import {FiscalErro,type Fiscal} from '../financeiro/dps.ts';
import {abrirA1,assinar} from './a1.ts';
import {TlsErro} from './tls12.ts';
import {conectar,conferirNota,descompactar,lerEvento} from './sefin.ts';
import {NaoEnviado,SemNota,criarDpsTeste,semNota,criarDps,identificador,recuperar,chaveValida,pedidoCancelamento,rejeicao,SERIE} from './fiscal.ts';

const env=(nome:string)=>Deno.env.get(nome)||'';
const url=env('SUPABASE_URL');
const auth={autoRefreshToken:false,persistSession:false};
const db=createClient(url,env('SUPABASE_SERVICE_ROLE_KEY'),{auth});
const origens=['http://localhost:5173','https://pages.example.com','https://app.example.com','https://pcm.example.com','https://preview.example.com'];
const colunas='batch,estado,nacional,ambiente,numero,protocolo,dps,atualizado_em,retorno,cancelamento,motivo';
const falha=(mensagem:string):never=>{throw new FiscalErro(mensagem)};
const certificado=()=>abrirA1(env('MOVE_NFSE_A1_PFX_B64'),env('MOVE_NFSE_A1_SENHA'));
type Pedido={acao:string;id:string;versao?:string;confirmar?:string;campos?:Partial<Fiscal>;codigo?:string;motivo?:string};
// Consulta a DPS 1 da série: comprova certificado, conexão e serviço sem transmitir nada.
async function saude(){
 const a=certificado(),r=await conectar(a).requisicao('dps/'+identificador(1).slice(3));
 return {pronto:r.http===200||semNota(r),validade:a.validade,serie:SERIE,http:r.http};
}
// Percorre emissão, consulta, XML, PDF e cancelamento com uma DPS fictícia na produção restrita.
// Usa as mesmas funções da nota real. Sem validade fiscal e sem gravar nada no PCM.
async function testar(campos:Partial<Fiscal>,bruto=false){
 const dps=criarDpsTeste(campos),id=dps.match(/Id="(DPS\d{42})"/)![1],a=certificado(),api=conectar(a,'2');
 const respostas:unknown[]=[],etapas:{nome:string;ok:boolean;detalhe:string}[]=[];
 const req=async(rota:string,envio?:Record<string,string>)=>{const r=await api.requisicao(rota,envio);respostas.push({rota,...r});return r};
 const etapa=async<T>(nome:string,fn:()=>Promise<T>)=>{
  try{const v=await fn();etapas.push({nome,ok:true,detalhe:''});return v}
  catch(e){etapas.push({nome,ok:false,detalhe:e instanceof FiscalErro||e instanceof TlsErro?e.message:'Falha inesperada.'});return null}
 };
 const nota=await etapa('Emissão',()=>recuperar(id,req,{dpsXmlGZipB64:assinar(dps,'infDPS',a,'2')}).then(r=>{if(!r.chave)throw new FiscalErro(r.erro);return {...r,chave:r.chave}}));
 if(nota){
  const {chave}=nota;
  await etapa('Consulta',()=>recuperar(id,req));
  await etapa('XML',async()=>{const d=nota.dados.nfseXmlGZipB64?nota.dados:(await req('nfse/'+chave)).dados;return conferirNota(descompactar(d.nfseXmlGZipB64),dps,chave,'2')});
  await etapa('PDF',()=>api.pdf(chave));
  await etapa('Cancelamento',async()=>{
   const corpo={pedidoRegistroEventoXmlGZipB64:assinar(pedidoCancelamento(chave,'1','Teste de cancelamento sem valor fiscal',undefined,'2'),'infPedReg',a,'2')};
   const r=await req('nfse/'+chave+'/eventos',corpo);
   if(!lerEvento(r,chave,'2')&&!lerEvento(await req('nfse/'+chave+'/eventos/101101/1'),chave,'2'))throw new FiscalErro(rejeicao(r)||'Cancelamento não confirmado (HTTP '+r.http+').');
  });
 }
 // O PDF depende de outro serviço do governo e tem a consulta pública como alternativa.
 return {aprovado:!!nota&&etapas.every(e=>e.ok||e.nome==='PDF'),etapas,...(bruto?{respostas}:{})};
}
async function processar(p:Pedido,operador:string){
 const k=p.id;
 if(p.acao==='situacao'){
  try{return await saude()}catch(e){return {pronto:false,mensagem:e instanceof FiscalErro||e instanceof TlsErro?e.message:'Confira o A1 da MOVE.'}}
 }
 if(p.acao==='testar')return testar(p.campos??{});
 if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(k))return falha('Medição inválida.');
 const tabela=()=>db.from('pcm_nfse');
 const buscar=async()=>{
  const {data,error}=await tabela().select(colunas).eq('batch',k).maybeSingle();
  if(error)return falha('Não foi possível consultar a NFS-e.');
  return data;
 };
 let nota=await buscar();
 if(p.acao==='status')return {nota};
 const {data:itens,error}=await db.from('pcm_charges').select('day,cents,description,client_id,document_type,title_id').eq('batch',k).order('visit_id').limit(1000);
 if(error||!itens?.length||itens.length>=1000||itens.some(i=>!i.document_type?.includes('NF')||i.client_id!==itens[0].client_id))return falha('Confira os serviços e o cliente da medição.');
 const cliente=async()=>{
  const {data:c,error}=await db.from('clients').select('name,tax_document').eq('id',itens[0].client_id).eq('active',true).single();
  if(error||!c)return falha('Confira o cadastro do tomador.');
  return {nome:c.name,documento:c.tax_document,itens};
 };
 const salvar=async(patch:Record<string,unknown>)=>{
  if(!nota)return falha('Atualize a medição.');
  const {data,error}=await tabela().update({...patch,operador,atualizado_em:new Date().toISOString()})
   .eq('batch',k).eq('estado',nota.estado).eq('atualizado_em',nota.atualizado_em).select(colunas).single();
  if(error||!data)return falha('Atualize a medição e consulte a situação antes de continuar.');
  nota=data;
  return {nota:data};
 };
 if(p.acao==='preparar'){
  if(itens.some(i=>i.title_id)||!p.campos||nota&&!['rascunho','rejeitada'].includes(nota.estado))return falha('Esta medição não aceita uma nova DPS.');
  if((p.versao??null)!==(nota?.atualizado_em??null))return falha('A medição mudou. Atualize a tela.');
  const c=await cliente();
  criarDps(p.campos,c,1);
  if(!nota?.nacional){
   const {data:n,error}=await db.rpc('pcm_reservar_dps',{p_batch:k,p_operador:operador});
   if(error||!n)return falha('Não foi possível reservar a DPS.');
   nota=await buscar();
   if(!nota||nota.nacional!==Number(n)||!['rascunho','rejeitada'].includes(nota.estado)||nota.ambiente==='1'&&nota.dps)return falha('A DPS foi alterada. Atualize a medição.');
  }
  return salvar({dps:criarDps(p.campos,c,nota.nacional),estado:'rascunho',ambiente:'1',retorno:null,protocolo:null});
 }
 if(!nota?.nacional||!nota.dps||nota.ambiente!=='1'||p.versao!==nota.atualizado_em)return falha('Confira a versão da DPS antes de continuar.');
 const id=identificador(nota.nacional),dps=nota.dps,chave=nota.protocolo;
 if(!dps.includes('<infDPS Id="'+id+'"><tpAmb>1</tpAmb>'))return falha('DPS de produção incompatível com a série reservada.');
 const a=certificado();
 const api=conectar(a);
 {
  if(p.acao==='emitir'||p.acao==='consultar'){
   const emitir=p.acao==='emitir';
   let envio:Record<string,string>|undefined;
   if(emitir){
    if(nota.estado!=='rascunho'||p.confirmar!==id||itens.some(i=>i.title_id))return falha('A emissão exige confirmação da DPS atual.');
    const hora=dps.match(/<dhEmi>([^<]+)<\/dhEmi>/)?.[1];
    if(!hora||Math.abs(Date.now()-Date.parse(hora))>3600000)return falha('Prepare novamente a DPS antes de emitir.');
    const tag=(campo:string)=>dps.match(new RegExp('<'+campo+'>([^<]+)</'+campo+'>'))?.[1];
    const conferida=criarDps({codigo:tag('cTribNac'),competencia:tag('dCompet'),prestacao:tag('cLocPrestacao'),im:tag('IM'),retencao:tag('tpRetISSQN'),totalSN:tag('pTotTribSN'),aliquota:tag('pAliq')},await cliente(),nota.nacional,hora);
    if(conferida!==dps)return falha('Cadastro ou serviços alterados. Prepare a DPS novamente.');
    envio={dpsXmlGZipB64:assinar(dps,'infDPS',a)};
    await salvar({estado:'enviando',retorno:'Emissão em andamento. Em caso de interrupção, consulte esta DPS.'});
   }else if(!['enviando','pendente'].includes(nota.estado))return falha('Não há transmissão pendente.');
   let autorizada;
   try{
    const r=await recuperar(id,api.requisicao,envio);
    if(!r.chave&&r.erro)return await salvar({estado:'rejeitada',retorno:r.erro});
    if(!r.chave)throw Error();
    const baixar=async()=>{
     const xmlNota=await api.requisicao('nfse/'+r.chave);
     if(xmlNota.http!==200)throw Error();
     return xmlNota.dados;
    };
    const dados=r.dados.nfseXmlGZipB64?r.dados:await baixar();
    const xml=descompactar(dados.nfseXmlGZipB64??dados.xmlGZipB64??dados.xml);
    const numero=conferirNota(xml,dps,r.chave);
    autorizada=await salvar({estado:'autorizada',numero,protocolo:r.chave,xml,retorno:'NFS-e autorizada. XML salvo. DANFSe pendente.'});
   }catch(e){
    if(e instanceof FiscalErro&&e.message.startsWith('Atualize'))throw e;
    // O número da DPS não muda: se um envio antigo ainda for processado, a SEFIN recusa o segundo como duplicado.
    if(e instanceof NaoEnviado)return salvar({estado:'rejeitada',retorno:e.message+' Prepare a DPS e tente de novo.'});
    if(!emitir&&e instanceof SemNota&&Date.now()-Date.parse(nota.atualizado_em)>600000)
     return salvar({estado:'rejeitada',retorno:'A SEFIN confirmou que nenhuma nota foi gerada. Prepare a DPS e emita de novo.'});
    // Sem novidade, preserva o horário da transmissão, que conta os dez minutos acima.
    if(!emitir&&nota.estado==='pendente')return {nota,aviso:e instanceof SemNota?'A SEFIN ainda não localizou a nota. Consulte de novo em dez minutos.':'Não foi possível confirmar agora. Consulte de novo.'};
    return salvar({estado:'pendente',retorno:(e instanceof FiscalErro?e.message+' ':'')+'Use Consultar DPS. Não emita de novo.'});
   }
   try{return await salvar({pdf:await api.pdf(autorizada.nota.protocolo!),retorno:'NFS-e autorizada. XML e DANFSe salvos.'})}catch{return autorizada}
  }
  if(nota.estado!=='autorizada'||!chaveValida(chave))return falha('Não há NFS-e nacional autorizada.');
  if(p.acao==='pdf'){
   const pdf=await api.pdf(chave);
   return salvar({pdf,...(!nota.cancelamento?{retorno:'XML e DANFSe salvos.'}:{})});
  }
  if(!['cancelar','evento'].includes(p.acao)||nota.cancelamento==='confirmado')return falha('Operação indisponível.');
  const rota='nfse/'+chave+'/eventos';
  let evento:string|null=null;
  if(p.acao==='cancelar'){
   if(p.confirmar!==chave||nota.cancelamento==='solicitado')return falha('Confira a nota e a situação do cancelamento.');
   const pedido=pedidoCancelamento(chave,p.codigo||'',p.motivo||'');
   const corpo={pedidoRegistroEventoXmlGZipB64:assinar(pedido,'infPedReg',a)};
   await salvar({cancelamento:'solicitado',motivo:p.motivo!.trim(),retorno:'Cancelamento solicitado. Consulte o evento antes de prosseguir.'});
   let enviado=true;
   const r=await api.requisicao(rota,corpo).catch(e=>{enviado=!(e instanceof TlsErro)||e.enviado;return null});
   if(!enviado)return salvar({cancelamento:'rejeitado',retorno:'Sem conexão com a SEFIN. O cancelamento não foi transmitido. Tente de novo.'});
   if(r)evento=lerEvento(r,chave);
   if(r&&!evento&&rejeicao(r)&&!/duplic|já existe|já cancel/i.test(rejeicao(r)))return salvar({cancelamento:'rejeitado',retorno:rejeicao(r)});
  }else if(nota.cancelamento!=='solicitado')return falha('Nenhum cancelamento em andamento.');
  if(!evento){
   const r=await api.requisicao(rota+'/101101/1').catch(()=>null);
   if(r)evento=lerEvento(r,chave);
   if(r&&!evento&&p.acao==='evento'&&r.http===404&&(r.dados.erro||r.dados.erros)&&Date.now()-Date.parse(nota.atualizado_em)>600000)
    return salvar({cancelamento:'rejeitado',retorno:'A SEFIN não localizou o cancelamento. A nota continua válida. Solicite de novo.'});
  }
  if(!evento)return {nota,aviso:'Cancelamento ainda não confirmado. Consulte de novo em dez minutos.'};
  return salvar({cancelamento:'confirmado',evento_xml:evento,retorno:'Cancelamento confirmado pela SEFIN. Confira em separado o título e o boleto.'});
 }
}
Deno.serve(async req=>{
 const headers={'Access-Control-Allow-Origin':origens.includes(req.headers.get('origin')||'')?req.headers.get('origin')!:origens[0],
 'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store',Vary:'Origin'};
 const json=(v:unknown,status=200)=>Response.json(v,{status,headers});
 if(req.method==='OPTIONS')return new Response(null,{headers});
 if(req.method!=='POST')return json({erro:'Método inválido.'},405);
 try{
  // A rotina interna só confere a conexão ou envia a DPS fictícia à produção restrita.
  // Não executa nenhuma operação de medição, assinatura ou cancelamento.
  const segredo=req.headers.get('x-pcm-cron');
  if(segredo){
   if((await db.rpc('pcm_cron_ok',{p_secret:segredo})).data!==true)return json({erro:'Acesso negado.'},403);
   const p=JSON.parse(await req.text()||'{}');
   return json(p.acao==='testar'?await testar(p.campos??{},true):await saude());
  }
  const autorizacao=req.headers.get('Authorization');
  if(!autorizacao?.startsWith('Bearer '))return json({erro:'Entre no PCM.'},401);
  const sessao=createClient(url,env('SUPABASE_ANON_KEY'),{auth,global:{headers:{Authorization:autorizacao}}});
  const usuario=await sessao.auth.getUser(autorizacao.slice(7));
  if(!usuario.data.user||usuario.error)return json({erro:'Sessão inválida.'},401);
  if((await sessao.rpc('fin_tenho_acesso')).data!==true)return json({erro:'Acesso restrito à gestão financeira.'},403);
  const texto=await req.text();
  if(texto.length>8192)return json({erro:'Dados da solicitação excedem o limite.'},413);
  return json(await processar(JSON.parse(texto),usuario.data.user.id));
 }catch(e){return json({erro:e instanceof FiscalErro||e instanceof TlsErro?e.message:'Operação fiscal interrompida. Atualize a medição e consulte a situação antes de repetir.'},400)}
});
