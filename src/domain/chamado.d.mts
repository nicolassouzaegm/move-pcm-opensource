export type Nivel='emergencia'|'parado'|'normal';
export type Cadastro={clientes:any[];equipamentos:any[]};
export const NIVEIS:Record<Nivel,string>;
export function urgencia(mensagem:string):{nivel:Nivel;termo:string|null};
export function cadastroReal(c:Cadastro):Cadastro;
export function sugerirCliente(mensagem:string,c:Cadastro):{clienteId:string|null;candidatos:string[]};
export function sugerirEquipamento(mensagem:string,equipamentos:any[],clienteId:string):string|null;
export function textoDoChamado(c:{nivel:Nivel;cliente:string;equipamento:string;mensagem:string}):string;
