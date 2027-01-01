import { formatarReais } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import type { Folha } from './folha.ts';

export function FolhaLida({ folha, limpar }: { folha: Folha; limpar: () => void }) {
  const soma = (campo: 'bruto' | 'descontos' | 'liquido' | 'fgts') => formatarReais(folha.recibos.reduce((t, r) => t + r[campo], 0));
  return (
    <section aria-label="Folha de pagamento">
      <h3>Folha de pagamento</h3>
      {folha.ilegiveis > 0 && <p role="alert">{folha.ilegiveis} via(s) não foram lidas ou não fecham. O total abaixo está incompleto: confira no PDF.</p>}
      {folha.recibos.length > 0 && (
        <p role="status">{folha.recibos.length} recibo(s). Líquido a pagar <strong>{soma('liquido')}</strong>. Bruto {soma('bruto')}, descontos {soma('descontos')}, FGTS {soma('fgts')}.</p>
      )}
      <ul className="conferidos">
        {folha.recibos.map((r) => (
          <li key={`${r.competencia}|${r.codigo}|${r.liquido}`}>
            <strong>{formatarReais(r.liquido)}</strong><span>{r.nome}</span>
            <span className="fraco">{r.cargo}, {r.competencia}. Bruto {formatarReais(r.bruto)}, descontos {formatarReais(r.descontos)}, FGTS {formatarReais(r.fgts)}.</span>
          </li>
        ))}
      </ul>
      <p className="fraco">Lido só neste aparelho; nada é guardado nem pago. Desconto alto pode ser adiantamento, como o de férias.</p>
      <button type="button" className="leve" onClick={limpar}>Limpar folha</button>
    </section>
  );
}
