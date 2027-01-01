import type {Content,ContentTable,CustomTableLayout,TableCell} from 'pdfmake/interfaces';
import {company} from './OsSheet';

// Gera o PDF a partir da própria folha da OS na tela (OsSheet), para os dois nunca divergirem.
const green='#006835',ink='#1d2620',grey='#5c6a60',line='#d8e1da';
const side=51,width=595.28-side*2,gap=17;
const rule=(color:string,size:number):Content=>({canvas:[{type:'line',x1:0,y1:0,x2:width,y2:0,lineWidth:size,lineColor:color}]});
const cells:CustomTableLayout={hLineWidth:()=>.7,vLineWidth:()=>0,hLineColor:()=>line,paddingLeft:()=>0,paddingRight:()=>0,paddingTop:()=>5,paddingBottom:()=>5};
const list:CustomTableLayout={hLineWidth:i=>i>1?.7:0,vLineWidth:()=>0,hLineColor:()=>line,paddingLeft:()=>7,paddingRight:()=>7,paddingTop:()=>5,paddingBottom:()=>5};

// As fotos vêm do celular em tamanho cheio: reduzir mantém o arquivo leve para enviar.
function picture(img:HTMLImageElement,signature:boolean){
 const scale=Math.min(1,1400/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
 const draw=canvas.getContext('2d');if(!draw)throw Error('Não foi possível preparar as imagens do PDF.');
 draw.fillStyle='#fff';draw.fillRect(0,0,canvas.width,canvas.height);draw.drawImage(img,0,0,canvas.width,canvas.height);
 return signature?canvas.toDataURL('image/png'):canvas.toDataURL('image/jpeg',.85);
}
const small=(text:string,extra:object={}):Content=>({text,fontSize:8.5,color:grey,...extra});

function field(el:Element,inGrid:boolean):Content{
 return {stack:[small(el.children[0]?.textContent??'',{headlineLevel:95}),{text:el.children[1]?.textContent??''}],margin:inGrid?0:[0,3,0,4]};
}
function grid(el:Element,columns:number,items:Element[],render:(x:Element)=>Content):Content[]{
 if(!items.length)return [];
 const col=(width-gap*(columns-1))/columns,body:TableCell[][]=[];
 for(let i=0;i<items.length;i+=columns){
  const row:TableCell[]=[];
  for(let c=0;c<columns;c++){
   if(c)row.push({text:'',border:[false,false,false,false]});
   const item=items[i+c];row.push(item?{stack:[render(item)],border:[false,i===0,false,true]}:{text:'',border:[false,false,false,false]});
  }
  body.push(row);
 }
 const widths=Array.from({length:columns*2-1},(_,i)=>i%2?gap:col);
 return [{table:{widths,body,dontBreakRows:true},layout:el.classList.contains('os-photos')?{...cells,hLineWidth:()=>0,paddingTop:()=>0,paddingBottom:()=>0}:cells,margin:[0,0,0,8]} as ContentTable];
}
// Texto solto e <small> dentro da mesma célula viram linhas separadas.
function lines(el:Element):Content[]{
 const out:Content[]=[];let text='';
 const flush=()=>{if(text.trim())out.push({text:text.trim()});text=''};
 el.childNodes.forEach(n=>{if(n instanceof Element&&n.tagName==='SMALL'){flush();out.push(small(n.textContent??''))}else text+=n.textContent??''});
 flush();return out;
}
function table(el:HTMLTableElement):Content{
 const rows=[...el.rows],columns=rows[0].cells.length,first=columns===3?.5:.62,rest=(1-first)/(columns-1);
 const usable=width-14*columns;
 return {table:{headerRows:1,keepWithHeaderRows:1,dontBreakRows:true,widths:Array.from({length:columns},(_,i)=>usable*(i?rest:first)),
  body:rows.map((r,i)=>[...r.cells].map((c):TableCell=>i?{stack:lines(c),fontSize:9.5}:{text:c.textContent??'',bold:true,fontSize:9,color:'#fff',fillColor:green}))},layout:list,margin:[0,2,0,6]};
}
function signature(el:Element):Content{
 return {stack:[...el.children].flatMap((c):Content[]=>c instanceof HTMLImageElement?[{image:picture(c,true),fit:[(width-gap)/2,79],margin:[0,3,0,3]}]:c.classList.contains('os-field')?[field(c,false)]:c.tagName==='SMALL'?[small(c.textContent??'')]:[{text:c.textContent??'',margin:[0,2,0,2]}])};
}
function photo(el:Element):Content{
 const img=el.querySelector('img');
 return {stack:[...(img?[{image:picture(img,false),fit:[(width-gap)/2,269] as [number,number]}]:[]),small(el.querySelector('figcaption')?.textContent??'',{fontSize:8,margin:[0,3,0,6]})]};
}
function blocks(root:Element):Content[]{
 let section=0;
 // headlineLevel guarda até que altura da folha (em %) o item pode começar sem ficar sozinho no pé da página.
 const walk=(el:Element):Content[]=>{
  const is=(name:string)=>el.classList.contains(name);
  if(el.tagName==='SECTION')return [...el.children].flatMap(walk);
  if(el.tagName==='H1')return [{text:el.textContent??'',fontSize:20,bold:true,lineHeight:1,margin:[0,2,0,3]}];
  if(el.tagName==='H2'){
   section++;const next=el.nextElementSibling,heavy=next?.classList.contains('os-photos')?55:next?.nextElementSibling?.querySelector('.os-sign')?72:86;
   return [{text:[{text:String(section).padStart(2,'0')+'  ',color:green},el.textContent??''],fontSize:14,bold:true,margin:[0,13,0,6],headlineLevel:heavy}];
  }
  if(is('os-field'))return [field(el,false)];
  if(is('os-photos'))return grid(el,2,[...el.children],photo);
  if(is('os-grid'))return grid(el,is('os-three')?3:2,[...el.children],x=>x.classList.contains('os-sign')?signature(x):field(x,true));
  if(is('os-sign'))return [{stack:[signature(el)],unbreakable:true,margin:[0,4,0,4]}];
  if(el instanceof HTMLTableElement)return [table(el)];
  if(is('os-kicker'))return [{text:el.textContent??'',color:green,bold:true,fontSize:9.5}];
  if(is('os-status'))return [small(el.textContent??'',{fontSize:9,margin:[0,0,0,8]})];
  if(is('os-note')||el.tagName==='SMALL')return [small(el.textContent??'',{margin:[0,2,0,6]})];
  return el.textContent?.trim()?[{text:el.textContent,margin:[0,2,0,4]}]:[];
 };
 return [...root.children].flatMap(walk);
}
async function download(path:string){const r=await fetch(path);if(!r.ok)throw Error('Não foi possível montar o PDF. Verifique a internet e tente de novo.');return r}
async function font(path:string){
 const bytes=new Uint8Array(await (await download(path)).arrayBuffer());let text='';
 for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(text);
}

// Timbrado comum da OS e da minuta de inspeção.
export async function prepararPdf(){
 const [{default:pdfMake},regular,semibold,logo]=await Promise.all([import('pdfmake/build/pdfmake'),font('/propostas/fontes/barlow-regular.ttf'),font('/propostas/fontes/barlow-semibold.ttf'),download('/logo-move.svg').then(r=>r.text())]);
 pdfMake.addVirtualFileSystem({'barlow-regular.ttf':regular,'barlow-semibold.ttf':semibold});
 pdfMake.addFonts({Barlow:{normal:'barlow-regular.ttf',bold:'barlow-semibold.ttf',italics:'barlow-regular.ttf',bolditalics:'barlow-semibold.ttf'}});
 return {pdfMake,logo};
}
export function papelTimbrado(logo:string,name:string,note:string){
 return {
  pageSize:'A4' as const,pageMargins:[side,88,side,66] as [number,number,number,number],info:{title:name,author:company.name},
  defaultStyle:{font:'Barlow',fontSize:10.5,color:ink,lineHeight:1.12},
  header:{margin:[side,28,side,0] as [number,number,number,number],stack:[{columns:[{svg:logo,fit:[162,31] as [number,number]},{text:'CNPJ '+company.cnpj+'\nCREA '+company.crea,alignment:'right' as const,fontSize:8.5,color:grey,margin:[0,4,0,0] as [number,number,number,number]}]},{...rule(green,1.7) as object,margin:[0,8,0,0]} as Content]},
  footer:(page:number,pages:number):Content=>({margin:[side,8,side,0],stack:[rule('#c9d5cc',.7),{margin:[0,6,0,0],fontSize:8.5,color:grey,columns:[{width:'*',text:[{text:company.phone,bold:true,color:green},' · '+company.email+' · '+company.site+'\n'+company.address]},{width:'auto',alignment:'right',text:note+'\nPágina '+page+' de '+pages}]}]})
 };
}
export async function osPdfFile(sheet:HTMLElement,name:string){
 const body=sheet.querySelector('.os-sheet>tbody>tr>td'),note=sheet.querySelector('.os-foot>div:last-child')?.textContent??'';
 if(!body)throw Error('A OS ainda não terminou de carregar.');
 const {pdfMake,logo}=await prepararPdf();
 const blob=await pdfMake.createPdf({
  ...papelTimbrado(logo,name,note),
  content:blocks(body),
  pageBreakBefore:node=>!!node.headlineLevel&&node.startPosition.verticalRatio*100>node.headlineLevel
 }).getBlob();
 return new File([blob],name+'.pdf',{type:'application/pdf'});
}
export async function saveOsPdf(sheet:HTMLElement,name:string){
 const file=await osPdfFile(sheet,name),url=URL.createObjectURL(file),a=document.createElement('a');
 a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
