export type Etapa={id:string;etapa:string;perigo:string;medidas:string};
export type Apr={local:string;atividade:string;data:string;responsavel:string;emergencia:string;pessoas:string[];outros:string;etapas:Etapa[];permissao:boolean;tipo:string;inicio:string;fim:string;autorizador:string;condicoes:string};
type Pessoa={id:string;name:string};
export const AVISO:string;
export function linhas(v:string):string[];
export function equipe(m:Apr,pessoas:Pessoa[]):string[];
export function problemas(m:Apr,pessoas:Pessoa[]):string[];
export function alertasEquipe(ids:string[],registros:{profile_id:string;kind:string;voided_at:string|null;situacao:string}[],pessoas:Pessoa[]):string[];
export function documento(m:Apr,pessoas:Pessoa[]):{titulo:string;dados:string[][];etapas:string[][];permissao:{dados:string[][];condicoes:string[]}|null;equipe:string[]};
