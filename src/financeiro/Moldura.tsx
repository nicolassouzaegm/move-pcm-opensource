import type { ReactNode } from 'react';
import { ModuloShell, type Conta } from '../ModuloShell.tsx';
import { IconeDocumento, IconeFinanceiro, IconeMoveAi, IconeVendas, type NavEntrada } from '../ui/index.ts';

export type { Conta };
export type GrupoMenu = { nome: string; telas: readonly string[] };
/** Um grupo abre e mostra suas telas. Um texto é uma tela que abre direto. */
type Menu = { itens: readonly (GrupoMenu | string)[]; atual: string; contadores: Record<string, number>; abrir: (tela: string) => void };
const ICONES: Record<string, ReactNode> = { Painel: <IconeMoveAi />, 'A pagar': <IconeFinanceiro />, 'A receber': <IconeVendas />, 'Cobranças': <IconeDocumento /> };

export function Moldura({ conta, menu, children }: { conta: Conta; menu: Menu; children: ReactNode }) {
  const tela = (t: string) => ({ id: t, nome: t, icone: ICONES[t], contador: menu.contadores[t] });
  const entradas: NavEntrada[] = menu.itens.map((g) => (typeof g === 'string' ? tela(g) : { nome: g.nome, icone: ICONES[g.nome], itens: g.telas.map(tela) }));
  return <ModuloShell conta={conta} modulo="Financeiro" rotulo="Menu do Financeiro" titulo={menu.atual} entradas={entradas} atual={menu.atual} abrir={menu.abrir}><div className="fin">{children}</div></ModuloShell>;
}
