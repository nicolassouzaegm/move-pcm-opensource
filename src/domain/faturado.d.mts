export type Marca={id:number;client_id:string;month:string;items:string[];reference:string;created_at:string;voided_at:string|null};
export function marcasPorCliente(marcas:Marca[]):Map<string,Marca[]>;
export function referencias(marcas:Marca[]):Map<string,string>;
