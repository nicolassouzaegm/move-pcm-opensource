import {PDFDocument,StandardFonts,rgb,type PDFPage} from 'pdf-lib'
import type {Config,Marca} from '../src/ponto/modelo.ts'
import {aviso,br,instante,versao} from './leiaute.ts'
import {interno} from './ambiente.ts'
import {pades} from './assinatura.ts'

const verde=rgb(0,.4,.2),tinta=rgb(.09,.14,.12),cinza=rgb(.30,.37,.34),faixa=rgb(.93,.97,.95)
const vermelho=rgb(.65,.18,.04)
const texto=(s:string)=>String(s??'').replace(/\s+/g,' ').replace(/[^\x20-\x7e\xa0-\xff–—•]/gu,'?').trim()
function marca(pg:PDFPage,svg:string){
  // Apenas o SVG estático do repositório, incorporado na montagem da função.
  const k=.268
  for(const [,cor,curva] of svg.matchAll(/<path fill-rule="nonzero" fill="([^"]+)"[^>]* d="([^"]+)"/g)){
    pg.drawSvgPath(curva,{x:38-36*k,y:820+370.5*k,scale:k,color:cor==='rgb(0%, 0%, 0%)'?tinta:verde})
  }
  const letras=new Map(Array.from(svg.matchAll(/<g id="([^"]+)">\s*<path d="([^"]+)"/g),m=>[m[1],m[2]]))
  for(const [,id,x,y] of svg.matchAll(/<use xlink:href="#([^"]+)" x="([^"]+)" y="([^"]+)"/g)){
    if(letras.has(id))pg.drawSvgPath(letras.get(id)!,{x:38+(Number(x)-36)*k,y:820-(Number(y)-370.5)*k,scale:k,color:tinta})
  }
}
export async function papel(logo:string,titulo:string,agora:string) {
  const pdf=await PDFDocument.create(),regular=await pdf.embedFont(StandardFonts.Helvetica),forte=await pdf.embedFont(StandardFonts.HelveticaBold)
  pdf.setTitle(titulo+(interno?' | Move Ponto':' | TESTE'))
  pdf.setAuthor('Move Ponto')
  const dt=instante(agora)
  const tintaTexto=(pg:PDFPage,x:number,y:number,s:string,tam=10,cor=tinta,bold=false)=>{
    pg.drawText(texto(s),{x,y,size:tam,color:cor,font:bold?forte:regular})
  }
  const quebrar=(s:string,largura:number,tam:number,bold=false)=>{
    const partes:string[]=[]
    let linha=''
    for(const palavra of texto(s).split(' ')){
      const teste=linha?linha+' '+palavra:palavra
      const font=bold?forte:regular
      if(font.widthOfTextAtSize(teste,tam)<=largura){linha=teste;continue}
      if(linha)partes.push(linha)
      linha=''
      for(const l of palavra) {
        if(font.widthOfTextAtSize(linha+l,tam)>largura){partes.push(linha);linha=''}
        linha+=l
      }
    }
    partes.push(linha)
    return partes
  }
  let pg:PDFPage,y=0
  function pagina(){
    pg=pdf.addPage([595,842])
    marca(pg,logo)
    tintaTexto(pg,321,805,aviso,10,vermelho,true)
    pg.drawRectangle({x:38,y:781,width:519,height:2,color:verde})
    tintaTexto(pg,38,751,titulo,18,tinta,true)
    tintaTexto(pg,38,732,'Move Ponto   /   '+versao+'    ·    Emissão '+br(dt.data)+' às '+dt.hora+' '+dt.fuso,9,cinza)
    y=717
  }
  pagina()
  const reservar=(altura:number)=>{if(y-altura<52)pagina()}
  function secao(nome:string){
    reservar(50)
    pg.drawRectangle({x:38,y:y-21,width:519,height:21,color:faixa})
    tintaTexto(pg,44,y-14,nome,10,verde,true)
    y-=29
  }
  function info(rotulo:string,valor?:string){
    const linhas=quebrar(valor||'Pendente',370,10)
    reservar(7+13*linhas.length)
    tintaTexto(pg,42,y-10,rotulo,9,cinza,true)
    for(const s of linhas){tintaTexto(pg,177,y-10,s,10);y-=13}
    y-=6
  }
  function paragrafo(s:string){
    for(const linha of quebrar(s,507,10)){reservar(15);tintaTexto(pg,42,y-10,linha);y-=14}
    y-=6
  }
  function empresa(c:Config){
    secao('Empregador')
    info('Razão social',c.empresa)
    info('CNPJ ou CPF',c.cnpj)
    if(c.caepf)info('CAEPF',c.caepf)
    if(c.cno)info('CNO',c.cno)
    info('Local ou estabelecimento',c.endereco)
  }
  function tabela(titulos:string[],larguras:number[]){
    function linha(campos:string[],cabecalho=false) {
      const linhas=campos.map((v,i)=>quebrar(v,larguras[i]-8,8,cabecalho)),total=Math.max(...linhas.map(l=>l.length))
      const capacidade=51
      for(let j=0;j<total;j+=capacidade){
        const h=11*Math.min(total-j,capacidade)+9
        if(y-h<52){pagina();if(!cabecalho)linha(titulos,true)}
        if(cabecalho)pg.drawRectangle({x:38,y:y-h,width:519,height:h,color:verde})
        let x=38
        for(const [i,col] of linhas.entries()){
          for(const [k,txt] of col.slice(j,j+capacidade).entries())tintaTexto(pg,x+4,y-12-k*11,txt,8,cabecalho?rgb(1,1,1):tinta,cabecalho)
          x+=larguras[i]
        }
        y-=h
        pg.drawRectangle({x:38,y,width:519,height:.65,color:rgb(.79,.85,.82)})
      }
    }
    reservar(70)
    linha(titulos,true)
    return (valores:string[])=>linha(valores)
  }
  async function salvar(assinar:boolean) {
    for(const [i,p] of pdf.getPages().entries()){
      p.drawRectangle({x:38,y:44,width:519,height:.7,color:verde})
      tintaTexto(p,38,28,'Move Gestão   ·   Controle de jornada',9,cinza)
      tintaTexto(p,493,28,'Pág. '+(i+1)+' de '+pdf.getPageCount(),9,cinza)
    }
    return assinar?pades(pdf):pdf.save()
  }
  async function assinatura(foto:string){
    const imagem=await pdf.embedJpg(foto)
    const {width,height}=imagem.scaleToFit(128,128)
    reservar(height+6)
    y-=height+6
    pg.drawImage(imagem,{x:38,y,width,height})
  }
  return {assinatura,secao,info,paragrafo,empresa,tabela,salvar,reservar}
}
export async function comprovante(logo:string,m:Marca,c:Config,agora:string) {
  const p=await papel(logo,'Comprovante de Registro de Ponto do Trabalhador',agora)
  const dt=instante(m.instante),emp=m.empresa??c
  p.secao(interno?'Registro original':'Registro original · REP-P em teste')
  p.info('Número sequencial (NSR)',String(m.nsr).padStart(9,'0'))
  p.info('Marcação',br(dt.data)+' às '+dt.hora+':'+dt.segundo+' '+dt.fuso)
  p.info('Trabalhador',m.nome)
  p.info('CPF',m.cpf||'Pendente')
  p.empresa(emp)
  p.secao('Identificação do registrador')
  p.info('Programa','Move Ponto · '+versao)
  p.info('Registro no INPI',emp.inpi)
  p.info('Hash SHA-256',m.hash)
  p.paragrafo('Documento assinado com certificado temporário fora da cadeia ICP-Brasil. A assinatura permite conferir a integridade do arquivo.')
  return p.salvar(true)
}
