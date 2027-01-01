// Minuta de inspeção: nada de norma, critério ou resultado vem pronto. Só sai o que o inspetor escreveu.
import {zipSync,strToU8} from 'fflate';

export const SITUACOES={nc:'Não conforme',ok:'Conforme',na:'Não se aplica',nv:'Não verificado'};
export const AVISO='MINUTA sem numeração e sem ART. Só tem validade após revisão e assinatura do responsável técnico.';
export const CAMPOS_ITEM=[['local','Sistema ou local'],['descricao','O que foi observado'],['medicao','Valor medido'],['unidade','Unidade'],['instrumento','Instrumento'],['criterio','Critério de aceitação'],['referencia','Referência normativa (conferida)'],['recomendacao','Recomendação'],['prazo','Prazo ou prioridade']];

const t=v=>String(v??'').trim();
export const dataBr=d=>/^\d{4}-\d\d-\d\d$/.test(d??'')?d.split('-').reverse().join('/'):'';

/** O que impede gerar o documento. Lista vazia = pode gerar. */
export function problemas(m){
 const out=[];
 for(const [k,nome] of [['cliente','Informe o cliente.'],['equipamento','Informe o equipamento.'],['inspetor','Informe quem inspecionou.']])if(!t(m[k]))out.push(nome);
 if(!dataBr(m.data))out.push('Informe a data da inspeção.');
 if(!m.itens.length)out.push('Inclua ao menos um item.');
 m.itens.forEach((i,n)=>{
  const nome='Item '+(n+1)+': ';
  if(!SITUACOES[i.situacao])out.push(nome+'escolha a situação.');
  if(!t(i.local))out.push(nome+'informe o sistema ou local.');
  if(i.situacao==='nc'&&!t(i.descricao))out.push(nome+'descreva a não conformidade.');
  if(t(i.medicao)&&(!t(i.unidade)||!t(i.instrumento)))out.push(nome+'medição precisa de unidade e instrumento.');
  if(i.fotos?.some(f=>f.unreadable))out.push(nome+'há foto que não pôde ser lida; remova e adicione de novo.');
 });
 return out;
}

export function contagem(itens){
 const c={nc:0,ok:0,na:0,nv:0};
 for(const i of itens)if(c[i.situacao]!==undefined)c[i.situacao]++;
 return c;
}

export const AVISO_NUMERADA='MINUTA sem ART. Só tem validade após revisão e assinatura do responsável técnico.';
export const numeroDe=r=>'INS-'+r.ano+'-'+String(r.sequencia).padStart(3,'0')+' · revisão '+r.revisao;

/** O que vai para o banco: os textos e a identificação das fotos, nunca as imagens. */
export function conteudo(m){
 const {registro,id,itens,...resto}=m;
 return {...resto,itens:itens.map(({fotos,...i})=>({...i,fotos:(fotos??[]).map(f=>({name:f.name,largura:f.largura,altura:f.altura,tamanho:f.bytes?.byteLength??f.tamanho??0}))}))};
}
/** O número só vale enquanto a minuta continua igual à revisão registrada. */
export const registroValido=m=>m.registro&&m.registro.assinatura===JSON.stringify(conteudo(m))?m.registro:null;

/** Estrutura única que o PDF e o Word desenham, para os dois não divergirem. */
export function documento(m){
 const c=contagem(m.itens),r=registroValido(m);
 const detalhados=m.itens.map((i,n)=>({...i,numero:n+1})).filter(i=>!m.soNaoConformes||i.situacao==='nc');
 return {
  titulo:t(m.titulo)||'Relatório de inspeção',
  aviso:r?AVISO_NUMERADA:AVISO,
  dados:[['Número',r?numeroDe(r):''],['Cliente',t(m.cliente)],['Endereço',t(m.endereco)],['Equipamento',t(m.equipamento)],['Data da inspeção',dataBr(m.data)],['Inspecionado por',t(m.inspetor)],['Objetivo e escopo',t(m.objetivo)]].filter(x=>x[1]),
  resumo:m.itens.length+(m.itens.length===1?' item registrado: ':' itens registrados: ')+Object.entries(SITUACOES).filter(([k])=>c[k]).map(([k,v])=>c[k]+' '+v.toLowerCase()).join(', ')+'.',
  secao:m.soNaoConformes?'Não conformidades':'Itens registrados',
  vazio:detalhados.length?'':'Nenhuma não conformidade registrada nos itens desta minuta.',
  itens:detalhados.map(i=>({
   titulo:i.numero+'. '+t(i.local)+' — '+SITUACOES[i.situacao],
   campos:CAMPOS_ITEM.slice(1).filter(([k])=>k!=='unidade'&&t(i[k])).map(([k,nome])=>[nome,k==='medicao'?t(i.medicao)+' '+t(i.unidade):t(i[k])]),
   fotos:(i.fotos??[]).filter(f=>!f.unreadable)
  })),
  conclusao:t(m.conclusao)
 };
}

