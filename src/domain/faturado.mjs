// O que já foi faturado, por atendimento. A regra de não repetir está no banco (050).

/** Marcações em vigor, por cliente. */
export function marcasPorCliente(marcas){
 const m=new Map();
 for(const x of marcas)if(!x.voided_at)m.set(x.client_id,[...(m.get(x.client_id)??[]),x]);
 return m;
}
/** Atendimento -> referência em vigor. */
export const referencias=marcas=>new Map(marcas.filter(m=>!m.voided_at).flatMap(m=>m.items.map(i=>[i,m.reference])));
