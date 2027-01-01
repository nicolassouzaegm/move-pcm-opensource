import type {Content} from 'pdfmake/interfaces';
import {prepararPdf,papelTimbrado} from './osPdf';
import {AVISO,documento,type Apr} from './domain/apr.mjs';

const verde='#006835',cinza='#5c6a60';
const secao=(text:string):Content=>({text,fontSize:12.5,bold:true,color:verde,margin:[0,12,0,5],headlineLevel:85});
const linha=([nome,valor]:string[]):Content=>({text:[{text:nome+': ',color:cinza},valor],margin:[0,1,0,2]});
const tabela=(colunas:string[],corpo:string[][],widths:(number|'*')[]):Content=>({table:{headerRows:1,dontBreakRows:true,widths,body:[colunas.map(text=>({text,bold:true,color:'#fff',fillColor:verde})),...corpo]},layout:'lightHorizontalLines',fontSize:9});
export async function aprPdf(m:Apr,pessoas:{id:string;name:string}[],nome:string):Promise<Blob>{
 const d=documento(m,pessoas),{pdfMake,logo}=await prepararPdf();
 return pdfMake.createPdf({
  ...papelTimbrado(logo,nome,d.permissao?'APR e permissão de trabalho':'APR'),
  content:[
   {text:d.titulo,fontSize:17,bold:true,margin:[0,2,0,3]},{text:AVISO,fontSize:9,bold:true,color:'#9a3412',margin:[0,0,0,8]},
   ...d.dados.map(linha),
   secao('Etapas, perigos e medidas de controle'),tabela(['Nº','Etapa','Perigo e consequência','Medidas de controle'],d.etapas,[18,110,'*','*']),
   ...(d.permissao?[secao('Permissão de trabalho'),...d.permissao.dados.map(linha),
     tabela(['Condição a conferir no local','Sim','Não'],d.permissao.condicoes.map(c=>[c,'',''] ),['*',34,34]),
     {columns:['Assinatura de quem autoriza','Encerramento: data, hora e assinatura'].map(t=>({stack:[{text:'_______________________________'},{text:t,color:cinza,fontSize:9}]})),columnGap:24,margin:[0,34,0,0],unbreakable:true} as Content]:[]),
   secao('Ciência da equipe'),tabela(['Nome','Assinatura'],d.equipe.map(n=>[{text:n,margin:[0,7,0,7]} as unknown as string,'']),['*','*']),
  ],
  pageBreakBefore:node=>!!node.headlineLevel&&node.startPosition.verticalRatio*100>node.headlineLevel
 }).getBlob();
}
