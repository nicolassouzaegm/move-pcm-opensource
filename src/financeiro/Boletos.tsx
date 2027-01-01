import {Filtros,filtrosAtivos} from '../ui/Filtros';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { ApiBoletos, EnvioBoleto } from './api.ts';
import { Coluna } from './Coluna.tsx';
import { ordenar, type Colunas, type Ordem } from './ordem.ts';
import { NovoBoleto } from './NovoBoleto.tsx';
import { Aviso } from '../Aviso.tsx';
import { compartilharPdf, podeCompartilharPdf } from '../compartilhar.ts';
import type { Boleto, DadosBoleto, Pagador } from '../../supabase/functions/financeiro/dominio/boleto.ts';
import { formatarReais } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { formatarData, hojeEmBrasilia } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { diaCivil } from '../domain/calendario.mjs';
import { PosicaoBoletos } from './PosicaoBoletos.tsx';
import { faixaDe, lembreteDeCobranca, type Faixa } from './posicao.ts';
import { PagoPorFora } from './PagoPorFora.tsx';
import { desdeQuando, pagosPorFora, type Credito } from './pagoPorFora.ts';

/** Texto e cor de cada situação. As do Inter usam os nomes que ele devolve. */
const SITUACOES: Record<string, [string, string]> = {
  preparado: ['Não emitido', 'recusado'], emitindo: ['Emitindo', 'enviando'], incerto: ['Conferir', 'incerto'], recusado: ['Recusado', 'recusado'],
  EM_PROCESSAMENTO: ['Registrando', 'enviando'], A_RECEBER: ['A receber', 'na_fila'], ATRASADO: ['Atrasado', 'incerto'], RECEBIDO: ['Pago', 'confirmado'],
  MARCADO_RECEBIDO: ['Marcado como pago', 'confirmado'], CANCELADO: ['Cancelado', ''], EXPIRADO: ['Expirado', ''], FALHA_EMISSAO: ['Falha na emissão', 'recusado'], PROTESTO: ['Em protesto', 'incerto'],
};
const chave = (b: Boleto) => (b.estado === 'emitido' ? b.situacao ?? '' : b.estado);
const situacao = (b: Boleto) => SITUACOES[chave(b)] ?? [chave(b), ''];
const emAberto = (b: Boleto) => ['A_RECEBER', 'ATRASADO'].includes(chave(b));
const aConsultar = (b: Boleto) => emAberto(b) || ['emitindo', 'incerto', 'EM_PROCESSAMENTO', 'PROTESTO'].includes(chave(b));
const temPdf = (b: Boleto) => b.estado === 'emitido' && !['EM_PROCESSAMENTO', 'FALHA_EMISSAO', 'CANCELADO', 'EXPIRADO'].includes(chave(b));

type ColunaBoleto = 'numero' | 'cliente' | 'vencimento' | 'valor' | 'situacao';
const COLUNAS: Colunas<Boleto, ColunaBoleto> = {
  numero: (b) => b.numero, cliente: (b) => b.pagador.nome, vencimento: (b) => b.vencimento, valor: (b) => b.valor_centavos, situacao: (b) => situacao(b)[0],
};

