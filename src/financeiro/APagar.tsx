import { useCallback, useEffect, useState } from 'react';
import { diasEntre, formatarData, hojeEmBrasilia } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { formatarReais } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { acharCodigos, conferirLista } from './linha.ts';
import { Anotar, Radar, type Marcar } from './Radar.tsx';
import { Previsao } from './Previsao.tsx';
import { ehFolha, lerFolha, type Folha } from './folha.ts';
import { FolhaLida } from './FolhaLida.tsx';
import type { ContaAPagar } from './radar.ts';
import { desdeQuandoProcurar, pistasDePagamento, type Saida } from './radarExtrato.ts';
import type { ApiAPagar } from './api.ts';

const prazo = (dias: number) => (dias < 0 ? `venceu há ${-dias === 1 ? '1 dia' : `${-dias} dias`}` : dias === 0 ? 'vence hoje' : `vence em ${dias === 1 ? '1 dia' : `${dias} dias`}`);

/** O texto colado some ao sair da tela; só o que a pessoa mandar guardar fica no radar. Nada é pago nem agendado. */
export function APagar({ api }: { api: ApiAPagar }) {
  // null: ainda carregando ou o banco sem a tabela; 'falha': não dá para afirmar que não há contas.
  const [contas, setContas] = useState<ContaAPagar[] | 'falha' | null>(null);
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const carregar = useCallback(() => api.listar().then(setContas, () => setContas('falha')), [api]);
  useEffect(() => { void carregar(); }, [carregar]);
  // Sem o extrato não há pista; a falha é dita para a falta dela não parecer "nada foi pago".
  const [saidas, setSaidas] = useState<Saida[] | 'falha' | null>(null);
  const desde = Array.isArray(contas) ? desdeQuandoProcurar(contas) : null;
  useEffect(() => {
    if (!desde) return;
    let vale = true;
    api.saidas(desde).then((s) => { if (vale) setSaidas(s); }, () => { if (vale) setSaidas('falha'); });
    return () => { vale = false; };
  }, [api, desde]);
  // Depois de gravar ou recusar, lê de novo: a tela mostra sempre o que está no banco.
  const gravar = async (acao: () => Promise<void>, feito: string) => {
    setOcupado(true); setAviso('');
    let ok = false;
    try { await acao(); ok = true; setAviso(feito); } catch (e) { setAviso(e instanceof Error ? e.message : 'Não foi possível gravar.'); }
    await carregar(); setOcupado(false);
    return ok;
  };
  const marcar: Marcar = (id, acao, pagoEm) => void gravar(() => api.marcar(id, acao, pagoEm), acao === 'pago' ? 'Marcada como paga.' : acao === 'reabrir' ? 'Conta reaberta.' : 'Conta tirada do radar.');
  const pronta = Array.isArray(contas);
  const noRadar = (codigo: string) => (Array.isArray(contas) ? contas.find((c) => !c.removido_em && c.codigo === codigo) : undefined);
  const [texto, setTexto] = useState('');
  const [lendo, setLendo] = useState(false);
  const [semCodigo, setSemCodigo] = useState<string[]>([]);
  const [folha, setFolha] = useState<Folha | null>(null);
  const hoje = hojeEmBrasilia();
  const { unicos, problemas, total, semValor } = conferirLista(texto, hoje);
  const lerArquivos = async (arquivos: File[]) => {
    setLendo(true);
    setSemCodigo([]);
    setFolha(null);
    const falhas: string[] = [];
    const linhasDeFolha: string[] = [];
    for (const arquivo of arquivos) {
      try {
        if (arquivo.size > 10_000_000) throw new Error('maior que 10 MB');
        const { textoDoPdf, linhasDoPdf } = await import('./pdfTexto.ts');
        const linhas = await linhasDoPdf(arquivo);
        if (ehFolha(linhas)) { linhasDeFolha.push(...linhas); continue; }
        const codigos = acharCodigos(await textoDoPdf(arquivo), hoje);
        if (codigos.length) setTexto((t) => [t.trimEnd(), ...codigos].filter(Boolean).join('\n'));
        else falhas.push(`${arquivo.name}: nenhum código legível. PDF digitalizado (foto) não é lido; digite o código.`);
      } catch (e) {
        falhas.push(`${arquivo.name}: não foi possível ler${(e as Error).message === 'maior que 10 MB' ? ' (maior que 10 MB)' : '. Confira se é um PDF sem senha'}.`);
      }
    }
    setSemCodigo(falhas);
    if (linhasDeFolha.length) setFolha(lerFolha(linhasDeFolha));
    setLendo(false);
  };
  return (
    <>
      <p className="fraco">Cole a linha digitável de boletos e guias, uma por linha, para conferir valor, vencimento e repetições antes de pagar no banco. Esta tela não paga nem agenda. Só fica guardado o que você mandar para o radar.</p>
      {aviso && <p role="status">{aviso}</p>}
      <label className="codigos">Ou escolha os PDFs de boletos, guias ou folha (lidos só neste aparelho)<input type="file" accept="application/pdf,.pdf" multiple disabled={lendo}
        onChange={(e) => { const a = [...(e.target.files ?? [])]; e.target.value = ''; if (a.length) void lerArquivos(a); }} /></label>
      {lendo && <p role="status">Lendo o PDF…</p>}
      {semCodigo.length > 0 && <ul className="problemas" role="alert">{semCodigo.map((f, i) => <li key={i}>{f}</li>)}</ul>}
      {folha && <FolhaLida folha={folha} limpar={() => setFolha(null)} />}
      <label className="codigos">Códigos a conferir<textarea rows={5} value={texto} inputMode="numeric" spellCheck={false} autoComplete="off" onChange={(e) => setTexto(e.target.value)} /></label>
      {problemas.length > 0 && (
        <ul className="problemas" role="alert">
          {problemas.map((p) => (
            <li key={p.linha}>Linha {p.linha}: {p.repetido ? `mesmo código da linha ${p.repetido}. Pague uma vez só.` : p.erro}</li>
          ))}
        </ul>
      )}
      {unicos.length > 0 && (
        <>
          <p role="status">
            {unicos.length === 1 ? '1 título conferido' : `${unicos.length} títulos conferidos`}, total <strong>{formatarReais(total)}</strong>
            {semValor > 0 && `, sem contar ${semValor === 1 ? '1 título' : `${semValor} títulos`} sem valor no código`}.
          </p>
          <ul className="conferidos">
            {unicos.map((i) => (
              <li key={i.linha} className={i.vencimento && i.vencimento < hoje ? 'vencido' : ''}>
                <strong>{i.valor == null ? 'Valor não vem no código' : formatarReais(i.valor)}</strong>
                <span>{i.vencimento ? `${formatarData(i.vencimento)}, ${prazo(diasEntre(hoje, i.vencimento))}` : 'Vencimento não vem no código'}</span>
                <span className="fraco">Linha {i.linha}: {i.tipo === 'boleto' ? `boleto do banco ${i.banco}` : 'guia ou conta de consumo'}, final {i.codigo!.slice(-6)}</span>
                {noRadar(i.codigo!) ? <span className="fraco"><strong>Já está no radar</strong>{noRadar(i.codigo!)!.pago_em ? ` e marcada como paga em ${formatarData(noRadar(i.codigo!)!.pago_em!)}. Não pague de novo.` : ', em aberto.'}</span>
                  : pronta && <Anotar codigo={i.codigo!} valor={i.valor} vencimento={i.vencimento} ocupado={ocupado} guardar={(c) => gravar(() => api.guardar(c), 'Guardada no radar.')} />}
              </li>
            ))}
          </ul>
          <p className="fraco">O código não traz o nome de quem recebe. Confira o beneficiário e o valor na tela do banco antes de confirmar.</p>
        </>
      )}
      {contas === 'falha' && <p role="alert">Não foi possível consultar o radar. <button type="button" className="leve" onClick={() => void carregar()}>Tentar de novo</button></p>}
      {Array.isArray(contas) && (
        <>
          <Anotar ocupado={ocupado} guardar={(c) => gravar(() => api.guardar(c), 'Guardada no radar.')} />
          <Previsao api={api} contas={contas} hoje={hoje} />
          {saidas === 'falha' && <p role="alert">Não foi possível ler o extrato para procurar pagamentos destas contas.</p>}
          <Radar contas={contas} hoje={hoje} ocupado={ocupado} marcar={marcar} pistas={Array.isArray(saidas) ? pistasDePagamento(contas, saidas) : undefined} />
        </>
      )}
    </>
  );
}
