import { createHash } from 'node:crypto';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.89.0';
import { montarDps, FiscalErro, type Fiscal } from './dps.ts';

type Env=(key:string)=>string;
type Pedido={acao?:string;id?:string;campos?:Fiscal;numero?:string;pdf?:string;xml?:string;confirmar?:string;versao?:string};
const falha='Não foi possível salvar a nota. Atualize a medição antes de continuar.';
const pdfValido=(p:unknown)=>typeof p==='string'&&p.startsWith('JVBERi')&&p.length<=7000000&&/^[a-zA-Z0-9+/]+=*$/.test(p);
const xmlValido=(x:unknown)=>typeof x==='string'&&x.length<=2000000&&/^\s*</.test(x)&&!/<!(DOCTYPE|ENTITY)/i.test(x);
const identificador=(v:unknown)=>typeof v==='string'&&/^[\w./-]{1,70}$/.test(v);

// POST é único. Depois de timeout ou resposta incompleta, consultar a mesma chave por GET.
export async function provedor(env:Env,k:string,dps:string,consultar:boolean,pedir:typeof fetch=fetch){
 const url=env('NFSE_URL').replace(/\/$/,'');
 const r=await pedir(url+'/nfse'+(consultar?'/'+encodeURIComponent(k):''),{
  method:consultar?'GET':'POST',redirect:'error',signal:AbortSignal.timeout(22000),
  headers:{Authorization:'Bearer '+env('NFSE_TOKEN'),'Content-Type':'application/json','Idempotency-Key':k},
  body:consultar?undefined:JSON.stringify({referencia:k,dpsXml:dps,versao:'1.02'})
 });
 if(!r.ok)throw new FiscalErro('Provedor fiscal HTTP '+r.status+'. Consulte a medição antes de qualquer reenvio.');
 const a=await r.json();
 if(a.referencia!==k||!identificador(a.protocolo))throw new FiscalErro('Protocolo ou referência inválida. Consulte o provedor.');
 if(a.estado==='pendente'||a.estado==='rejeitada')return {estado:a.estado,protocolo:a.protocolo};
 if(a.estado!=='autorizada'||!identificador(a.numero)||!xmlValido(a.xml)||!pdfValido(a.pdfBase64))throw new FiscalErro('Retorno fiscal incompleto. Consulte o protocolo.');
 return {estado:'autorizada',numero:a.numero,protocolo:a.protocolo,xml:a.xml,pdf:a.pdfBase64};
}

