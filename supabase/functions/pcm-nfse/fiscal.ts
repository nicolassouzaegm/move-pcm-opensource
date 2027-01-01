import {FiscalErro, montarDps, type Medicao, type Fiscal} from '../financeiro/dps.ts';

export const CNPJ='11222333000181', IBGE='3127701', SERIE='10001';
export const agoraBR=()=>new Date(Date.now()-10800000).toISOString().slice(0,19)+'-03:00';
export const chaveValida=(s:unknown):s is string=>typeof s==='string'&&/^[0-9]{9}[0-9A-Z]{14}[0-9]{22}[0-9A-Z]{4}[0-9]$/.test(s)&&s.slice(0,7)===IBGE&&s.slice(8,23)==='2'+CNPJ;
export const identificador=(n:number)=>'DPS'+IBGE+'2'+CNPJ+SERIE+String(n).padStart(15,'0');
export function idConsulta(id:string){
 if(!/^DPS[0-9]{42}$/.test(id)||!id.startsWith('DPS'+IBGE+'2'+CNPJ+SERIE))throw new FiscalErro('Identificador da DPS inválido.');
 return id.slice(3);
}
export function criarDps(f:Partial<Fiscal>,medicao:Medicao,n:number,emissao=agoraBR()){
 const competencia=f.competencia||'';
 const data=new Date(competencia+'T00:00:00Z');
 if(!Number.isFinite(data.getTime())||data.toISOString().slice(0,10)!==competencia||competencia>emissao.slice(0,10))throw new FiscalErro('Confira a data de competência.');
 if(!f.totalSN||!f.codigo||!f.retencao||!f.prestacao||![f.codigo,f.totalSN,f.prestacao,f.retencao,competencia,f.aliquota??'',f.im??''].every(x=>typeof x==='string'))
  throw new FiscalErro('Revise os campos fiscais da medição.');
 const config:Fiscal={cnpj:CNPJ,municipio:IBGE,serie:SERIE,simples:'3',regime:'0',apuracao:'1',competencia,
  codigo:f.codigo,retencao:f.retencao,prestacao:f.prestacao,totalSN:f.totalSN,aliquota:f.aliquota||'',im:f.im||''};
 const xml=montarDps(config,medicao,String(n),emissao,'1');
 if(!xml.includes('Id="'+identificador(n)+'"')||/[^\x20-\xff]/.test(xml))throw new FiscalErro('Confira a numeração e remova caracteres especiais da descrição e do nome do cliente.');
 return xml;
}
// DPS fictícia de R$ 1,00, sem tomador, somente para produção restrita (tpAmb 2). Não é gravada e não usa a numeração real.
export function criarDpsTeste(f:Partial<Fiscal>,agora=Date.now()){
 const emissao=new Date(agora-10800000).toISOString().slice(0,19)+'-03:00',dia=emissao.slice(0,10);
 const config={cnpj:CNPJ,municipio:IBGE,serie:SERIE,simples:'3',regime:'0',apuracao:'1',competencia:dia,codigo:f.codigo||'',retencao:f.retencao||'1',
  prestacao:f.prestacao||IBGE,totalSN:f.totalSN||'',aliquota:f.aliquota||'',im:f.im||''};
 if(!Object.values(config).every(x=>typeof x==='string')||!config.totalSN)throw new FiscalErro('Informe o código de tributação e o percentual do Simples.');
 return montarDps(config,{nome:'TESTE',documento:'52998224725',itens:[{day:dia,description:'TESTE SEM VALOR FISCAL',cents:100}]},String(agora),emissao,'2').replace(/<toma>.*?<\/toma>/,'');
}
export function pedidoCancelamento(chave:string,codigo:string,motivo:string,hora=agoraBR(),ambiente='1'){
 if(!chaveValida(chave)||!['1','2','9'].includes(codigo)||typeof motivo!=='string'||!/^[\x20-\xff]{15,255}$/.test(motivo.trim()))
   throw new FiscalErro('Selecione o motivo e justifique em 15 a 255 caracteres.');
 const texto=motivo.trim().replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 return '<?xml version="1.0" encoding="UTF-8"?><pedRegEvento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02">'+
 '<infPedReg Id="PRE'+chave+'101101"><tpAmb>'+ambiente+'</tpAmb><verAplic>MovePCM1.0</verAplic><dhEvento>'+hora+'</dhEvento><CNPJAutor>'+CNPJ+'</CNPJAutor>'+
 '<chNFSe>'+chave+'</chNFSe><e101101><xDesc>Cancelamento de NFS-e</xDesc><cMotivo>'+codigo+'</cMotivo><xMotivo>'+texto+'</xMotivo></e101101></infPedReg></pedRegEvento>';
}

type Json=Record<string,unknown>;
// Só o formato e o emitente. Quem prova o vínculo com a DPS e o ambiente é o XML autorizado, em conferirNota.
export function lerChave(a:Json){
 const chave=String(a.chaveAcesso??a.chaveAcessoNFSe??a.chNFSe??'').trim().replace(/^NFS/,'');
 return chaveValida(chave)?chave:null;
}
export type Resposta={http:number,dados:Json};
export type Transporte=(rota:string,envio?:Record<string,string>)=>Promise<Resposta>;
export function rejeicao(r:Resposta){
 if(r.http!==400||!Array.isArray(r.dados.erros))return '';
 const e=r.dados.erros[0],codigo=String(e?.codigo??e?.Codigo??'').toUpperCase();
 if(!/^E[0-9]{4,6}$/.test(codigo))return '';
 const msg=String(e.descricao??e.Descricao??'').replace(/[\r\n]/g,' ').slice(0,380);
 return codigo+' '+msg;
}
// 404 com código fiscal é a SEFIN dizendo que não há nota para esta DPS. Um 404 sem ele pode ser só rota ou proxy.
export function semNota(r:Resposta){
 if(r.http!==404)return false;
 const e=(r.dados.erro??(Array.isArray(r.dados.erros)?r.dados.erros[0]:null)) as Json|null;
 return String(e?.codigo??e?.Codigo??'').toUpperCase()==='E2404';
}
export class SemNota extends FiscalErro{}
// Só a própria transmissão gera este erro. Falha em consulta posterior nunca prova que nada foi enviado.
export class NaoEnviado extends FiscalErro{}
// A ausência de resposta ou uma duplicidade nunca libera um novo POST.
export async function recuperar(id:string,req:Transporte,enviar?:Record<string,string>){
 const rota='dps/'+idConsulta(id);
 let erro='';
 if(enviar){
  const res=await req('nfse',enviar).catch(e=>{
   // A conexão falhou antes do pedido HTTP: nada chegou à SEFIN.
   if(e?.enviado===false)throw new NaoEnviado('Sem conexão com a SEFIN. Nada foi transmitido.');
   return null;
  });
  if(res&&res.http>=200&&res.http<300){
   const chave=lerChave(res.dados);
   if(chave)return {chave,dados:res.dados,erro:''};
  }
  if(res)erro=rejeicao(res);
 }
 const r=await req(rota);
 if(r.http===404&&erro&&!/duplic|já (existe|foi|utilizada)|mesma identificação|j[aá] gerad|anteriormente|E0014/i.test(erro))return {chave:null,dados:{},erro};
 const chave=r.http===200?lerChave(r.dados):null;
 if(!enviar&&semNota(r))throw new SemNota('A SEFIN não localizou nota para esta DPS.');
 if(!chave)throw new FiscalErro('Consulte a mesma DPS. Não reenvie. '+erro);
 return {chave,dados:r.dados,erro:''};
}
