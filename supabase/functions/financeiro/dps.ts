import { documentoValido, limparDocumento } from './dominio/boleto.ts';

export type Fiscal = {
 cnpj:string; im?:string; municipio:string; serie:string; simples:string; regime:string;
 codigo:string; retencao:string; prestacao:string; competencia:string; aliquota?:string; apuracao?:string; totalSN?:string;
};
export type Medicao = { documento:string; nome:string; itens:{description:string;day:string;cents:number}[] };
export class FiscalErro extends Error {}
const texto=(s:string)=>s.replace(/[\u0000-\u001f]+/g,' ').trim().replace(/\s+/g,' ');
const xml=(s:string)=>texto(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function montarDps(f:Fiscal,m:Medicao,n:string,emissao:string,ambiente:'1'|'2'){
 const doc=limparDocumento(m.documento||''),prest=limparDocumento(f.cnpj||'');
 if(!documentoValido(doc)||!texto(m.nome)||texto(m.nome).length>150)throw new FiscalErro('Confira nome e CPF/CNPJ do cliente no cadastro.');
 if(prest.length!==14||!documentoValido(prest)||!/^\d{7}$/.test(f.municipio)||!/^\d{7}$/.test(f.prestacao)||
 !/^(?:\d{1,4}|[0-8]\d{4})$/.test(f.serie)||!/^\d{6}$/.test(f.codigo)||!/^\d{4}-\d\d-\d\d$/.test(f.competencia)||
 !/^[123]$/.test(f.simples)||!/^[0-6]$/.test(f.regime)||!/^[123]$/.test(f.retencao)||!/^[1-9]\d{0,14}$/.test(n)||
 (f.im&&!/^[a-zA-Z0-9]{1,15}$/.test(f.im))||(f.simples==='3'&&!/^[123]$/.test(f.apuracao||''))||
 (f.aliquota&&(!/^\d{1,2}\.\d{2}$/.test(f.aliquota)||+f.aliquota>5||+f.aliquota<=0)))
 throw new FiscalErro('Confira os dados fiscais, município IBGE, tributação, competência e série.');
 if(f.totalSN&&(!/^\d{1,2}\.\d{2}$/.test(f.totalSN)||f.simples!=='3'))throw new FiscalErro('Confira o percentual total do Simples.');
 const tributos=f.totalSN?'<pTotTribSN>'+f.totalSN+'</pTotTribSN>':'<indTotTrib>0</indTotTrib>';
 const id='DPS'+f.municipio+'2'+prest+f.serie.padStart(5,'0')+n.padStart(15,'0');
 const total=m.itens.reduce((s,i)=>s+Number(i.cents),0);
 const descricao=m.itens.map(i=>i.day.split('-').reverse().join('/')+' '+texto(i.description)).join(' | ');
 if(!Number.isSafeInteger(total)||total<=0||descricao.length>2000)throw new FiscalErro('Confira valor e descrição da medição (até 2.000 caracteres).');
 const tag=doc.length===11?'CPF':'CNPJ';
 const reg='<opSimpNac>'+f.simples+'</opSimpNac>'+(f.simples==='3'?'<regApTribSN>'+f.apuracao+'</regApTribSN>':'')+'<regEspTrib>'+f.regime+'</regEspTrib>';
 return '<?xml version="1.0" encoding="UTF-8"?>'+
 '<DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02"><infDPS Id="'+id+'">'+
 '<tpAmb>'+ambiente+'</tpAmb><dhEmi>'+emissao+'</dhEmi><verAplic>MovePCM1.0</verAplic><serie>'+f.serie+'</serie><nDPS>'+n+'</nDPS>'+
 '<dCompet>'+f.competencia+'</dCompet><tpEmit>1</tpEmit><finNFSe>0</finNFSe><cLocEmi>'+f.municipio+'</cLocEmi>'+
 '<prest><CNPJ>'+prest+'</CNPJ>'+(f.im?'<IM>'+xml(f.im)+'</IM>':'')+'<regTrib>'+reg+'</regTrib></prest>'+
 '<toma><'+tag+'>'+doc+'</'+tag+'><xNome>'+xml(m.nome)+'</xNome></toma><indDest>0</indDest>'+
 '<serv><locPrest><cLocPrestacao>'+f.prestacao+'</cLocPrestacao></locPrest><cServ><cTribNac>'+f.codigo+'</cTribNac><xDescServ>'+xml(descricao)+'</xDescServ></cServ></serv>'+
 '<valores><vServPrest><vServ>'+(total/100).toFixed(2)+'</vServ></vServPrest><trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>'+f.retencao+'</tpRetISSQN>'+
 (f.aliquota?'<pAliq>'+f.aliquota+'</pAliq>':'')+'</tribMun><totTrib>'+tributos+'</totTrib></trib></valores></infDPS></DPS>';
}

