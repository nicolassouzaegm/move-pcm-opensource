import { useState } from 'react';
import { mesCurto, nomeDoMes, type Resultado } from './painel.ts';

type Reais = (centavos: number) => string;

const PARTES = [
  ['variavel', 'Fazer os serviços', 'peças, parceiros, combustível, alimentação'], ['equipe', 'Equipe', 'salários e benefícios'],
  ['estrutura', 'Estrutura', 'aluguel, veículos, cartão e outros fixos'], ['imposto', 'Impostos', ''], ['sobra', 'Sobra', 'antes dos sócios'],
] as const;

/** A divisão do dinheiro em uma barra de R$ 100. Com prejuízo, a barra passa de 100 e não há sobra. */
export function CadaCemReais({ contas, reais }: { contas: Resultado; reais: Reais }) {
  if (contas.recebido <= 0) return null;
  const cem = (v: number) => Math.round((100 * v) / contas.recebido);
  const partes = PARTES.map(([id, nome, explica]) => ({ id, nome, explica, valor: Math.max(0, contas[id]) })).filter((p) => p.valor > 0);
  const total = partes.reduce((s, p) => s + p.valor, 0);
  return (
    <section>
      <h3>De cada R$ 100 que entraram</h3>
      {contas.sobra < 0 && <p className="fraco">Foram gastos R$ {cem(contas.custos)}, mais do que entrou.</p>}
      <div className="cem" role="img" aria-label={partes.map((p) => `${p.nome}: R$ ${cem(p.valor)}`).join(', ')}>
        {partes.map((p) => <span key={p.id} className={`parte-${p.id}`} style={{ flexGrow: p.valor }} title={`${p.nome}: ${reais(p.valor)}`}>{p.valor / total >= 0.08 ? cem(p.valor) : ''}</span>)}
      </div>
      <ul className="lista">
        {partes.map((p) => <li key={p.id}><span><i className={`cor parte-${p.id}`} />{p.nome} <span className="fraco">{p.explica}</span></span><span className="numero">R$ {cem(p.valor)}</span></li>)}
      </ul>
    </section>
  );
}

const ALTURA = 170;
/** Escala redonda, logo acima do maior valor. */
function topo(maior: number) {
  const base = 10 ** Math.floor(Math.log10(Math.max(maior, 100)));
  return [1, 2, 4, 5, 10].map((n) => n * base).find((n) => n >= maior)!;
}

/** Entradas e custos lado a lado. Passar o mouse, tocar ou usar o teclado mostra os números; clicar abre o mês. */
export function BarrasPorMes({ meses, escolhido, escolher, reais, hoje }: {
  meses: ({ mes: string } & Resultado)[]; escolhido: string; escolher: (mes: string) => void; reais: Reais; hoje: string;
}) {
  const [foco, setFoco] = useState<string | null>(null);
  const maximo = topo(Math.max(...meses.flatMap((m) => [m.recebido, m.custos])));
  const visto = meses.find((m) => m.mes === (foco ?? escolhido)) ?? meses.at(-1)!;
  const altura = (v: number) => `${(100 * v) / maximo}%`;
  return (
    <section>
      <h3>Mês a mês</h3>
      <p className="legenda"><span><i className="cor entrou" />Entrou de clientes</span><span><i className="cor saiu" />Custos</span></p>
      <div className="meses" style={{ height: ALTURA }}>
        <div className="escala" aria-hidden="true">{[1, 0.5, 0].map((f) => <span key={f} style={{ bottom: `${f * 100}%` }}>{(maximo * f) / 100_000} mil</span>)}</div>
        {meses.map((m) => (
          <button key={m.mes} className="mes" aria-pressed={m.mes === escolhido} aria-label={`${nomeDoMes(m.mes)}: entrou ${reais(m.recebido)}, custos ${reais(m.custos)}, sobra ${reais(m.sobra)}`}
            onMouseEnter={() => setFoco(m.mes)} onMouseLeave={() => setFoco(null)} onFocus={() => setFoco(m.mes)} onBlur={() => setFoco(null)} onClick={() => escolher(m.mes)}>
            <span className="par"><span className="entrou" style={{ height: altura(m.recebido) }} /><span className="saiu" style={{ height: altura(m.custos) }} /></span>
            <small>{mesCurto(m.mes)}</small>
          </button>
        ))}
      </div>
      <p className="leitura" aria-live="polite"><b>{nomeDoMes(visto.mes)}{visto.mes === hoje.slice(0, 7) ? ' (em andamento)' : ''}</b>: entrou {reais(visto.recebido)}, custos {reais(visto.custos)}, {visto.sobra >= 0 ? `sobrou ${reais(visto.sobra)}` : `faltou ${reais(-visto.sobra)}`}.</p>
    </section>
  );
}
