import { useEffect, useState } from 'react';
import { formatarData } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { formatarReais } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { preverCaixa } from './previsao.ts';
import type { ContaAPagar } from './radar.ts';
import type { ApiAPagar, BasePrevisao } from './api.ts';

/** Lê o saldo e os boletos só quando a pessoa abre. */
export function Previsao({ api, contas, hoje }: { api: ApiAPagar; contas: ContaAPagar[]; hoje: string }) {
  const [aberto, setAberto] = useState(false);
  const [base, setBase] = useState<BasePrevisao | 'falha' | null>(null);
  useEffect(() => {
    if (!aberto) return;
    let vale = true;
    api.basePrevisao().then((b) => { if (vale) setBase(b); }, () => { if (vale) setBase('falha'); });
    return () => { vale = false; };
  }, [api, aberto]);
  const r = base && base !== 'falha' ? preverCaixa(contas, base.boletos, base.saldo, base.saldoEm, hoje) : null;
  return (
    <details className="previsao" onToggle={(e) => setAberto(e.currentTarget.open)}>
      <summary>Caixa previsto para os próximos 30 dias</summary>
      {aberto && base === null && <p role="status">Carregando…</p>}
      {base === 'falha' && <p role="alert">Não foi possível consultar o saldo e os boletos. A previsão não foi calculada.</p>}
      {r && base && base !== 'falha' && (
        <>
          <p>{base.saldo === null ? 'Saldo do banco não disponível: só entradas e saídas são mostradas.' : `Saldo no banco: ${formatarReais(base.saldo)}${base.saldoEm ? `, de ${formatarData(base.saldoEm.slice(0, 10))}` : ''}.`}</p>
          <ul className="conferidos">
            {r.faixas.map((f) => (
              <li key={f.nome} className={f.saldo !== null && f.saldo < 0 ? 'vencido' : ''}>
                <strong>{f.nome} (até {formatarData(f.ate)})</strong>
                <span>Entra {formatarReais(f.entra)} · sai {formatarReais(f.sai)}</span>
                {f.saldo !== null && <span>Saldo previsto: {formatarReais(f.saldo)}{f.saldo < 0 && ' (falta dinheiro)'}</span>}
              </li>
            ))}
          </ul>
          <p className="fraco">Entram só os boletos emitidos aqui e ainda no prazo; saem só as contas do radar, incluindo as vencidas em aberto. Não vê Pix sem boleto, cobranças do Auvo nem gastos não anotados.
            {r.atrasados > 0 && ` Boletos atrasados (${formatarReais(r.atrasados)}) não entram.`}
            {r.semValor > 0 && ` ${r.semValor === 1 ? '1 conta sem valor não entra' : `${r.semValor} contas sem valor não entram`}: a saída real é maior.`}</p>
        </>
      )}
    </details>
  );
}
