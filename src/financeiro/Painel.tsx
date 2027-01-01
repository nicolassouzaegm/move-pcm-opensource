import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ApiPainel, DadosPainel, NomeEnsinado } from './api.ts';
import { Coluna } from './Coluna.tsx';
import { Aviso } from '../Aviso.tsx';
import { DataTable, FaixaAlertas, NaTopbar, ScopeBadge, StatCard, StatDestaque, StatGrid, type Alerta, type ColunaTabela, type Nivel } from '../ui/index.ts';
import { ordenar, type Colunas, type Ordem } from './ordem.ts';
import { ordenarCategorias } from './Extrato.tsx';
import { BarrasPorMes, CadaCemReais } from './GraficosPainel.tsx';
import { Detalhe } from './Detalhe.tsx';
import { ResultadoMensal } from './ResultadoMensal.tsx';
import {
  equilibrio, fechados, folego, foraDasVendas, inteiro, media, montarLivro, nomeDoMes, parte, pequenos, porCategoria, porCliente,
  recorrentes, recortar, recorte, resultado, semCategoria, SEM_CATEGORIA, sinais, somar,
  type IdIndicador, type Cliente, type Escolha, type LinhaCategoria, type Livro, type Recorrente, type Sinal, type Tipo,
} from './painel.ts';
import { formatarReais } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { formatarData, hojeEmBrasilia } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { INICIO_HISTORICO } from '../../supabase/functions/financeiro/dominio/periodoHistorico.ts';

const UMA_HORA = 3_600_000;
const NOME_TIPO: Record<Tipo, string> = { variavel: 'Varia com os serviços', imposto: 'Imposto', equipe: 'Equipe', estrutura: 'Fixo', socios: 'Sócios', fora: 'Fora da conta' };
const NIVEL: Record<Sinal, Nivel> = { bom: 'positivo', atencao: 'atencao', ruim: 'cuidado' };

