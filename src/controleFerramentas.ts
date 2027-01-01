export type PedidoFerramenta={id:number;profile_id:string;item:string;note:string;created_at:string;status:'pendente'|'entregue'|'recusada';reply:string|null;decided_at:string|null;movement_id:number|null}
export type Recibo={movement_id:number;profile_id:string;received_at:string;receiver_name:string|null}
export const ocorrencias={devolucao:'Solicitar devolução',defeito:'Informar defeito',perda:'Informar perda',troca:'Pedir troca'}
export const relatos={devolucao:'Devolução solicitada',defeito:'Defeito informado',perda:'Perda informada',troca:'Troca solicitada'}
export const dataHora=(s:string)=>new Date(s).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})
export const carimbo=(r:Recibo,nome:string)=>'Recebido por '+(r.receiver_name||nome)+' · '+dataHora(r.received_at)+' (Brasília)'
