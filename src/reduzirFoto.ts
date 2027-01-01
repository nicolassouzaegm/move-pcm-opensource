import type {FotoInspecao} from './domain/inspecao.mjs';

/** A foto é reduzida e convertida para JPEG ao entrar: fica leve no aparelho, no banco e nos documentos. */
export async function reduzirFoto(file:File):Promise<FotoInspecao>{
 const falhou=()=>Error('Não foi possível ler '+file.name+'. Use uma foto JPG, PNG ou WEBP.');
 const img=await createImageBitmap(file).catch(()=>{throw falhou()});
 const e=Math.min(1,1400/Math.max(img.width,img.height)),canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(img.width*e));canvas.height=Math.max(1,Math.round(img.height*e));
 const c=canvas.getContext('2d');if(!c)throw falhou();
 c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.drawImage(img,0,0,canvas.width,canvas.height);img.close();
 const blob=await new Promise<Blob|null>(ok=>canvas.toBlob(ok,'image/jpeg',.82));if(!blob)throw falhou();
 return {name:file.name,bytes:await blob.arrayBuffer(),largura:canvas.width,altura:canvas.height};
}
