// Peças comuns das listas de cadastro (mesmo padrão do menu Equipamentos).
export const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export async function fetchAll<T>(page:(from:number)=>PromiseLike<{data:unknown[]|null;error:unknown}>):Promise<T[]>{
 const all:T[]=[];for(let n=0;;n+=500){const r=await page(n);if(r.error)throw r.error;all.push(...((r.data??[]) as T[]));if((r.data??[]).length<500)return all}
}
export function auvoLabel(x:{auvo_id:string|null;auvo_dirty?:boolean;auvo_error?:string|null}){
 if(x.auvo_error)return {text:'Falha na integração',tone:'bad'};
 if(x.auvo_dirty||!x.auvo_id)return {text:'Enviando ao sistema integrado',tone:'wait'};
 return null;
}
export function Chevron({open}:{open:boolean}){return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{flex:'none',transform:open?'rotate(180deg)':undefined}}><path d="M6 9l6 6 6-6"/></svg>}
