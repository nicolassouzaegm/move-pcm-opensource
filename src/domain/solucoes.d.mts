export type Registro={id:string;origem:'pcm'|'auvo';data:string;tarefa:string|null;clientId:string;equipamentos:string[];falha:string|null;servico:string|null;pecas:string|null;necessarias:string|null;pendencia:string|null};
export type EquipamentoBusca={id:string;manufacturer_model:string|null};
export function modelos(equipamentos:EquipamentoBusca[]):{chave:string;nome:string}[];
export function buscar(registros:Registro[],equipamentos:EquipamentoBusca[],filtros:{termo?:string;modelo?:string}):Registro[];
