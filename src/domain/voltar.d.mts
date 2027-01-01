export type Voltar={
 ler(id:string):unknown;
 ouvir(id:string,aplicar:(valor:any)=>void):()=>void;
 tela(id:string,valor:unknown):void;
 guardar(id:string,valor:unknown):void;
 camada(fechar:()=>boolean|void):()=>void;
 temAnterior():boolean;
 assinar(f:()=>void):()=>void;
};
export function criarVoltar(janela:any,agendar?:(f:()=>void)=>void,aviso?:(texto:string)=>void,rolar?:(y:number)=>void,podeSair?:()=>boolean):Voltar;
