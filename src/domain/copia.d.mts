export type Manifesto={geradoEm:string;versaoAplicativo:string;falhas:string[];foraDaCopia:string[];itens:{nome:string;bytes:number;sha256:string;linhas?:number}[]};
export type FonteCopia={
 pagina(tabela:string,ordem:string,colunas:string,de:number):Promise<{linhas:unknown[];total:number|null}>;
 listar(bucket:string):Promise<string[]>;
 baixar(bucket:string,caminho:string):Promise<Uint8Array>;
};
export const BUCKETS:string[];
export const TABELAS:[string,string,string?][];
export const FORA_DA_COPIA:string[];
export function montarCopia(fonte:FonteCopia,opcoes:{versao:string;geradoEm:string;avisar?:(texto:string)=>void},tabelas?:[string,string,string?][],buckets?:string[]):Promise<{zip:Uint8Array<ArrayBuffer>;manifesto:Manifesto}>;
export function conferirCopia(zip:Uint8Array):Promise<{manifesto:Manifesto;problemas:string[];tabelas:number;linhas:number;arquivos:number}>;
export function resumo(manifesto:Manifesto):{tabelas:number;linhas:number;arquivos:number};
