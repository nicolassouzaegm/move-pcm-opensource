// Copy the bytes while the picker still grants access. Never persist a live File handle.
export type StoredPhoto={name:string;type:string;bytes:ArrayBuffer;unreadable?:false}|{name:string;type:string;unreadable:true};
export async function copyPhoto(file:File):Promise<StoredPhoto>{
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size===0||file.size>10485760)throw Error('Use uma imagem JPG, PNG ou WEBP de até 10 MB.');
 let bytes:ArrayBuffer;
 try{bytes=await file.arrayBuffer()}catch{throw Error('Não foi possível ler '+file.name+'. Selecione novamente a fotografia, ou tire outra foto.')}
 if(bytes.byteLength!==file.size)throw Error('Fotografia incompleta: '+file.name);
 return {name:file.name,type:file.type,bytes};
}
export async function restorePhotos(items:unknown):Promise<StoredPhoto[]>{
 if(!Array.isArray(items))return [];
 return Promise.all(items.map(async p=>{
  if(p&&typeof p.name==='string'&&p.bytes instanceof ArrayBuffer&&p.bytes.byteLength>0)return {name:p.name,type:p.type,bytes:p.bytes} as StoredPhoto;
  if(p instanceof File){try{return await copyPhoto(p)}catch{}}
  return {name:String(p?.name??'Fotografia anterior'),type:String(p?.type??''),unreadable:true} as StoredPhoto;
 }));
}
export function photoBlob(p:StoredPhoto):Blob{
 if(p.unreadable)throw Error('Remova e selecione novamente '+p.name);
 return new Blob([p.bytes],{type:p.type});
}
