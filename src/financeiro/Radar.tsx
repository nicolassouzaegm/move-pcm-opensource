import { useState, type FormEvent } from 'react';
import { diasEntre, formatarData, somarDias } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { formatarReais } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { contasPorMes, resumoRadar, type ContaAPagar } from './radar.ts';
import type { Pista } from './radarExtrato.ts';

export type Marcar = (id: number, acao: 'pago' | 'reabrir' | 'remover', pagoEm?: string) => void;

const prazo = (dias: number) => (dias < 0 ? `venceu há ${-dias === 1 ? '1 dia' : `${-dias} dias`}` : dias === 0 ? 'vence hoje' : `vence em ${dias === 1 ? '1 dia' : `${dias} dias`}`);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Contas anotadas, da que vence primeiro para a última. “Paga” é o que a pessoa marcou; o extrato só dá pistas. */
export function Radar({ contas, hoje, ocupado, marcar, pistas }: { contas: ContaAPagar[]; hoje: string; ocupado: boolean; marcar: Marcar; pistas?: Map<number, Pista> }) {
  const [pagas, setPagas] = useState(false);
  const r = resumoRadar(contas, hoje, somarDias(hoje, 7));
  const lista = pagas ? r.pagas : r.abertas;
  const meses = contasPorMes(contas, hoje);
  return (
    <section aria-label="Contas no radar">
      <h3>Radar</h3>
      <p role="status">
        {r.vencidas.quantidade > 0 && <><strong>{plural(r.vencidas.quantidade, 'vencida', 'vencidas')}</strong> ({formatarReais(r.vencidas.total)}) · </>}
        {plural(r.semana.quantidade, 'vence', 'vencem')} em até 7 dias ({formatarReais(r.semana.total)}) · {plural(r.abertas.length, 'em aberto', 'em aberto')}
        {r.semValor > 0 && ` · ${plural(r.semValor, 'sem valor', 'sem valor')}`}
      </p>
      <label className="marcar"><input type="checkbox" checked={pagas} onChange={(e) => setPagas(e.target.checked)} /> Ver as marcadas como pagas ({r.pagas.length})</label>
      {lista.length === 0 ? <p className="fraco">{pagas ? 'Nenhuma conta marcada como paga.' : 'Nenhuma conta em aberto no radar.'}</p> : (
        <ul className="conferidos">
          {lista.map((c) => <Linha key={c.id} c={c} hoje={hoje} ocupado={ocupado} marcar={marcar} pista={pistas?.get(c.id)} />)}
        </ul>
      )}
      {meses.length > 0 && (
        <details>
          <summary>Previsto e pago por mês de vencimento</summary>
          <p className="fraco">Só as contas anotadas no radar. “Pago” é o valor anotado das que você marcou como pagas; juros e descontos do banco não entram.</p>
          <div className="rolagem">
            <table className="previsto">
              <thead><tr><th scope="col">Vencimento</th>{['Previsto', 'Pago', 'A pagar', 'Vencido'].map((n) => <th key={n} scope="col" className="numero">{n}</th>)}</tr></thead>
              <tbody>
                {meses.map((m) => (
                  <tr key={m.mes}>
                    <th scope="row">{m.mes.split('-').reverse().join('/')}{m.semValor > 0 && <small> · {plural(m.semValor, 'sem valor', 'sem valor')}</small>}</th>
                    {[m.anotado, m.pago, m.aberto, m.vencido].map((v, i) => <td key={i} className="numero">{formatarReais(v)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}

function Linha({ c, hoje, ocupado, marcar, pista }: { c: ContaAPagar; hoje: string; ocupado: boolean; marcar: Marcar; pista?: Pista }) {
  const [quando, setQuando] = useState(hoje);
  return (
    <li className={!c.pago_em && c.vencimento < hoje ? 'vencido' : ''} aria-label={c.beneficiario}>
      <strong>{c.beneficiario}</strong>
      <span>{c.valor_centavos == null ? 'Sem valor' : formatarReais(c.valor_centavos)}</span>
      <span>{formatarData(c.vencimento)}{c.pago_em ? ` · paga em ${formatarData(c.pago_em)}` : `, ${prazo(diasEntre(hoje, c.vencimento))}`}</span>
      <span className="fraco">{c.codigo ? `Código final ${c.codigo.slice(-6)}` : 'Sem código de barras'}{c.observacao && ` · ${c.observacao}`}</span>
      {!c.pago_em && pista && (
        <span role="note">No extrato há uma saída deste valor com este nome em {formatarData(pista.saida.data)}: “{pista.saida.descricao}”.
          {pista.duvida ? ' Há mais de uma possibilidade: confira no extrato antes de marcar.'
            : <> <button type="button" className="leve" disabled={ocupado} onClick={() => marcar(c.id, 'pago', pista.saida.data)}>Marcar como paga em {formatarData(pista.saida.data)}</button></>}
        </span>
      )}
      {c.pago_em ? <button type="button" className="leve" disabled={ocupado} onClick={() => marcar(c.id, 'reabrir')}>Reabrir</button> : (
        <span className="linha-acoes">
          <label>Paga em<input type="date" value={quando} max={hoje} onChange={(e) => setQuando(e.target.value)} /></label>
          <button type="button" disabled={ocupado || !quando} onClick={() => marcar(c.id, 'pago', quando)}>Marcar como paga</button>
          <button type="button" className="leve" disabled={ocupado} onClick={() => { if (window.confirm(`Tirar “${c.beneficiario}” do radar?`)) marcar(c.id, 'remover'); }}>Tirar do radar</button>
        </span>
      )}
    </li>
  );
}

/** Anota uma conta. Com código, valor e vencimento que vierem nele já entram preenchidos. */
export function Anotar({ codigo = '', valor, vencimento, ocupado, guardar }: {
  codigo?: string; valor?: number | null; vencimento?: string | null; ocupado: boolean;
  guardar: (c: { codigo: string; beneficiario: string; valor: number | null; vencimento: string; observacao: string }) => Promise<boolean>;
}) {
  const [aberto, setAberto] = useState(false), [quem, setQuem] = useState(''), [quanto, setQuanto] = useState(''), [data, setData] = useState(''), [obs, setObs] = useState(''), [erro, setErro] = useState('');
  if (!aberto) return <button type="button" className="leve" onClick={() => setAberto(true)}>{codigo ? 'Guardar no radar' : '+ Anotar conta sem código'}</button>;
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const centavos = valor ?? (quanto.trim() ? lerCentavos(quanto) : null);
    if (quanto.trim() && valor == null && centavos == null) { setErro('Informe o valor como 1234,56.'); return; }
    setErro('');
    if (await guardar({ codigo, beneficiario: quem.trim(), valor: centavos, vencimento: vencimento ?? data, observacao: obs.trim() })) { setAberto(false); setQuem(''); setQuanto(''); setData(''); setObs(''); }
  };
  return (
    <form className="anotar" onSubmit={(e) => void enviar(e)}>
      <label>Quem recebe<input required maxLength={160} value={quem} onChange={(e) => setQuem(e.target.value)} /></label>
      {valor == null && <label>Valor (R$)<input inputMode="decimal" value={quanto} onChange={(e) => setQuanto(e.target.value)} /></label>}
      {!vencimento && <label>Vencimento<input type="date" required value={data} onChange={(e) => setData(e.target.value)} /></label>}
      <label>Observação<input maxLength={300} value={obs} onChange={(e) => setObs(e.target.value)} /></label>
      {erro && <p role="alert">{erro}</p>}
      <span className="linha-acoes"><button type="submit" disabled={ocupado}>Guardar</button><button type="button" className="leve" onClick={() => setAberto(false)}>Cancelar</button></span>
    </form>
  );
}

/** “1.234,56” ou “1234,5” em centavos; nulo se não der para entender. */
export function lerCentavos(texto: string): number | null {
  const t = texto.replace(/R\$|\s/g, '');
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(t)) return null;
  const centavos = Math.round(Number(t.replace(/\./g, '').replace(',', '.')) * 100);
  return centavos > 0 ? centavos : null;
}
