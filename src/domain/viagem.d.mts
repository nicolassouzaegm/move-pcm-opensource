export function numero(texto:string):number|null;
export function ratear(total:number,pesos:number[]):number[];
export type Entrada={km:number|null;kmPorLitro:number|null;litro:number|null;desgasteKm:number|null;pedagio:number|null;alimentacao:number|null;hospedagem:number|null;outros:number|null;horasViagem:number|null;custosHora:number[];atendimentos:{nome:string;horas:number|null;receita:number|null}[]};
export function custoViagem(e:Entrada):{linhas:[string,number][];viagem:number;itens:{nome:string;viagem:number;execucao:number;total:number;semHoras:boolean;margem:number|null;completo:boolean}[];faltando:string[];semHoras:boolean};
export type ViagemDoMes={total_cents:number;content:{linhas?:[string,number][];itens?:{cliente?:string;viagem?:number}[]}};
export function deslocamentoPorCliente(viagens:ViagemDoMes[]):{porCliente:Map<string,number>;semCliente:number};