type RecuperarDocumento=typeof import('./nacional.ts').recuperarDocumentoTeste;
const recuperarNacional:RecuperarDocumento=async(dps,env)=>(await import('./nacional.ts')).recuperarDocumentoTeste(dps,env);
export async function nfse(db:SupabaseClient,p:Pedido,env:Env,recuperarDocumento:RecuperarDocumento=recuperarNacional){
 const k=p.id;
 if(!k||!/^([\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})$/i.test(k))throw new FiscalErro('Medição inválida.');
 const modoTeste=env('NFSE_HOMOLOGAR')==='sim';
 if(modoTeste&&env('NFSE_ATIVAR')==='sim')throw new FiscalErro('Separe os ambientes fiscais.');
 const config:Partial<Fiscal>=JSON.parse(env(modoTeste?'NFSE_CONFIG_TESTE':'NFSE_CONFIG')||'{}');
 const ativo=!!(env('NFSE_ATIVAR')==='sim'&&/^https:\/\//.test(env('NFSE_URL'))&&env('NFSE_TOKEN')&&config.cnpj&&config.serie&&config.municipio&&config.codigo&&config.regime&&config.simples&&config.retencao);
 const {data:itens,error}=await db.from('pcm_charges').select('day,cents,description,client_id,document_type,title_id').eq('batch',k).order('visit_id').limit(1000);
 if(error||!itens?.length||itens.length>=1000||itens.some(i=>i.title_id||!i.document_type.includes('NF')||i.client_id!==itens[0].client_id))throw new FiscalErro('Confira a medição de NF pendente.');
 const tabela=()=>db.from('pcm_nfse');
 const atual=async()=>{
  const {data,error}=await tabela().select('sequencia,estado,dps,numero,protocolo,ambiente,atualizado_em').eq('batch',k).maybeSingle();
  if(error)throw new FiscalErro(falha);
  return data;
 };
 let nota=await atual();
 const teste=!ativo&&env('NFSE_ATIVAR')!=='sim'&&env('NFSE_HOMOLOGAR')==='sim'&&!!env('NFSE_A1_KEY_PEM')&&!!env('NFSE_A1_CERT_PEM')&&!!env('NFSE_CNPJ_TESTE');
 const docsTeste=()=>db.from('pcm_nfse_documentos_teste');
 const camposTeste='chave,numero,id_dps,sha256,certificado_sha256,versao_xsd,validado_em';
 let documentoTeste:null|Record<string,unknown>=null;
 if(modoTeste&&nota?.ambiente==='2'){
  const {data,error}=await docsTeste().select(camposTeste).eq('batch',k).maybeSingle();
  if(error)throw new FiscalErro('Repositório de homologação indisponível. Confira a migração 070.');
  documentoTeste=data;
 }
 const mostrar=()=>({ativo,teste,nota,documentoTeste,config:Object.fromEntries(['cnpj','im','serie','municipio','codigo','regime','simples','retencao','apuracao','aliquota','prestacao','totalSN'].map(c=>[c,config[c as keyof Fiscal]||'']))});
 // Nunca grava a nota de homologação em pcm_nfse.numero/xml ou conclui a cobrança.
 if(p.acao==='nfse_recuperar_teste'||p.acao==='nfse_baixar_teste'){
  if(!modoTeste||!nota?.dps||nota.ambiente!=='2'||!['enviando','pendente'].includes(nota.estado)||p.confirmar!==k||p.versao!==nota.atualizado_em)
   throw new FiscalErro('Atualize e confirme a DPS de homologação.');
  if(p.acao==='nfse_recuperar_teste'&&!documentoTeste){
   if(!teste)throw new FiscalErro('Homologação desabilitada.');
   const doc=await recuperarDocumento(nota.dps,env);
   // Reserva/registro permanece no ambiente 2; gravação única sem sobrescrever evidência.
   const vigente=await atual();
   if(vigente?.ambiente!=='2'||vigente.dps!==nota.dps||vigente.atualizado_em!==nota.atualizado_em)
    throw new FiscalErro('A DPS mudou durante a consulta. Atualize a medição.');
   const {error}=await docsTeste().insert({batch:k,id_dps:doc.idDps,chave:doc.chave,numero:doc.numero,xml:doc.xml,sha256:doc.sha256,certificado_sha256:doc.fingerprint,versao_xsd:doc.versaoXsd,pacote_xsd_sha256:doc.hashPacoteXsd});
   if(error&&error.code!=='23505')throw new FiscalErro('XML validado, mas não foi possível persistir a evidência.');
   const {data,error:leitura}=await docsTeste().select(camposTeste).eq('batch',k).maybeSingle();
   if(leitura||!data||data.chave!==doc.chave||data.sha256!==doc.sha256)
    throw new FiscalErro('Conflito no registro fiscal de homologação. Não altere a DPS.');
   documentoTeste=data;
  }
  if(!documentoTeste)throw new FiscalErro('XML de homologação ainda não validado.');
  const resultado='XML de homologação validado e armazenado. Sem validade fiscal.';
  if(p.acao==='nfse_recuperar_teste')return {...mostrar(),resultado};
  const {data,error}=await docsTeste().select('xml,sha256').eq('batch',k).single();
  if(error||!data||data.sha256!==documentoTeste.sha256||createHash('sha256').update(data.xml,'utf8').digest('hex')!==data.sha256)throw new FiscalErro('Documento de homologação indisponível.');
  return {...mostrar(),xmlTeste:data.xml,resultado};
 }
 const consultarTeste=p.acao==='nfse_consultar_teste';
 if(p.acao==='nfse_homologar'||consultarTeste){
  if(!teste||!nota?.dps||nota.ambiente!=='2'||!(consultarTeste?['rascunho','enviando','pendente'].includes(nota.estado):nota.estado==='rascunho')||p.confirmar!==k||p.versao!==nota.atualizado_em)
   throw new FiscalErro('Atualize e confirme a DPS de teste. Se já enviada, somente consulte.');
  const {homologar}=await import('./nacional.ts');
  const reservada=nota;
  const resultado=await homologar(reservada.dps,env,consultarTeste,async()=>{
   // Reserva persistente antes do POST; uma única chamada vence a atualização condicional.
   const {data,error}=await tabela().update({estado:'enviando',atualizado_em:new Date().toISOString()})
    .eq('batch',k).eq('ambiente','2').eq('estado','rascunho').eq('atualizado_em',reservada.atualizado_em).select('batch').single();
   if(error||!data)throw new FiscalErro('DPS já reservada ou alterada. Atualize e consulte, sem reenviar.');
   nota=await atual();
   if(!nota?.dps||nota.dps!==reservada.dps||nota.ambiente!=='2'||nota.estado!=='enviando')throw new FiscalErro(falha);
  });
  if(consultarTeste&&nota.estado==='rascunho'&&resultado.startsWith('NFS-e localizada em homologação.')){
   // Uma chave localizada por GET já corresponde a uma emissão; impedir novo POST.
   const {data,error}=await tabela().update({estado:'pendente',atualizado_em:new Date().toISOString()})
    .eq('batch',k).eq('ambiente','2').eq('estado','rascunho').eq('atualizado_em',nota.atualizado_em).select('batch').single();
   if(error||!data)throw new FiscalErro('Atualize a medição, há uma NFS-e de teste localizada. Não reenvie.');
   nota=await atual();
  }
  return {...mostrar(),resultado};
 }
 if(p.acao==='nfse_status')return mostrar();
 if(!nota){
  if(!['nfse_preparar','nfse_externa'].includes(p.acao||''))throw new FiscalErro('Prepare a DPS.');
  const {error}=await tabela().insert({batch:k,estado:'rascunho'});
  if(error)throw new FiscalErro(falha);
  nota=await atual();
 }
 if(!nota)throw new FiscalErro(falha);
 const salvar=async(patch:Record<string,unknown>)=>{
  const {error,data}=await tabela().update({...patch,atualizado_em:new Date().toISOString()}).eq('batch',k).eq('estado',nota!.estado).eq('atualizado_em',nota!.atualizado_em).select('batch').single();
  if(error||!data)throw new FiscalErro(falha);
  nota=await atual();
 };
 const livre=['rascunho','rejeitada'].includes(nota.estado)&&!documentoTeste;
 if(p.acao==='nfse_externa'&&livre){
  if(!identificador(p.numero)||(p.pdf&&!pdfValido(p.pdf))||(p.xml&&!xmlValido(p.xml)))throw new FiscalErro('Confira número, PDF (até 5 MB) e XML da nota.');
  await salvar({estado:'externa',numero:p.numero,xml:p.xml||null,pdf:p.pdf||null,protocolo:null});
 }else if(p.acao==='nfse_preparar'&&livre){
  const {data:cliente}=await db.from('clients').select('name,tax_document').eq('id',itens[0].client_id).single();
  if(!cliente)throw new FiscalErro('Cliente indisponível.');
  const campos={...p.campos,...config,totalSN:modoTeste?config.totalSN||'':''} as Fiscal;
  if(Object.values(campos).some(v=>typeof v!=='string'))throw new FiscalErro('Campos fiscais inválidos.');
  const ambiente=ativo?'1':'2';
  const emissao=new Date(Date.now()-10800000).toISOString().slice(0,19)+'-03:00';
  const dps=montarDps(campos,{documento:cliente.tax_document,nome:cliente.name,itens},String(nota.sequencia),emissao,ambiente);
  await salvar({dps,estado:'rascunho',ambiente,protocolo:null});
 }else{
  const consultar=p.acao==='nfse_consultar'&&['enviando','pendente'].includes(nota.estado);
  if(!ativo||!nota.dps||nota.ambiente!=='1')throw new FiscalErro('Configure o provedor fiscal e prepare a DPS de produção.');
  if(!consultar){
   if(p.acao!=='nfse_emitir'||nota.estado!=='rascunho'||p.confirmar!==k||p.versao!==nota.atualizado_em)throw new FiscalErro('Atualize e confirme a DPS antes de emitir.');
   await salvar({estado:'enviando'});
  }
  const resposta=await provedor(env,k,nota!.dps,consultar);
  await salvar(resposta);
 }
 return mostrar();
}