/** Sem centavos: no painel interessa o tamanho, não o troco. */
const reais = (centavos: number) => (Math.round(centavos / 100) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const porcento = (p: number | null) => (p === null ? '–' : `${Math.round(p * 100)}%`);
const comSinal = (centavos: number) => `${centavos > 0 ? '+' : ''}${reais(centavos)}`;

export function Painel({ api }: { api: ApiPainel }) {
  const [dados, setDados] = useState<DadosPainel | null>(null);
  const [ocupado, setOcupado] = useState(true);
  const [falha, setFalha] = useState('');

  const fazer = useCallback(async (acao: () => Promise<unknown>) => {
    setOcupado(true);
    setFalha('');
    let erro = '';
    try { await acao(); } catch (e) { erro = e instanceof Error ? e.message : 'Não foi possível atualizar.'; }
    // Mesmo após uma falha, a tela deve mostrar o que está guardado.
    try { setDados(await api.carregar()); } catch (e) { erro ||= e instanceof Error ? e.message : 'Não foi possível ler os dados.'; }
    setFalha(erro);
    setOcupado(false);
    return !erro;
  }, [api]);

  useEffect(() => {
    void fazer(async () => {
      const guardados = await api.carregar();
      setDados(guardados);
      const { saldo_em } = guardados.estado;
      if (!saldo_em || Date.now() - Date.parse(saldo_em) > UMA_HORA) await api.atualizar();
    });
  }, [api, fazer]);

  const livro = useMemo(() => dados && montarLivro(dados), [dados]);
  // Tentar de novo só lê; buscar no Inter continua no botão Atualizar.
  const aviso = falha && <Aviso erro texto={falha}><button type="button" className="leve" disabled={ocupado} onClick={() => void fazer(async () => {})}>Tentar de novo</button></Aviso>;
  if (!dados || !livro) return aviso || <p role="status">Carregando…</p>;
  if (!livro.meses.length) return <>{aviso}<p className="vazio">{ocupado ? 'Buscando o extrato no Inter…' : 'Ainda não há movimentações para mostrar.'}</p></>;
  return (
    <Conteudo dados={dados} livro={livro} ocupado={ocupado} aviso={aviso}
      atualizar={() => void fazer(() => api.atualizar())} ensinar={(n) => fazer(() => api.ensinar(n))} />
  );
}

function Conteudo({ dados, livro, ocupado, aviso, atualizar, ensinar }: {
  dados: DadosPainel; livro: Livro; ocupado: boolean; aviso: ReactNode; atualizar: () => void; ensinar: (n: NomeEnsinado) => Promise<boolean>;
}) {
  const hoje = hojeEmBrasilia();
  const prontos = fechados(livro, hoje);
  // Nos primeiros dias do mês quase nada aconteceu: abre no mês que fechou.
  const [escolha, setEscolha] = useState<Escolha>(() => (Number(hoje.slice(8)) <= 7 && prontos.length ? prontos.at(-1)! : livro.meses.at(-1)!));

  const v = useMemo(() => {
    const r = recorte(livro, escolha, hoje);
    const atual = recortar(livro, r.atual);
    const contas = resultado(atual);
    const saldo = dados.estado.saldo_centavos;
    return {
      r, atual, contas, saldo,
      antes: { recebido: media(livro, r.referencia, (l) => resultado(l).recebido), custos: media(livro, r.referencia, (l) => resultado(l).custos) },
      minimo: equilibrio(livro, hoje), dias: folego(livro, saldo, hoje),
      categorias: porCategoria(livro, r), clientes: porCliente(atual), pequenos: pequenos(atual),
      porMes: livro.meses.slice(-12).map((mes) => ({ mes, ...resultado(recortar(livro, inteiro(mes))) })),
      estimado: parte(somar(atual.saidas.filter((s) => s.estimada && s.categoria), (s) => s.valor), somar(atual.saidas, (s) => s.valor)) ?? 0,
    };
  }, [livro, escolha, hoje, dados.estado.saldo_centavos]);
  const repetidas = useMemo(() => recorrentes(livro, hoje), [livro, hoje]);
  const [detalhado, setDetalhado] = useState<IdIndicador | null>(null);
  const [linha, setLinha] = useState<{ id: 'categoria' | 'pagador'; alvo: string } | null>(null);
  const { r, contas, minimo, dias } = v;
  const margem = parte(contas.sobra, contas.recebido);
  const maior = v.clientes.find((c) => c.identificado);
  const retirada = contas.socios <= 0 ? null : contas.sobra > 0 ? contas.socios / contas.sobra : Infinity;
  const comparado = r.referencia.length === 0 ? '' : r.meses > 1 ? `os ${r.meses} meses anteriores`
    : `${r.referencia.length === 1 ? 'o mês anterior' : `a média dos ${r.referencia.length} meses anteriores`}${r.aberto ? ' até o mesmo dia' : ''}`;
  const faltaHistorico = !dados.estado.historico_inicio || dados.estado.historico_inicio > INICIO_HISTORICO;

  return (
    <div className="painel" aria-busy={ocupado}>
      <NaTopbar>
        <label className="mv-controle">Período
          <select className="mv-campo" value={escolha} onChange={(e) => setEscolha(e.target.value)}>
            {[...livro.meses].reverse().map((m) => <option key={m} value={m}>{nomeDoMes(m)}{m === hoje.slice(0, 7) ? ' (em andamento)' : ''}</option>)}
            {prontos.length >= 3 && <option value="ultimos-3">Últimos 3 meses fechados</option>}
            {prontos.length > 3 && <option value="ultimos-12">Últimos {Math.min(12, prontos.length)} meses fechados</option>}
          </select>
        </label>
        <button type="button" className="mv-botao mv-botao-leve" disabled={ocupado} onClick={atualizar}>{ocupado ? 'Atualizando…' : 'Atualizar'}</button>
      </NaTopbar>
      {faltaHistorico && <p className="fraco">{ocupado ? 'Buscando os meses anteriores no Inter. Só acontece na primeira vez.' : `Meses anteriores incompletos. ${dados.estado.erro ?? 'Clique em Atualizar.'}`}</p>}
      {aviso}

      <StatDestaque>
        <StatCard variante="hero" abrir={() => setDetalhado('sobra')} titulo="Sobra da operação" valor={reais(contas.sobra)} nivel={margem === null ? undefined : NIVEL[sinais.margem(margem)]}
          nota={<>{margem === null ? 'Sem entradas no período' : `Margem de ${porcento(margem)}: ${contas.sobra >= 0 ? `de cada R$ 100, sobram R$ ${Math.round(margem * 100)}` : `para cada R$ 100 que entram, faltam R$ ${Math.round(-margem * 100)}`}`}. Antes das retiradas dos sócios.</>}
          escopo={<ScopeBadge rotulo="Período">{r.nome}{r.aberto && ', até agora'}</ScopeBadge>}
          ajuda="O que entrou de clientes menos os custos. É daqui que saem a retirada dos sócios, a reserva e os investimentos. Referência geral em serviços: 15% ou mais é confortável, abaixo de 5% é apertado." />
        <StatCard variante="hero" abrir={() => setDetalhado('saldo')} titulo="Dinheiro no banco" valor={v.saldo === null ? null : reais(v.saldo)} nivel={dias === null ? undefined : NIVEL[sinais.folego(dias)]}
          nota={dias === null ? 'Ainda sem meses fechados para calcular os dias de cobertura' : <><b>{dias} {dias === 1 ? 'dia' : 'dias'} de cobertura</b>: paga os custos por esse tempo se nada entrar</>}
          escopo={dados.estado.saldo_em && <ScopeBadge rotulo="Saldo no Inter">{new Date(dados.estado.saldo_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</ScopeBadge>}
          ajuda="Saldo de agora na conta do Inter, sem contar o que está aplicado. O número de dias se chama fôlego de caixa. Uma reserva de um a três meses de custos protege de atraso de cliente." />
      </StatDestaque>

      <FaixaAlertas alertas={alertas({ contas, retirada, dias, maior, categorias: v.categorias, comparado, aSair: r.aberto ? somar(repetidas.filter((x) => !x.pagoEm), (x) => x.media) : 0 })} />

      <StatGrid>
        <StatCard variante="compact" abrir={() => setDetalhado('recebido')} titulo="Entrou de clientes" valor={reais(contas.recebido)} nota={<Mudanca valor={contas.recebido} antes={v.antes.recebido} comparado={comparado} subirEBom />}
          ajuda="Soma do que os clientes pagaram e caiu no Inter. Resgate de aplicação, devolução e dinheiro que volta de sócio ou funcionário não contam como venda." />
        <StatCard variante="compact" abrir={() => setDetalhado('custos')} titulo="Custos da empresa" valor={reais(contas.custos)} nota={<Mudanca valor={contas.custos} antes={v.antes.custos} comparado={comparado} />}
          ajuda="Tudo que a empresa gastou para funcionar, impostos incluídos. Não entram as retiradas dos sócios nem o dinheiro aplicado em fundos ou consórcio." />
        <StatCard variante="compact" abrir={minimo ? () => setDetalhado('minimo') : undefined} titulo="Mínimo para não ter prejuízo" valor={minimo ? `${reais(minimo.minimo)}/mês` : null}
          nota={!minimo ? 'Precisa de ao menos um mês fechado' : r.meses === 1
            ? <><Medidor valor={contas.recebido / minimo.minimo} />{contas.recebido >= minimo.minimo ? 'Já passou do mínimo neste mês' : `${r.aberto ? 'Faltam' : 'Faltaram'} ${reais(minimo.minimo - contas.recebido)}`}</>
            : `Com as retiradas dos sócios: ${reais(minimo.comSocios)}`}
          ajuda={`Também chamado de ponto de equilíbrio: quanto precisa entrar por mês para pagar todos os custos. Usa a média ${minimo?.meses === 1 ? 'do último mês fechado' : `dos últimos ${minimo?.meses ?? 3} meses fechados`}.${minimo ? ` Para pagar também as retiradas dos sócios no ritmo atual, precisam entrar ${reais(minimo.comSocios)}.` : ''}`} />
        <StatCard variante="compact" abrir={() => setDetalhado('socios')} titulo="Retirada dos sócios" valor={reais(contas.socios)} nivel={retirada === null ? undefined : NIVEL[sinais.socios(retirada)]}
          nota={retirada === null ? contas.socios < 0 ? 'Os sócios colocaram mais do que retiraram' : 'Nenhuma retirada' : retirada === Infinity ? 'A operação não deixou sobra para retirar' : `${porcento(retirada)} do que sobrou`}
          ajuda="Quanto foi para os sócios, já descontado o que eles devolveram, comparado com a sobra da operação. Acima de 100%, a retirada saiu da reserva da empresa, não do resultado do período." />
        <StatCard variante="compact" abrir={() => setDetalhado('equipe')} titulo="Peso da equipe" valor={contas.recebido > 0 ? porcento(parte(contas.equipe, contas.recebido)) : null} nivel={contas.recebido > 0 ? NIVEL[sinais.equipe(contas.equipe / contas.recebido)] : undefined}
          nota={`${reais(contas.equipe)} em salários e benefícios`}
          ajuda="Quanto do que entrou foi para salários e benefícios. Se sobe mês a mês, a equipe está crescendo mais rápido que as vendas. Impostos da folha aparecem em Impostos; parceiros, em Serviços Terceirizados." />
        <StatCard variante="compact" abrir={() => setDetalhado('imposto')} titulo="Peso dos impostos" valor={contas.recebido > 0 ? porcento(parte(contas.imposto, contas.recebido)) : null} nota={`${reais(contas.imposto)} pagos`}
          ajuda="Impostos pagos divididos pelo que entrou. O imposto pago agora costuma ser das vendas do mês passado, então olhe melhor em três meses. Se subir sem as vendas subirem, vale perguntar ao contador." />
        <StatCard variante="compact" abrir={maior ? () => setDetalhado('cliente') : undefined} titulo="Maior cliente" valor={maior ? porcento(maior.parte) : null} nivel={maior ? NIVEL[sinais.cliente(maior.parte)] : undefined} nota={maior?.nome ?? 'Nenhum cliente identificado'}
          ajuda="Quanto do dinheiro veio de um cliente só. Acima de 30%, perder esse cliente coloca a empresa em risco. Boletos ficam de fora, porque o extrato não diz quem pagou." />
        <StatCard variante="compact" abrir={() => setDetalhado('pequenos')} titulo="Gastos pequenos" valor={reais(v.pequenos.total)} nota={`${v.pequenos.quantos} despesas de até R$ 50`}
          ajuda="O gasto formiga. Cada um parece pouco, mas juntos pesam, e cada um dá trabalho para lançar e conferir." />
      </StatGrid>

      <Movimentacoes key={escolha} livro={v.atual} />

      <div className="colunas">
        <CadaCemReais contas={contas} reais={reais} />
        <BarrasPorMes meses={v.porMes} escolhido={escolha} escolher={setEscolha} reais={reais} hoje={hoje} />
      </div>

      <ResultadoMensal livro={livro} hoje={hoje} saldo={v.saldo} />
      <Custos linhas={v.categorias} comparado={comparado} estimado={v.estimado} ver={(alvo) => setLinha({ id: 'categoria', alvo })} />
      <Recorrentes linhas={repetidas} mes={nomeDoMes(hoje.slice(0, 7))} />
      <Clientes linhas={v.clientes} ver={(alvo) => setLinha({ id: 'pagador', alvo })} />
      <Ensinar dados={dados} livro={v.atual} ocupado={ocupado} ensinar={ensinar} />
      {detalhado && <Detalhe id={detalhado} livro={livro} periodo={r.atual} hoje={hoje} saldo={v.saldo} fechar={() => setDetalhado(null)} />}
      {linha && <Detalhe {...linha} livro={livro} periodo={r.atual} hoje={hoje} saldo={v.saldo} fechar={() => setLinha(null)} />}
      <p className="fraco">O painel conta o dinheiro no dia em que entra ou sai da conta do Inter. Serviço feito e ainda não pago não aparece. Para impostos e balanço, vale o contador.</p>
    </div>
  );
}

function alertas({ contas, retirada, dias, maior, categorias, comparado, aSair }: {
  contas: ReturnType<typeof resultado>; retirada: number | null; dias: number | null; maior: Cliente | undefined; categorias: LinhaCategoria[]; comparado: string; aSair: number;
}): Alerta[] {
  const lista: Alerta[] = [];
  const por = (nivel: Alerta['nivel'], texto: string) => lista.push({ nivel, texto });
  if (retirada !== null && retirada > 1) por('cuidado', `Os sócios retiraram ${reais(contas.socios)}, mais do que os ${reais(Math.max(0, contas.sobra))} que sobraram.`);
  if (dias !== null && dias < 30) por('cuidado', `O dinheiro no banco paga só ${dias} ${dias === 1 ? 'dia' : 'dias'} de custos. Vale montar uma reserva aos poucos.`);
  if (aSair > 0) por('atencao', `Ainda devem sair cerca de ${reais(aSair)} em contas que se repetem todo mês.`);
  const subiu = categorias.filter((c) => c.nome !== SEM_CATEGORIA && c.diferenca !== null && c.antes! > 0 && c.diferenca >= 300_00 && c.diferenca / c.antes! >= 0.2)
    .sort((a, b) => b.diferenca! - a.diferenca!)[0];
  if (subiu) por('atencao', `${subiu.nome} foi o custo que mais subiu: ${reais(subiu.diferenca!)} acima d${comparado}.`);
  if (maior && maior.parte > 0.3) por('atencao', `${porcento(maior.parte)} do dinheiro veio de um cliente só: ${maior.nome}.`);
  const perdido = categorias.find((c) => c.nome === SEM_CATEGORIA);
  if (perdido && perdido.parte > 0.1) por('atencao', `${porcento(perdido.parte)} dos custos estão sem categoria. Dê nome a eles no fim da página.`);
  return lista;
}

type Movimento = { id: string; data: string; nome: string; tipo: string; valor: number };
const MOVIMENTOS: ColunaTabela<Movimento>[] = [
  { id: 'nome', titulo: 'Descrição', celula: (m) => m.nome, ordem: (m) => m.nome },
  { id: 'data', titulo: 'Data', celula: (m) => formatarData(m.data), tipo: 'data', ordem: (m) => m.data },
  { id: 'tipo', titulo: 'Categoria', celula: (m) => m.tipo, ordem: (m) => m.tipo },
  { id: 'valor', titulo: 'Valor', celula: (m) => formatarReais(m.valor), tipo: 'numero', ordem: (m) => m.valor },
];
const PRIMEIRAS = 5;

/** As mesmas linhas que formam os indicadores do período, sem consulta nova. */
function Movimentacoes({ livro }: { livro: Livro }) {
  const [todas, setTodas] = useState(false);
  const linhas = useMemo(() => [
    ...livro.entradas.map((e, i): Movimento => ({ id: `e${i}`, data: e.data, nome: e.nome, tipo: e.cliente ? 'Pagamento de cliente' : e.socio ? 'Devolução de sócio' : 'Outra entrada', valor: e.valor })),
    ...livro.saidas.map((x, i): Movimento => ({ id: `s${i}`, data: x.data, nome: x.nome, tipo: x.categoria ? x.categoria + (x.estimada ? ' (estimada)' : '') : SEM_CATEGORIA, valor: -x.valor })),
  ].sort((a, b) => b.data.localeCompare(a.data)), [livro]);
  return (
    <section className="movimentacoes">
      <h3>Movimentações</h3>
      <p className="fraco">{linhas.length > PRIMEIRAS && !todas ? `As ${PRIMEIRAS} mais recentes de ${linhas.length}.` : `${linhas.length} no período.`}</p>
      <DataTable rotulo="Movimentações" colunas={MOVIMENTOS} linhas={todas ? linhas : linhas.slice(0, PRIMEIRAS)} chave={(m) => m.id} vazio="Nenhuma movimentação neste período." />
      {linhas.length > PRIMEIRAS && <button type="button" className="mv-botao mv-botao-leve" onClick={() => setTodas(!todas)}>{todas ? 'Mostrar só as recentes' : `Mostrar todas (${linhas.length})`}</button>}
    </section>
  );
}

function Mudanca({ valor, antes, comparado, subirEBom = false }: { valor: number; antes: number | null; comparado: string; subirEBom?: boolean }) {
  const p = antes === null ? null : parte(valor - antes, antes);
  if (p === null) return <>Ainda sem meses anteriores para comparar</>;
  if (Math.abs(p) < 0.02) return <>Igual {comparado.startsWith('a ') ? `à${comparado.slice(1)}` : `a${comparado}`}</>;
  return <><b className={p > 0 === subirEBom ? 'melhor' : 'pior'}>{p > 0 ? '▲' : '▼'} {porcento(Math.abs(p))}</b> {p > 0 ? 'acima d' : 'abaixo d'}{comparado}</>;
}

const Medidor = ({ valor }: { valor: number }) => (
  <span className="medidor" role="img" aria-label={`${porcento(valor)} do mínimo`}><span style={{ width: `${Math.min(100, valor * 100)}%` }} /></span>
);

type ColunaCusto = 'nome' | 'tipo' | 'valor' | 'parte' | 'antes' | 'diferenca';
const CUSTOS: Colunas<LinhaCategoria, ColunaCusto> = { nome: (c) => c.nome, tipo: (c) => (c.nome === SEM_CATEGORIA ? null : NOME_TIPO[c.tipo]), valor: (c) => c.valor, parte: (c) => c.parte, antes: (c) => c.antes, diferenca: (c) => c.diferenca };

function Custos({ linhas, comparado, estimado, ver }: { linhas: LinhaCategoria[]; comparado: string; estimado: number; ver: (categoria: string) => void }) {
  const [ordem, setOrdem] = useState<Ordem<ColunaCusto> | null>(null);
  const [aberta, setAberta] = useState('');
  const maior = Math.max(1, ...linhas.map((l) => l.valor));
  const coluna = { ordem, mudar: setOrdem };
  return (
    <section className="bloco-tabela">
      <h3>Para onde vai o dinheiro</h3>
      <p className="fraco">{comparado ? `Comparação com ${comparado}. ` : ''}Clique na categoria para ver quem recebeu.{estimado >= 0.01 && ` ${porcento(estimado)} do valor que saiu foi categorizado por estimativa, pelo nome de quem recebeu.`}</p>
      <table className="custos">
        <thead><tr>
          <Coluna id="nome" nome="Categoria" {...coluna} /><Coluna id="tipo" nome="Tipo" {...coluna} /><Coluna id="valor" nome="Valor" desc numero {...coluna} />
          <Coluna id="parte" nome="Parte dos custos" desc {...coluna} />
          {comparado && <><Coluna id="antes" nome="Antes" desc numero {...coluna} /><Coluna id="diferenca" nome="Diferença" desc numero {...coluna} /></>}
        </tr></thead>
        <tbody>
          {ordenar(linhas, CUSTOS, ordem).map((l) => (
            <Fragment key={l.nome}>
              <tr>
                <td><button className="abrir" aria-expanded={aberta === l.nome} onClick={() => setAberta(aberta === l.nome ? '' : l.nome)}>{aberta === l.nome ? '▾' : '▸'} {l.nome}</button></td>
                <td className="fraco">{l.nome === SEM_CATEGORIA ? 'A definir' : NOME_TIPO[l.tipo]}</td>
                <td className="numero">{formatarReais(l.valor)}</td>
                <td><span className="fatia"><span style={{ width: `${(100 * l.valor) / maior}%` }} /></span>{porcento(l.parte)}</td>
                {comparado && <>
                  <td className="numero fraco" data-nome="Antes">{formatarReais(l.antes ?? 0)}</td>
                  <td className="numero" data-nome="Diferença">{comSinal(l.diferenca ?? 0)}</td>
                </>}
              </tr>
              {aberta === l.nome && (
                <tr className="quem"><td colSpan={comparado ? 6 : 4}>
                  {l.fornecedores.length === 0 ? 'Nenhum gasto neste período.' : <><button type="button" className="leve pequeno" aria-haspopup="dialog" onClick={() => ver(l.nome)}>Ver lançamentos</button><ul className="lista">
                    {l.fornecedores.slice(0, 15).map((f) => <li key={f.nome}><span>{f.nome} <span className="fraco">{f.vezes > 1 && `${f.vezes} vezes`}</span></span><span className="numero">{formatarReais(f.valor)}</span></li>)}
                    {l.fornecedores.length > 15 && <li><span className="fraco">Outros {l.fornecedores.length - 15}</span><span className="numero">{formatarReais(somar(l.fornecedores.slice(15), (f) => f.valor))}</span></li>}
                  </ul></>}
                </td></tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </section>
  );
}

type ColunaRecorrente = 'nome' | 'categoria' | 'media' | 'ultimo' | 'variacao' | 'pagoEm';
const RECORRENTES: Colunas<Recorrente, ColunaRecorrente> = { nome: (c) => c.nome, categoria: (c) => c.categoria, media: (c) => c.media, ultimo: (c) => c.ultimo, variacao: (c) => c.variacao, pagoEm: (c) => c.pagoEm };

function Recorrentes({ linhas, mes }: { linhas: Recorrente[]; mes: string }) {
  const [ordem, setOrdem] = useState<Ordem<ColunaRecorrente> | null>(null);
  if (!linhas.length) return null;
  const coluna = { ordem, mudar: setOrdem };
  const faltam = linhas.filter((l) => !l.pagoEm);
  return (
    <section className="bloco-tabela">
      <h3>Contas que se repetem todo mês</h3>
      <p className="fraco">Somam cerca de {reais(somar(linhas, (l) => l.media))} por mês. {faltam.length ? `Em ${mes}, ${faltam.length === 1 ? 'uma ainda não saiu' : `${faltam.length} ainda não saíram`} da conta: cerca de ${reais(somar(faltam, (l) => l.media))}.` : `Todas já saíram da conta em ${mes}.`} Bom lugar para procurar o que renegociar ou cancelar.</p>
      <table className="recorrentes">
        <thead><tr>
          <Coluna id="nome" nome="Quem recebe" {...coluna} /><Coluna id="categoria" nome="Categoria" {...coluna} /><Coluna id="media" nome="Média por mês" desc numero {...coluna} />
          <Coluna id="ultimo" nome="Último mês" desc numero {...coluna} /><Coluna id="variacao" nome="Mudança" desc numero {...coluna} /><Coluna id="pagoEm" nome="Este mês" {...coluna} />
        </tr></thead>
        <tbody>
          {ordenar(linhas, RECORRENTES, ordem).map((l) => (
            <tr key={l.nome}>
              <td>{l.nome}</td><td className="fraco">{l.categoria}</td><td className="numero" data-nome="Média">{formatarReais(l.media)}</td><td className="numero" data-nome="Último">{formatarReais(l.ultimo)}</td>
              <td className="numero" data-nome="Mudança">{l.variacao === null || Math.abs(l.variacao) < 0.005 ? 'igual' : `${l.variacao > 0 ? '+' : ''}${porcento(l.variacao)}`}</td>
              <td>{l.pagoEm ? `Saiu em ${formatarData(l.pagoEm).slice(0, 5)}` : <span className="selo na_fila">Ainda não saiu</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

type ColunaCliente = 'nome' | 'vezes' | 'valor' | 'parte';
const CLIENTES: Colunas<Cliente, ColunaCliente> = { nome: (c) => c.nome, vezes: (c) => c.vezes, valor: (c) => c.valor, parte: (c) => c.parte };

function Clientes({ linhas, ver }: { linhas: Cliente[]; ver: (chave: string) => void }) {
  const [ordem, setOrdem] = useState<Ordem<ColunaCliente> | null>(null);
  const [todos, setTodos] = useState(false);
  if (!linhas.length) return null;
  const coluna = { ordem, mudar: setOrdem };
  const ordenados = ordenar(linhas, CLIENTES, ordem);
  const cinco = somar(linhas.filter((c) => c.identificado).slice(0, 5), (c) => c.parte);
  return (
    <section className="bloco-tabela">
      <h3>De onde vem o dinheiro</h3>
      <p className="fraco">Os cinco maiores clientes identificados trazem {porcento(cinco)} do que entra. Em média, cada recebimento é de {reais(somar(linhas, (c) => c.valor) / somar(linhas, (c) => c.vezes))}.</p>
      <table className="clientes">
        <thead><tr><Coluna id="nome" nome="Quem pagou" {...coluna} /><Coluna id="vezes" nome="Pagamentos" desc numero {...coluna} /><Coluna id="valor" nome="Valor" desc numero {...coluna} /><Coluna id="parte" nome="Parte do total" desc {...coluna} /></tr></thead>
        <tbody>
          {(todos ? ordenados : ordenados.slice(0, 10)).map((c) => (
            <tr key={c.chave}><td><button type="button" className="abrir" aria-haspopup="dialog" title="Ver os pagamentos" onClick={() => ver(c.chave)}>{c.nome}</button></td><td className="numero" data-nome="Pagamentos">{c.vezes}</td><td className="numero">{formatarReais(c.valor)}</td>
              <td><span className="fatia entrou"><span style={{ width: `${(100 * c.parte) / Math.max(...linhas.map((l) => l.parte))}%` }} /></span>{porcento(c.parte)}</td></tr>
          ))}
        </tbody>
      </table>
      {linhas.length > 10 && <button className="leve" onClick={() => setTodos(!todos)}>{todos ? 'Mostrar só os 10 primeiros' : `Mostrar todos os ${linhas.length}`}</button>}
    </section>
  );
}

/** O que o painel não entendeu sozinho. Cada resposta vale para o nome, em todos os meses, e só aqui: não muda a conciliação nem o Auvo. */
function Ensinar({ dados, livro, ocupado, ensinar }: { dados: DadosPainel; livro: Livro; ocupado: boolean; ensinar: (n: NomeEnsinado) => Promise<boolean> }) {
  const [escrevendo, setEscrevendo] = useState<{ chave: string; texto: string } | null>(null);
  const semNome = semCategoria(livro).slice(0, 15);
  const fora = foraDasVendas(livro);
  const clientes = porCliente(livro).filter((c) => c.identificado);
  if (!semNome.length && !fora.length && !clientes.length) return null;
  const categorias = ordenarCategorias(dados.categorias);
  const negadas = new Map(dados.nomes.filter((n) => n.lado === 'entrada' && n.cliente === false).map((n) => [n.chave, n.justificativa ?? '']));
  const aConferir = fora.filter((f) => !negadas.has(f.chave)), conferidas = fora.filter((f) => negadas.has(f.chave));
  const responder = (chave: string, cliente: boolean, justificativa?: string) => ensinar({ lado: 'entrada', chave, categoria_id: null, cliente, justificativa });

  const entrada = (f: (typeof fora)[number]) => {
    const justificativa = negadas.get(f.chave);
    return (
      <li key={f.chave} className="entrada">
        <span>{f.nome} <span className="fraco">{formatarReais(f.valor)}</span>{justificativa && <span className="bloco justificativa">{justificativa}</span>}</span>
        {escrevendo?.chave === f.chave ? (
          <form className="justificar" onSubmit={async (e) => {
            e.preventDefault();
            // Se não gravar, o texto continua na tela para tentar de novo.
            if (await responder(f.chave, false, escrevendo.texto.trim())) setEscrevendo(null);
          }}>
            <label>O que é esta entrada?
              <input autoFocus required pattern=".*\S.*" title="Escreva o que é esta entrada" maxLength={300} placeholder="Ex.: devolução de compra, empréstimo" value={escrevendo.texto} disabled={ocupado} onChange={(e) => setEscrevendo({ chave: f.chave, texto: e.target.value })} />
            </label>
            <span className="botoes"><button className="pequeno" disabled={ocupado}>Salvar</button><button type="button" className="leve pequeno" disabled={ocupado} onClick={() => setEscrevendo(null)}>Cancelar</button></span>
          </form>
        ) : (
          <span className="botoes">
            <button className="leve pequeno" disabled={ocupado} onClick={() => void responder(f.chave, true)}>É pagamento de cliente</button>
            {justificativa === undefined && <button className="leve pequeno" disabled={ocupado} onClick={() => void responder(f.chave, false)}>Não é pagamento de cliente</button>}
            <button className="leve pequeno" disabled={ocupado} onClick={() => setEscrevendo({ chave: f.chave, texto: justificativa ?? '' })}>{justificativa ? 'Editar justificativa' : 'Justificar'}</button>
          </span>
        )}
      </li>
    );
  };
  return (
    <section className="bloco-tabela">
      <h3>Ajude o painel a acertar</h3>
      <p className="fraco">Cada escolha vale para todos os meses e só muda o painel. A conciliação e o Auvo ficam como estão.</p>
      {semNome.length > 0 && <>
        <h4>Gastos que ele não reconheceu</h4>
        <ul className="lista">{semNome.map((s) => (
          <li key={s.chave}><span>{s.nome} <span className="fraco">{formatarReais(s.valor)}</span></span>
            <select aria-label={`Categoria de ${s.nome}`} value="" disabled={ocupado} onChange={(e) => ensinar({ lado: 'saida', chave: s.chave, categoria_id: e.target.value, cliente: null })}>
              <option value="" disabled>Escolher…</option>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select></li>
        ))}</ul>
      </>}
      {aConferir.length > 0 && <>
        <h4>Entradas que não contei como venda</h4>
        <p className="fraco">Confirme se acertei. Em Justificar, escreva o que a entrada é de verdade.</p>
        <ul className="lista">{aConferir.map(entrada)}</ul>
      </>}
      {conferidas.length > 0 && (
        <details className="conferidas">
          <summary>Entradas que você confirmou que não são venda ({conferidas.length})</summary>
          <ul className="lista">{conferidas.map(entrada)}</ul>
        </details>
      )}
      {clientes.length > 0 && (
        <label>Alguma entrada foi contada como venda e não é?
          <select value="" disabled={ocupado} onChange={(e) => ensinar({ lado: 'entrada', chave: e.target.value, categoria_id: null, cliente: false })}>
            <option value="" disabled>Escolher quem não é cliente…</option>{clientes.map((c) => <option key={c.chave} value={c.chave}>{c.nome}</option>)}
          </select>
        </label>
      )}
    </section>
  );
}