export function Boletos({ api }: { api: ApiBoletos }) {
  const [boletos, setBoletos] = useState<Boleto[] | null>(null);
  const [clientes, setClientes] = useState<Pagador[]>([]);
  const [novo, setNovo] = useState<{ base: DadosBoleto | null } | null>(null);
  const [cancelando, setCancelando] = useState('');
  const [busca, setBusca] = useState('');
  const [faixa, setFaixa] = useState<Faixa | null>(null);
  const [ordem, setOrdem] = useState<Ordem<ColunaBoleto> | null>(null);
  const [ocupado, setOcupado] = useState(true);
  const [aviso, setAviso] = useState<{ texto: string; erro: boolean } | null>(null);

  const [erroCarga, setErroCarga] = useState('');
  const [creditos, setCreditos] = useState<Credito[] | null>(null);
  const [semExtrato, setSemExtrato] = useState(false);
  const [podeEnviar] = useState(podeCompartilharPdf);
  // Falha na leitura: o aviso diz que não dá para afirmar que o boleto nunca foi enviado.
  const [envios, setEnvios] = useState<EnvioBoleto[] | 'falha'>([]);
  const lerEnvios = useCallback(() => api.envios().then(setEnvios, () => setEnvios('falha')), [api]);
  useEffect(() => { void lerEnvios(); }, [lerEnvios]);
  const anotar = (b: Boleto, tipo: EnvioBoleto['tipo']) => api.anotarEnvio(b.id, tipo).then(lerEnvios, () => setAviso({ texto: 'Não foi possível anotar o envio. Anote por fora para não repetir.', erro: true }));
  const [pronto, setPronto] = useState<{ id: string; arquivo: File } | null>(null);

  /** Executa, relê a lista e mostra o resultado. Devolve false se falhou. */
  const fazer = useCallback(async (acao: () => Promise<unknown>, sucesso?: string) => {
    setOcupado(true);
    setAviso(null);
    let falha = '';
    try { await acao(); } catch (e) { falha = e instanceof Error ? e.message : 'Não foi possível concluir.'; }
    // Mesmo após uma falha, a tela deve mostrar o que está guardado.
    let semLeitura = '';
    try { setBoletos((await api.listar()).sort((a, b) => b.numero.localeCompare(a.numero))); } catch (e) { semLeitura = e instanceof Error ? e.message : 'Não foi possível ler os boletos.'; }
    setErroCarga(semLeitura);
    setOcupado(false);
    if (falha) setAviso({ texto: falha, erro: true });
    else if (sucesso) setAviso({ texto: semLeitura ? `${sucesso} A lista não foi atualizada; não repita a operação.` : sucesso, erro: false });
    return !falha;
  }, [api]);
  const atualizar = useCallback(async () => {
    const falhas = await api.atualizar();
    if (falhas) throw new Error(`${falhas === 1 ? 'Um boleto não pôde' : `${falhas} boletos não puderam`} ser consultado${falhas === 1 ? '' : 's'} no Inter. Tente de novo em um minuto.`);
  }, [api]);

  const abrir = useCallback(() => fazer(async () => {
    setClientes(await api.clientes());
    if ((await api.listar()).some(aConsultar)) await atualizar();
  }), [api, fazer, atualizar]);
  useEffect(() => { void abrir(); }, [abrir]);
  const desde = boletos && desdeQuando(boletos);
  useEffect(() => {
    if (!desde) return;
    let valendo = true;
    api.creditos(desde).then((c) => { if (valendo) { setCreditos(c); setSemExtrato(false); } }, () => { if (valendo) setSemExtrato(true); });
    return () => { valendo = false; };
  }, [api, desde, boletos]);
  const tentar = <button type="button" className="leve" disabled={ocupado} onClick={() => void abrir()}>Tentar de novo</button>;

  if (!boletos) return erroCarga && !ocupado ? <Aviso erro texto={`Não foi possível carregar os boletos. ${erroCarga}`}>{tentar}</Aviso> : <p role="status">Carregando…</p>;

  const arquivo = async (b: Boleto) => {
    const bytes = Uint8Array.from(atob(await api.pdf(b.id)), (c) => c.charCodeAt(0));
    return new File([bytes], `Boleto ${b.numero} ${b.pagador.nome.replace(/[\\/:*?"<>|]/g, ' ')}.pdf`, { type: 'application/pdf' });
  };
  const enviar = async (b: Boleto) => {
    const guardado = pronto?.id === b.id ? pronto.arquivo : null;
    setPronto(null);
    const abrirEnvio = async (pdf: File) => {
      const r = await compartilharPdf(pdf);
      if (r === 'tocar') setPronto({ id: b.id, arquivo: pdf });
      if (r === 'aberto') void anotar(b, 'pdf');
    };
    // Já preparado: abre no próprio toque, sem reler a lista.
    if (guardado) await abrirEnvio(guardado).catch((e: Error) => setAviso({ texto: e.message, erro: true }));
    else await fazer(async () => abrirEnvio(await arquivo(b)));
  };
  const baixar = (b: Boleto) => fazer(async () => {
    const pdf = await arquivo(b);
    const url = URL.createObjectURL(pdf);
    const link = document.createElement('a');
    link.href = url;
    link.download = pdf.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  });
  const emitir = (b: Boleto) => fazer(() => api.emitir(b.id), 'Solicitação enviada. Confira a situação no Inter antes de baixar o PDF.');
  const cancelar = async (b: Boleto, e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const motivo = String(new FormData(e.currentTarget).get('motivo'));
    if (await fazer(() => api.cancelar(b.id, motivo), 'Cancelamento pedido ao Inter.')) setCancelando('');
  };

  const hoje = hojeEmBrasilia();
  const procurado = busca.trim().toLowerCase();
  const visiveis = boletos.filter((b) => !faixa || faixaDe(b, hoje) === faixa).filter((b) => !procurado || `${b.numero} ${b.pagador.nome} ${b.pagador.documento}`.toLowerCase().includes(procurado));
  return (
    <>
      <div className="barra">
        <button disabled={ocupado} onClick={() => { setAviso(null); setNovo({ base: null }); }}>Novo boleto</button>
        {boletos.some((b) => b.estado === 'emitido' || b.estado === 'incerto')
          ? <button className="leve" disabled={ocupado} onClick={() => void fazer(atualizar, 'Situação atualizada com o Inter.')}>{ocupado ? 'Aguarde…' : 'Atualizar situação'}</button>
          : <button className="leve" disabled={ocupado} onClick={() => void fazer(api.testar, 'O Inter aceitou o acesso para emitir boletos.')}>{ocupado ? 'Aguarde…' : 'Testar acesso ao Inter'}</button>}
        {boletos.length > 0 && <Filtros ativos={filtrosAtivos(busca,faixa)} limpar={()=>{setBusca('');setFaixa(null)}}><input type="search" aria-label="Buscar boleto" placeholder="Buscar por cliente ou número" value={busca} onChange={(e) => setBusca(e.target.value)} /></Filtros>}
      </div>
      {aviso && <Aviso texto={aviso.texto} erro={aviso.erro} />}
      {boletos.length > 0 && <PosicaoBoletos boletos={boletos} hoje={hoje} faixa={faixa} escolher={setFaixa} cliente={(documento) => { setFaixa(null); setBusca(documento); }} />}
      {semExtrato ? <Aviso erro texto="Não foi possível comparar os boletos em aberto com o extrato. Confira no banco antes de cobrar." /> : <PagoPorFora boletos={boletos} creditos={creditos ?? []} />}
      {envios === 'falha' && <Aviso erro texto="Não foi possível consultar o que já foi enviado. Confira antes de cobrar de novo." />}
      {erroCarga && <Aviso erro texto={`A lista pode estar desatualizada. ${erroCarga}`}>{tentar}</Aviso>}
      {novo && (
        <NovoBoleto key={novo.base ? JSON.stringify(novo.base) : 'novo'} base={novo.base} boletos={boletos} clientes={clientes} ocupado={ocupado} fechar={() => setNovo(null)}
          emitir={async (id, dados) => {
            await fazer(async () => {
              await api.criar(id, dados);
              // Daqui em diante o boleto já está na lista, com o resultado.
              setNovo(null);
              await api.emitir(id);
            }, 'Solicitação enviada. Confira a situação no Inter antes de baixar o PDF.');
          }} />
      )}
      {visiveis.length === 0 ? <p className="vazio">{boletos.length ? 'Nenhum boleto encontrado.' : 'Nenhum boleto emitido por aqui.'}</p> : (
        <table className="boletos">
          <thead>
            <tr>
              <Coluna id="numero" nome="Número" desc ordem={ordem} mudar={setOrdem} />
              <Coluna id="cliente" nome="Cliente" ordem={ordem} mudar={setOrdem} />
              <Coluna id="vencimento" nome="Vencimento" ordem={ordem} mudar={setOrdem} />
              <Coluna id="valor" nome="Valor" numero ordem={ordem} mudar={setOrdem} />
              <Coluna id="situacao" nome="Situação" ordem={ordem} mudar={setOrdem} />
              <th />
            </tr>
          </thead>
          <tbody>
            {ordenar(visiveis, COLUNAS, ordem).map((b) => (
              <tr key={b.id}>
                <td>{b.numero}</td>
                <td>{b.pagador.nome}</td>
                <td>{formatarData(b.vencimento)}</td>
                <td className="numero">{formatarReais(b.valor_centavos)}</td>
                <td>
                  <span className={`selo ${situacao(b)[1]}`}>{situacao(b)[0]}</span>
                  {chave(b) === 'RECEBIDO' && b.recebido_centavos !== null && <span className="fraco bloco">{formatarReais(b.recebido_centavos)}{b.situacao_em && ` em ${formatarData(b.situacao_em)}`}</span>}
                  {b.cancelar_motivo && emAberto(b) && <span className="fraco bloco">Cancelamento pedido</span>}
                  {Array.isArray(envios) && (['lembrete', 'pdf'] as const).map((tipo) => {
                    const feitos = envios.filter((e) => e.boleto === b.id && e.tipo === tipo).map((e) => e.quando).sort();
                    return feitos.length > 0 && <span key={tipo} className="fraco bloco">{tipo === 'lembrete' ? 'Lembrete copiado' : 'PDF compartilhado'} em {formatarData(diaCivil(feitos[feitos.length - 1]))}{feitos.length > 1 && ` (${feitos.length} vezes)`}</span>;
                  })}
                  {b.erro && <span className="fraco bloco">{b.erro}</span>}
                </td>
                <td>
                  <div className="botoes">
                    {temPdf(b) && <button className="pequeno" disabled={ocupado} onClick={() => void baixar(b)}>Baixar PDF</button>}
                    {temPdf(b) && podeEnviar && <button className="leve pequeno" disabled={ocupado} onClick={() => void enviar(b)}>{pronto?.id === b.id ? 'Enviar agora' : 'Enviar PDF'}</button>}
                    {b.linha_digitavel && emAberto(b) && <button className="leve pequeno" onClick={() => void navigator.clipboard.writeText(b.linha_digitavel!).then(
                      () => setAviso({ texto: 'Linha digitável copiada.', erro: false }), () => setAviso({ texto: `Copie a linha digitável: ${b.linha_digitavel}`, erro: false }))}>Copiar código</button>}
                    {['ATRASADO', 'PROTESTO'].includes(chave(b)) && <button className="leve pequeno" onClick={() => {
                      // Sem o extrato, ou com entrada do mesmo pagador, a pessoa precisa conferir antes de cobrar.
                      const conferir = semExtrato || !creditos ? ' Atenção: o extrato não foi conferido.' : pagosPorFora(boletos, creditos).some((a) => a.boleto.id === b.id) ? ' Atenção: há entrada deste pagador no extrato; confira antes de enviar.' : '';
                      const texto = lembreteDeCobranca(b);
                      void navigator.clipboard.writeText(texto).then(
                        () => { setAviso({ texto: `Lembrete copiado.${conferir}`, erro: !!conferir }); void anotar(b, 'lembrete'); },
                        () => setAviso({ texto: `Copie o lembrete: ${texto}${conferir}`, erro: !!conferir }));
                    }}>Copiar lembrete</button>}
                    {b.estado === 'preparado' && <button className="pequeno" disabled={ocupado} onClick={() => void emitir(b)}>Emitir</button>}
                    {b.estado === 'preparado' && <button className="leve pequeno" disabled={ocupado} onClick={() => void fazer(() => api.descartar(b.id), 'Boleto descartado.')}>Descartar</button>}
                    {['emitido', 'recusado'].includes(b.estado) && <button className="leve pequeno" disabled={ocupado} onClick={() => { setAviso(null); setNovo({ base: b }); scrollTo({ top: 0 }); }}>Usar de novo</button>}
                    {emAberto(b) && cancelando !== b.id && <button className="leve pequeno" disabled={ocupado} onClick={() => setCancelando(b.id)}>Cancelar</button>}
                  </div>
                  {cancelando === b.id && (
                    <form className="resolver" onSubmit={(e) => void cancelar(b, e)}>
                      <label>Por que cancelar este boleto?<input name="motivo" required minLength={3} maxLength={50} autoFocus /></label>
                      <div className="botoes">
                        <button disabled={ocupado}>Cancelar no Inter</button>
                        <button type="button" className="leve" onClick={() => setCancelando('')}>Voltar</button>
                      </div>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
