import type { Boleto } from '../../supabase/functions/financeiro/dominio/boleto.ts';
import { formatarReais } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { formatarData } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { aConferir, FAIXAS, posicao, type Faixa } from './posicao.ts';

const quantos = (n: number) => (n === 1 ? '1 boleto' : `${n} boletos`);

export function PosicaoBoletos({ boletos, hoje, faixa, escolher, cliente }: {
  boletos: Boleto[]; hoje: string; faixa: Faixa | null; escolher(f: Faixa | null): void; cliente(documento: string): void;
}) {
  const { faixas, devedores, meses } = posicao(boletos, hoje);
  const conferir = aConferir(boletos);
  return (
    <>
      <div className="faixas" role="group" aria-label="Situação dos boletos por prazo">
        {FAIXAS.filter(([id]) => faixas[id].quantidade || id === faixa).map(([id, nome]) => (
          <button key={id} type="button" className={`leve faixa ${id}`} aria-pressed={faixa === id} onClick={() => escolher(faixa === id ? null : id)}>
            <span>{nome}</span><strong>{formatarReais(faixas[id].valor)}</strong><span className="fraco">{quantos(faixas[id].quantidade)}</span>
          </button>
        ))}
      </div>
      {devedores.length > 0 && (
        <details className="posicao">
          <summary>Clientes em atraso ({devedores.length})</summary>
          <ul>
            {devedores.map((d) => (
              <li key={d.documento}>
                <button type="button" className="leve pequeno" onClick={() => cliente(d.documento)}>{d.nome}</button>
                <span>{formatarReais(d.valor)} em {quantos(d.quantidade)}, desde {formatarData(d.desde)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {conferir.length > 0 && (
        <details className="posicao">
          <summary>Recebimentos a conferir ({conferir.length})</summary>
          <p className="fraco">Pagos com valor diferente do boleto, ou marcados como pagos sem pagamento pelo boleto. Nada é alterado aqui: confira no extrato.</p>
          <ul>
            {conferir.map(({ boleto, marcado, diferenca }) => (
              <li key={boleto.id}>
                <strong>{boleto.numero}, {boleto.pagador.nome}</strong>
                <span>
                  Boleto de {formatarReais(boleto.valor_centavos)}, vencimento {formatarData(boleto.vencimento)}.
                  {diferenca !== 0 && ` Recebido ${formatarReais(boleto.recebido_centavos!)}: ${formatarReais(Math.abs(diferenca))} a ${diferenca > 0 ? 'mais' : 'menos'}.`}
                  {marcado && ' Marcado como pago à mão.'}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {meses.length > 0 && (
        <details className="posicao">
          <summary>Previsto e recebido por mês de vencimento</summary>
          <p className="fraco">Só boletos emitidos por aqui. Cancelados e expirados ficam de fora. O recebido pode incluir juros e multa.</p>
          <div className="rolagem">
            <table className="previsto">
              <thead><tr><th scope="col">Vencimento</th>{['Previsto', 'Recebido', 'A receber', 'Atrasado'].map((n) => <th key={n} scope="col" className="numero">{n}</th>)}</tr></thead>
              <tbody>
                {meses.map((m) => (
                  <tr key={m.mes}>
                    <th scope="row">{m.mes.split('-').reverse().join('/')}</th>
                    {[m.previsto, m.recebido, m.aberto, m.atrasado].map((v, i) => <td key={i} className="numero">{formatarReais(v)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </>
  );
}
