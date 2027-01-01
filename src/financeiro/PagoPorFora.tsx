import type { Boleto } from '../../supabase/functions/financeiro/dominio/boleto.ts';
import { formatarData } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { formatarReais } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { pagosPorFora, somasExatas, type Credito } from './pagoPorFora.ts';

export function PagoPorFora({ boletos, creditos }: { boletos: Boleto[]; creditos: Credito[] }) {
  const achados = pagosPorFora(boletos, creditos);
  const somas = somasExatas(boletos, creditos);
  if (!achados.length) return null;
  return (
    <details className="posicao por-fora" open>
      <summary>Confira antes de cobrar ({achados.length})</summary>
      <p className="fraco">Entradas no extrato com o nome ou o CNPJ/CPF de quem tem boleto em aberto. Nada é baixado sozinho: se for o mesmo pagamento, cancele o boleto na lista abaixo.</p>
      {somas.length > 0 && (
        <ul>
          {somas.map((s) => (
            <li key={s.credito.id}>
              <strong>Uma entrada, vários boletos: {s.boletos[0].pagador.nome}</strong>
              <span>Entrou {formatarReais(s.credito.valor_centavos)} em {formatarData(s.credito.data)}, a soma exata de {s.boletos.map((b) => `${b.numero} (${formatarReais(b.valor_centavos)})`).join(' + ')}.</span>
              <span className="fraco">{s.outras ? 'Há outra combinação com o mesmo total: confira com o cliente quais foram pagos.' : 'Confira no banco antes de cancelar os boletos.'}</span>
            </li>
          ))}
        </ul>
      )}
      <ul>
        {achados.map((a) => (
          <li key={`${a.boleto.id} ${a.credito.id}`}>
            <strong>{a.boleto.numero}, {a.boleto.pagador.nome}</strong>
            <span>Boleto de {formatarReais(a.boleto.valor_centavos)}, vencimento {formatarData(a.boleto.vencimento)}. Entrou {formatarReais(a.credito.valor_centavos)} em {formatarData(a.credito.data)}.</span>
            <span className="fraco">{a.valorConfere ? 'O valor confere.'
              : a.credito.valor_centavos < a.boleto.valor_centavos ? `Faltam ${formatarReais(a.boleto.valor_centavos - a.credito.valor_centavos)} para o valor do boleto: pode ser parcial, retenção ou desconto.`
              : 'Entrou mais que o boleto: pode ser outro serviço ou mais de um título.'}{a.disputado && ' A mesma entrada serve para mais de um boleto.'} {a.credito.descricao}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
