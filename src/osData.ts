export const technicalLead='Engenheiro Exemplo — CREA/MG 000000/D';
export function formatDocument(v?:string|null){const n=String(v??'').replace(/\D/g,'');if(n.length===14)return n.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5');if(n.length===11)return n.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4');return v??''}
export function formatAddress(c?:{address?:string|null;city?:string|null;state?:string|null;postal_code?:string|null}|null){return [c?.address,c?.city,c?.state,c?.postal_code].filter(Boolean).join(', ')}
// "Fabricante / Modelo" é gravado em um só campo; na OS aparecem separados.
export function manufacturerParts(v?:string|null){const s=String(v??'').trim(),i=s.indexOf(' / ');return {maker:(i<0?s:s.slice(0,i))||'Não informado',model:(i<0?'':s.slice(i+3))||'Não informado'}}
