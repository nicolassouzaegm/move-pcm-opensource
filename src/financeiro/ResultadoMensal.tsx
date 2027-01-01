import { useState } from 'react';
import { Detalhe } from './Detalhe.tsx';
import { inteiro, nomeDoMes, resultado, recortar, type IdIndicador, type Livro, type Resultado, type Tipo } from './painel.ts';
import { formatarReais } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';

type Coluna = { nome: string; valor: (r: Resultado) => number; id?: IdIndicador; alvo?: Tipo };
const COLUNAS: Coluna[] = [
  { nome: 'Entrou de clientes', valor: (r) => r.recebido, id: 'recebido' },
  { nome: 'Serviços', valor: (r) => r.variavel, id: 'tipo', alvo: 'variavel' },
  { nome: 'Impostos', valor: (r) => r.imposto, id: 'tipo', alvo: 'imposto' },
  { nome: 'Equipe', valor: (r) => r.equipe, id: 'tipo', alvo: 'equipe' },
  { nome: 'Fixos', valor: (r) => r.estrutura, id: 'tipo', alvo: 'estrutura' },
  { nome: 'Sobra', valor: (r) => r.sobra, id: 'sobra' },
  { nome: 'Sócios', valor: (r) => r.socios, id: 'socios' },
  { nome: 'Depois dos sócios', valor: (r) => r.sobra - r.socios },
];

/** DRE gerencial simples, pelo dia do banco. Cada valor abre os lançamentos que o formam. */
export function ResultadoMensal({ livro, hoje, saldo }: { livro: Livro; hoje: string; saldo: number | null }) {
  const [aberto, setAberto] = useState<{ mes: string; id: IdIndicador; alvo?: Tipo } | null>(null);
  const meses = livro.meses.slice(-12).reverse().map((mes) => ({ mes, r: resultado(recortar(livro, inteiro(mes))) }));
  return (
    <section className="bloco-tabela">
      <h3>Resultado mês a mês</h3>
      <p className="fraco">Regime de caixa: vale o dia em que o dinheiro entrou ou saiu do Inter, não a competência. Aplicações e entradas que não são venda ficam de fora, então a última coluna não é a variação do saldo. Toque em um valor para ver os lançamentos.</p>
      <table className="resultado-mensal">
        <thead><tr><th scope="col">Mês</th>{COLUNAS.map((c) => <th key={c.nome} scope="col" className="numero">{c.nome}</th>)}</tr></thead>
        <tbody>
          {meses.map(({ mes, r }) => (
            <tr key={mes}>
              <td>{nomeDoMes(mes)}{mes === hoje.slice(0, 7) && <span className="fraco"> (em andamento)</span>}</td>
              {COLUNAS.map((c) => (
                <td key={c.nome} className="numero" data-nome={c.nome}>
                  {c.id ? <button type="button" className="ver-lancamentos" aria-haspopup="dialog" aria-label={`${c.nome} em ${nomeDoMes(mes)}: ${formatarReais(c.valor(r))}. Ver lançamentos`}
                    onClick={() => setAberto({ mes, id: c.id!, alvo: c.alvo })}>{formatarReais(c.valor(r))}</button> : <span>{formatarReais(c.valor(r))}</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {aberto && <Detalhe id={aberto.id} alvo={aberto.alvo} livro={livro} periodo={inteiro(aberto.mes)} hoje={hoje} saldo={saldo} fechar={() => setAberto(null)} />}
    </section>
  );
}
