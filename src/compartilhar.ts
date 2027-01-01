// Envio assistido: abre o compartilhamento do aparelho (WhatsApp, e-mail etc.).
// Quem escolhe o aplicativo e o destinatário é a pessoa; nada sai sozinho e não há confirmação de entrega.
export function podeCompartilharPdf():boolean{
 try{return typeof navigator.share==='function'&&!!navigator.canShare?.({files:[new File(['%PDF'],'a.pdf',{type:'application/pdf'})]})}catch{return false}
}
/** 'tocar': o preparo demorou e o navegador exige um novo toque para abrir o compartilhamento. */
export async function compartilharPdf(arquivo:File):Promise<'aberto'|'desistiu'|'tocar'>{
 try{await navigator.share({files:[arquivo],title:arquivo.name});return 'aberto'}
 catch(e){
  const nome=(e as Error)?.name;
  if(nome==='AbortError')return 'desistiu';
  if(nome==='NotAllowedError')return 'tocar';
  throw Error('O aparelho não conseguiu compartilhar o arquivo. Salve o PDF e anexe pelo aplicativo.');
 }
}
