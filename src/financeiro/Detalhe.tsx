import {Filtros,filtrosAtivos} from '../ui/Filtros';
import {useCamada} from '../voltar';
import { useEffect, useMemo, useRef, useState } from 'react';
import { composicao, somar, type Grupo, type IdIndicador, type Intervalo, type Lancamento, type Livro } from './painel.ts';
import { formatarReais } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { diasEntre, formatarData } from '../../supabase/functions/financeiro/dominio/datas.ts';

const TITULOS: Record<IdIndicador, string> = {
  recebido: 'Entrou de clientes', custos: 'Custos da empresa', sobra: 'Sobra da operação', saldo: 'Dinheiro no banco', minimo: 'Mínimo para não ter prejuízo',
  socios: 'Retirada dos sócios', equipe: 'Peso da equipe', imposto: 'Peso dos impostos', cliente: 'Maior cliente', pequenos: 'Gastos pequenos', categoria: 'Gastos da categoria', pagador: 'Pagamentos do cliente', tipo: 'Custos do mês',
};
const ORIGEM = { historico: 'Histórico do Inter', conciliacao: 'Extrato do Inter' };

const porcento = (a: number, b: number) => (b > 0 ? `${(100 * a / b).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : 'sem base');

/** A conta que leva dos grupos ao indicador, com os centavos. */
function formula(id: IdIndicador, grupos: Grupo[], saldo: number | null, periodo: Intervalo): string {
  const [a, b, c, d] = grupos.map((g) => g.total);
  switch (id) {
    case 'sobra': return `${formatarReais(a)} que entraram − ${formatarReais(-b)} de custos = ${formatarReais(a + b)}`;
    case 'equipe': case 'imposto': case 'cliente': return `${formatarReais(a)} ÷ ${formatarReais(b)} que entraram = ${porcento(a, b)}`;
    case 'saldo': {
      const dias = diasEntre(periodo.inicio, periodo.fim) + 1;
      return `Saldo agora: ${saldo === null ? 'não informado pelo banco' : formatarReais(saldo)}. Custo médio por dia: ${formatarReais(a ?? 0)} ÷ ${dias} dias = ${formatarReais(Math.round((a ?? 0) / dias))}.`;
    }
    case 'minimo': {
      const meses = new Set(grupos.flatMap((g) => g.itens.map((i) => i.data.slice(0, 7)))).size || 1;
      const livre = a > 0 ? 1 - b / a : 0;
      if (livre <= 0) return 'Os custos que variam consomem tudo o que entrou: não há mínimo calculável.';
      return `Custos fixos por mês (${formatarReais(c)} ÷ ${meses}) ÷ o que sobra de cada real (1 − ${formatarReais(b)} ÷ ${formatarReais(a)}) = ${formatarReais(Math.round(c / meses / livre))}. Com os sócios (${formatarReais(d)} ÷ ${meses}): ${formatarReais(Math.round((c + d) / meses / livre))}.`;
    }
    default: return `Total: ${formatarReais(a ?? 0)}`;
  }
}

/** Lançamentos de um indicador. Abre sobre o painel: ao fechar, a tela está na mesma posição. */
export function Detalhe({ id, alvo, livro, periodo, hoje, saldo, fechar }: { id: IdIndicador; alvo?: string; livro: Livro; periodo: Intervalo; hoje: string; saldo: number | null; fechar: () => void }) {
  const janela = useRef<HTMLDialogElement>(null);
  useCamada(true, fechar);
  const [busca, setBusca] = useState('');
  const [ordem, setOrdem] = useState<'data' | 'valor'>('data');
  const c = useMemo(() => composicao(livro, periodo, id, hoje, alvo), [livro, periodo, id, hoje, alvo]);
  useEffect(() => {
    const d = janela.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const simples = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const termo = simples(busca.trim());
  const filtrar = (itens: Lancamento[]) => {
    const achados = termo ? itens.filter((i) => simples(`${i.nome} ${i.categoria ?? ''} ${formatarData(i.data)}`).includes(termo)) : itens;
    return ordem === 'valor' ? [...achados].sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor)) : achados;
  };
  const vezes = (n: number) => `${n} ${n === 1 ? 'lançamento' : 'lançamentos'}`;

  return (
    <dialog ref={janela} className="lancamentos" aria-labelledby="titulo-lancamentos" onClose={fechar} onClick={(e) => { if (e.target === e.currentTarget) fechar(); }}>
      <header>
        <div>
          <div>
            <h3 id="titulo-lancamentos">{id === 'tipo' ? c.grupos[0]?.nome ?? TITULOS.tipo : TITULOS[id]}</h3>
            <p className="fraco">De {formatarData(c.periodo.inicio)} a {formatarData(c.periodo.fim)}</p>
          </div>
          <button type="button" className="leve" onClick={fechar}>Voltar</button>
        </div>
        <p className="formula">{c.grupos.length ? formula(id, c.grupos, saldo, c.periodo) : 'Ainda não há meses suficientes para esta conta.'}</p>
        <div className="filtros">
          <Filtros ativos={filtrosAtivos(busca)} limpar={()=>setBusca('')}><input type="search" aria-label="Filtrar lançamentos" placeholder="Filtrar por nome, categoria ou data" value={busca} onChange={(e) => setBusca(e.target.value)} /></Filtros>
          <select aria-label="Ordenar" value={ordem} onChange={(e) => setOrdem(e.target.value as 'data' | 'valor')}>
            <option value="data">Mais recentes</option><option value="valor">Maiores valores</option>
          </select>
        </div>
      </header>
      {c.grupos.map((g, n) => {
        const itens = filtrar(g.itens);
        return (
          <section key={n} aria-label={g.nome}>
            <h4><span>{g.nome} <span className="fraco">{vezes(g.itens.length)}</span></span><span className="numero total">{formatarReais(g.total)}</span></h4>
            {termo && <p className="fraco">No filtro: {vezes(itens.length)}, {formatarReais(somar(itens, (i) => i.valor))}.</p>}
            {itens.length === 0 ? <p className="fraco">Nenhum lançamento.</p> : (
              <ul>{itens.map((i, k) => (
                <li key={k}>
                  <time dateTime={i.data}>{formatarData(i.data)}</time>
                  <span>{i.nome}<span className="fraco bloco">{[i.categoria, ORIGEM[i.origem]].filter(Boolean).join(' · ')}</span></span>
                  <span className="numero">{formatarReais(i.valor)}</span>
                </li>
              ))}</ul>
            )}
          </section>
        );
      })}
    </dialog>
  );
}
