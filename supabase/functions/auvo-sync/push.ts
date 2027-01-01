// Envia ao Auvo os cadastros criados ou alterados no PCM. Chamadas idempotentes:
// cliente novo usa externalId (upsert); equipamento só é criado sem candidato remoto.
import {equipmentAction} from './equipment-payload.mjs';
import {clientPayload} from './client-payload.mjs';

export async function pushPending(db:any,access:string,base:string){
 const headers={Authorization:'Bearer '+access,'Content-Type':'application/json'};
 const call=async(path:string,method='GET',payload?:unknown)=>{const r=await fetch(base+path,{method,headers,...(payload===undefined?{}:{body:JSON.stringify(payload)}),redirect:'error',signal:AbortSignal.timeout(20000)});const text=await r.text();if(!r.ok)throw Error('Auvo '+method+' HTTP '+r.status+' '+text.slice(0,200));return text?JSON.parse(text):null};
 const patch=(o:Record<string,unknown>)=>Object.entries(o).map(([path,value])=>({op:'replace',path,value}));
 const result={clients:0,equipment:0,errors:[] as string[]};
 const clients=await db.from('clients').select('*').or('auvo_id.is.null,auvo_dirty.is.true').is('auvo_error',null).limit(10);
 if(clients.error)throw clients.error;
 for(const c of clients.data){
  if(String(c.auvo_id??'').startsWith('PCM-TEST-'))continue;
  try{
   const payload=clientPayload(c);let id=String(c.auvo_id??'');
   if(id){const {externalId:_,...changes}=payload;await call('/customers/'+id,'PATCH',patch(changes));}
   else{const j=await call('/customers','PUT',payload);id=String(j?.result?.id??j?.result?.customerId??'');if(!/^[1-9]\d*$/.test(id))throw Error('Auvo não devolveu o código do cliente');}
   const w=await db.from('clients').update({auvo_id:id,auvo_dirty:false,synced_at:new Date().toISOString()}).eq('id',c.id);if(w.error)throw w.error;
   result.clients++;
  }catch(e){const m=String((e as Error).message??e).slice(0,500);result.errors.push(c.name+': '+m);await db.from('clients').update({auvo_error:m}).eq('id',c.id);}
 }
 const pend=await db.from('equipment').select('id,auvo_id,internal_code,name,manufacturer_model,asset_code,client_id,installation_status,active,clients(auvo_id)').or('auvo_id.is.null,auvo_dirty.is.true').is('auvo_error',null).limit(10);
 if(pend.error)throw pend.error;
 if(!pend.data.length)return result;
 const remote:any[]=[];
 for(let page=1;page<=200;page++){const j=await call('/equipments?page='+page+'&pageSize=50&order=asc&paramFilter=%7B%7D');const rows=j?.result?.entityList;if(!Array.isArray(rows))throw Error('Lista de equipamentos inválida');remote.push(...rows);const total=Number(j.result?.pagedSearchReturnData?.totalItems);if(rows.length<50||(Number.isFinite(total)&&remote.length>=total))break;}
 for(const e of pend.data){
  if(String(e.auvo_id??'').startsWith('PCM-TEST-'))continue;
  // Cliente ainda não enviado: aguarda a próxima rodada.
  if(e.client_id&&!e.clients?.auvo_id)continue;
  try{
   const rec:any=equipmentAction(e,remote);
   if(rec.action==='review')throw Error(rec.reason);
   let id=String(e.auvo_id??'');
   if(rec.action==='update')await call('/equipments/'+id,'PATCH',patch(rec.payload));
   else{await call('/equipments','PUT',rec.payload);const j=await call('/equipments?page=1&pageSize=50&order=asc&paramFilter='+encodeURIComponent(JSON.stringify({externalId:rec.payload.externalId})));const found=(j?.result?.entityList??[]).filter((x:any)=>x.externalId===rec.payload.externalId);if(found.length!==1)throw Error('Equipamento enviado, mas não confirmado no Auvo');id=String(found[0].id??found[0].equipmentId);}
   const w=await db.from('equipment').update({auvo_id:id,auvo_dirty:false,synced_at:new Date().toISOString()}).eq('id',e.id);if(w.error)throw w.error;
   result.equipment++;
  }catch(err){const m=String((err as Error).message??err).slice(0,500);result.errors.push(e.name+': '+m);await db.from('equipment').update({auvo_error:m}).eq('id',e.id);}
 }
 return result;
}
