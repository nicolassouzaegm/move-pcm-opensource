import type {ReactNode} from 'react';
import {AppShell,AppSidebar,ContaMenu,IconeAgenda,IconeFinanceiro,IconeManutencao,IconeMoveAi,IconeVendas,Topbar,type NavEntrada} from './ui/index.ts';

/** O que vem de fora do módulo: quem está conectado, os outros módulos e avisos de acesso. */
export type Conta={conta:{nome:string;papel:string;sair:()=>void};modulos:{itens:readonly string[];abrir:(modulo:string)=>void};aviso?:ReactNode};
const ICONES:Record<string,ReactNode>={'Departamento Pessoal':<IconeAgenda/>,'MOVE AI':<IconeMoveAi/>,'Manutenção':<IconeManutencao/>,Financeiro:<IconeFinanceiro/>,Vendas:<IconeVendas/>};

// Os dois menus da gestão entram na página inicial da própria área operacional.
export const realizarServico=(online:boolean)=>({id:'Início',nome:'Realizar serviço',icone:<IconeManutencao/>,desabilitado:!online});

/** Moldura MOVE v2 dos quatro módulos do gestor. */
export function ModuloShell({conta:{conta,modulos,aviso},modulo,rotulo,titulo,entradas,atual,abrir,busca,children}:{
 conta:Conta;modulo:string;/** Nome da navegação para leitor de tela. */rotulo:string;titulo:string;
 entradas:readonly NavEntrada[];atual:string;abrir:(id:string)=>void;busca?:boolean;children:ReactNode;
}){
 return <AppShell legado="manager" sair={conta.sair} topo={<Topbar titulo={titulo}/>} menu={<AppSidebar rotulo={rotulo} entradas={entradas} atual={atual} abrir={abrir} busca={busca}
   modulos={modulos.itens.length>1?{itens:modulos.itens.map(m=>({id:m,nome:m==='MOVE AI'?'Administrador':m,icone:ICONES[m]})),atual:modulo,abrir:modulos.abrir}:undefined}
   rodape={<ContaMenu nome={conta.nome} papel={conta.papel}/>}/>}>
  {aviso}{children}
 </AppShell>;
}
