export function equipmentPayload(e){
 if(!e.id||!e.internal_code||String(e.auvo_id??'').startsWith('PCM-TEST-'))throw Error('Equipamento não elegível');
 const customer=e.client_id?Number(e.clients?.auvo_id):0;
 if(e.client_id&&(!Number.isSafeInteger(customer)||customer<=0))throw Error('Cliente sem vínculo Auvo');
 if(e.installation_status==='installed'&&!customer)throw Error('Instalado sem cliente');
 return {externalId:e.internal_code,name:[e.name,e.manufacturer_model].filter(Boolean).join(' — ').slice(0,500),identifier:String(e.asset_code||e.internal_code).slice(0,100),associatedCustomerId:customer,associatedUserId:0,active:e.active===true&&e.installation_status!=='inactive'};
}

// Never create when a remote candidate exists without an established binding.
export function equipmentAction(e,remote){
 const payload=equipmentPayload(e);
 const norm=v=>String(v??'').trim().toLowerCase();
 const id=x=>String(x.id??x.equipmentId??x.equipmentID??'');
 if(e.auvo_id){const matches=remote.filter(x=>id(x)===String(e.auvo_id));return {action:matches.length===1?'update':'review',payload,reason:matches.length===1?null:'ID Auvo ausente ou ambíguo'};}
 const candidates=remote.filter(x=>norm(x.externalId)===norm(payload.externalId)||(norm(x.identifier)===norm(payload.identifier)&&(!['social 01','serviço 02'].includes(norm(payload.identifier))||!payload.associatedCustomerId||!Number(x.associatedCustomerId)||Number(x.associatedCustomerId)===payload.associatedCustomerId)));
 return {action:candidates.length?'review':'create',payload,reason:candidates.length?'Possível duplicidade no Auvo':null,candidateIds:candidates.map(id)};
}