const xml=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function paragrafo(texto,{negrito=false,tamanho=21,cor='1D2620',depois=80,manter=false}={}){
 const rpr='<w:rPr>'+(negrito?'<w:b/>':'')+'<w:color w:val="'+cor+'"/><w:sz w:val="'+tamanho+'"/></w:rPr>';
 const corpo=String(texto).split('\n').map((l,n)=>(n?'<w:br/>':'')+'<w:t xml:space="preserve">'+xml(l)+'</w:t>').join('');
 return '<w:p><w:pPr>'+(manter?'<w:keepNext/>':'')+'<w:spacing w:after="'+depois+'"/></w:pPr><w:r>'+rpr+corpo+'</w:r></w:p>';
}
const EMU_LARGURA=2880000,EMU_ALTURA=2880000;
function imagem(rid,n,largura,altura){
 const e=Math.min(EMU_LARGURA/(largura||1),EMU_ALTURA/(altura||1)),cx=Math.round((largura||1)*e),cy=Math.round((altura||1)*e);
 return '<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+n+'" name="Foto '+n+'"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+n+'" name="foto'+n+'.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="'+rid+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
}

/** Word editável. As fotos entram como JPEG (a tela já converte ao adicionar). */
export function docx(m,empresa){
 const d=documento(m),midia={},rels=[];let n=0;
 const verde='006835',cinza='5C6A60';
 let corpo=paragrafo(empresa.name,{negrito:true,tamanho:30,cor:verde,depois:20})
  +paragrafo('CNPJ '+empresa.cnpj+' · CREA '+empresa.crea+'\n'+empresa.address+'\n'+empresa.phone+' · '+empresa.email,{tamanho:16,cor:cinza,depois:200})
  +paragrafo(d.titulo,{negrito:true,tamanho:36,depois:60})+paragrafo(d.aviso,{negrito:true,tamanho:18,cor:'9A3412',depois:160})
  +d.dados.map(([k,v])=>paragrafo(k+': '+v)).join('')
  +paragrafo('Resumo',{negrito:true,tamanho:26,cor:verde,manter:true})+paragrafo(d.resumo)
  +paragrafo(d.secao,{negrito:true,tamanho:26,cor:verde,manter:true})+(d.vazio?paragrafo(d.vazio):'');
 for(const i of d.itens){
  corpo+=paragrafo(i.titulo,{negrito:true,manter:true})+i.campos.map(([k,v])=>paragrafo(k+': '+v)).join('');
  for(const f of i.fotos){
   n++;midia['word/media/foto'+n+'.jpg']=[new Uint8Array(f.bytes),{level:0}];
   rels.push('<Relationship Id="rId'+n+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/foto'+n+'.jpg"/>');
   corpo+=imagem('rId'+n,n,f.largura,f.altura);
  }
 }
 if(d.conclusao)corpo+=paragrafo('Conclusão',{negrito:true,tamanho:26,cor:verde,manter:true})+paragrafo(d.conclusao);
 corpo+=paragrafo('\n\n________________________________________\nResponsável técnico (assinatura e registro no CREA)',{cor:cinza});
 const ns='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
 const cab='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 return zipSync({
  '[Content_Types].xml':strToU8(cab+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
  '_rels/.rels':strToU8(cab+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
  'word/_rels/document.xml.rels':strToU8(cab+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rels.join('')+'</Relationships>'),
  'word/document.xml':strToU8(cab+'<w:document '+ns+'><w:body>'+corpo+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1021" w:bottom="1134" w:left="1021"/></w:sectPr></w:body></w:document>'),
  ...midia
 });
}
