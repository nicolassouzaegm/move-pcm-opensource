import {useNoHistorico} from '../voltar';
import {Filtros,filtrosAtivos} from '../ui/Filtros';
import { useMemo, useRef, useState } from 'react';
import type { Contexto } from './Sistema.tsx';
import { Coluna } from './Coluna.tsx';
import { intervalo, ordenar, type Colunas, type Ordem } from './ordem.ts';
import type { Categoria, Movimentacao } from '../../supabase/functions/financeiro/dominio/tipos.ts';
import { precisaResolver, type Situacao } from '../../supabase/functions/financeiro/dominio/conciliacao.ts';
import { formatarReais } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { formatarData } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { descricaoParaAuvo, normalizar } from '../../supabase/functions/financeiro/dominio/descricao.ts';
import { sugerirCategoria, validarPadrao } from '../../supabase/functions/financeiro/dominio/regras.ts';

const ROTULOS: Record<Situacao['tipo'], string> = {
  credito: 'Crédito recebido',
  no_auvo: 'No Auvo',
  provavel: 'Provável no Auvo',
  ambigua: 'Mais de uma opção',
  em_envio: 'Sendo enviada',
  incerta: 'Envio incerto',
  fora_do_auvo: 'Não vai para o Auvo',
  sem_categoria: 'Sem categoria',
  pronta: 'Pronta para lançar',
};
const AUTOMATICA: Record<string, string> = { regra: 'regra', historico: 'histórico' };
type ColunaExtrato = 'data' | 'descricao' | 'valor' | 'categoria' | 'situacao' | 'observacao';
const TRAVADAS: Situacao['tipo'][] = ['credito', 'em_envio', 'incerta', 'no_auvo'];

export const ordenarCategorias = (cs: Categoria[]) =>
  cs.filter((c) => c.ativa).sort((a, b) => Number(a.nome === 'Outros') - Number(b.nome === 'Outros') || a.nome.localeCompare(b.nome, 'pt-BR'));

export function Extrato({ ctx, soPendentes }: { ctx: Contexto; soPendentes: boolean }) {
  const { api, dados, situacoes, fazer, ocupado } = ctx;
  const [busca, setBusca] = useNoHistorico('extrato-busca', '');
  const [filtro, setFiltro] = useNoHistorico<Situacao['tipo'] | 'automatica' | ''>('extrato-filtro', '');
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [regraPara, setRegraPara] = useState<{ mov: Movimentacao; categoria: string } | null>(null);
  const [conferindo, setConferindo] = useState(false);
  const [ordem, setOrdem] = useState<Ordem<ColunaExtrato> | null>({ coluna: 'data', desc: true });
  const categorias = useMemo(() => ordenarCategorias(dados.categorias), [dados.categorias]);
  const sit = (m: Movimentacao) => situacoes.get(m.id)!;

  const visiveis = useMemo(() => {
    const procurado = normalizar(busca);
    const nomes = new Map(dados.categorias.map((c) => [c.id, c.nome]));
    const colunas: Colunas<Movimentacao, ColunaExtrato> = {
      data: (m) => m.data,
      descricao: (m) => descricaoParaAuvo(m.descricao),
      valor: (m) => m.valor_centavos,
      categoria: (m) => nomes.get(m.categoria_id ?? '') ?? null,
      situacao: (m) => ROTULOS[situacoes.get(m.id)!.tipo],
      observacao: (m) => m.observacao,
    };
    const filtradas = dados.movimentacoes
      .filter((m) => {
        const s = situacoes.get(m.id)!;
        return (!soPendentes || (precisaResolver(s) && s.tipo !== 'sem_categoria')) &&
          (!filtro || (filtro === 'automatica' ? !!AUTOMATICA[m.origem_categoria ?? ''] && s.tipo === 'pronta' : s.tipo === filtro)) &&
          (!procurado || normalizar(`${m.descricao} ${m.observacao} ${formatarReais(m.valor_centavos)}`).includes(procurado));
      })
      .sort((a, b) => b.data.localeCompare(a.data) || a.descricao.localeCompare(b.descricao, 'pt-BR') || a.id.localeCompare(b.id));
    return ordenar(filtradas, colunas, ordem);
  }, [dados, situacoes, soPendentes, filtro, busca, ordem]);

  const podeMarcar = (m: Movimentacao) => !TRAVADAS.includes(sit(m).tipo);
  // Só conta o que está à vista: nada escondido por filtro entra em uma ação.
  const escolhidas = visiveis.filter((m) => marcadas.has(m.id) && podeMarcar(m));
  const prontas = escolhidas.filter((m) => sit(m).tipo === 'pronta');
  const total = -prontas.reduce((soma, m) => soma + m.valor_centavos, 0);
  const marcaveis = visiveis.filter(podeMarcar);
  const ultimoClique = useRef<string | null>(null);
  /** Com Shift, vale para todas entre o clique anterior e este. */
  const marcar = (id: string, sim: boolean, comShift: boolean) => {
    const ids = intervalo(marcaveis.map((m) => m.id), comShift ? ultimoClique.current : null, id);
    ultimoClique.current = id;
    setMarcadas((atual) => {
      const nova = new Set(atual);
      for (const i of ids) sim ? nova.add(i) : nova.delete(i);
      return nova;
    });
  };

  const classificar = async (ms: Movimentacao[], categoria: string) => {
    const ok = await fazer(() => api.classificar(ms.map((m) => m.id), categoria || null),
      ms.length > 1 ? `${ms.length} despesas classificadas.` : undefined);
    if (!ok) return;
    setMarcadas(new Set());
    setRegraPara(categoria && ms.length === 1 && sugerirCategoria(ms[0].descricao, ms[0].valor_centavos, dados.regras).categoria_id !== categoria
      ? { mov: ms[0], categoria } : null);
  };

  return (
    <>
      <div className="barra">
        <Filtros ativos={filtrosAtivos(busca,!soPendentes&&filtro)} limpar={()=>{setBusca('');setFiltro('')}}>
        <input type="search" aria-label="Buscar" placeholder="Buscar descrição, valor ou observação" value={busca} onChange={(e) => setBusca(e.target.value)} />
        {!soPendentes && (
          <select aria-label="Situação" value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}>
            <option value="">Todas as situações</option>
            <option value="automatica">Categorizadas sozinhas</option>
            {Object.entries(ROTULOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        )}
        </Filtros>
        {!soPendentes && <button className="leve" onClick={() => setMarcadas(new Set(visiveis.filter((m) => sit(m).tipo === 'pronta').map((m) => m.id)))}>Marcar as prontas</button>}
        <span className="fraco">{visiveis.length} {visiveis.length === 1 ? 'movimentação' : 'movimentações'}</span>
      </div>

      {regraPara && <NovaRegra key={regraPara.mov.id} ctx={ctx} {...regraPara} fechar={() => setRegraPara(null)} />}

      {escolhidas.length > 0 && (
        <div className="acoes" role="region" aria-label="Ações para as despesas marcadas">
          <strong>{escolhidas.length} {escolhidas.length === 1 ? 'marcada' : 'marcadas'}</strong>
          <select aria-label="Classificar as marcadas" value="" disabled={ocupado} onChange={(e) => void classificar(escolhidas, e.target.value)}>
            <option value="" disabled>Classificar como…</option>
            {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          {prontas.length > 0 && (conferindo ? (
            <>
              <span>Lançar {prontas.length} no Auvo, total de <strong>{formatarReais(total)}</strong>?</span>
              <button disabled={ocupado} onClick={async () => {
                setConferindo(false);
                if (await fazer(() => api.lancar(prontas.map((m) => m.id), total), 'Na fila. Acompanhe em Lançar e consultar movimentações.')) setMarcadas(new Set());
              }}>Confirmar lançamento</button>
              <button className="leve" onClick={() => setConferindo(false)}>Voltar</button>
            </>
          ) : dados.envioLiberado
            ? <button disabled={ocupado} onClick={() => setConferindo(true)}>Lançar {prontas.length} no Auvo</button>
            : <span className="fraco">Lançamento bloqueado em Ajustes</span>)}
          <button className="leve" onClick={() => setMarcadas(new Set())}>Desmarcar</button>
        </div>
      )}

      {visiveis.length === 0 ? (
        <p className="vazio">Nenhuma movimentação encontrada.</p>
      ) : (
        <table className="extrato">
          <thead>
            <tr>
              <th><label className="marcar"><input type="checkbox" aria-label="Marcar todas" disabled={!marcaveis.length} checked={marcaveis.length > 0 && escolhidas.length === marcaveis.length}
                onChange={(e) => setMarcadas(new Set(e.target.checked ? marcaveis.map((m) => m.id) : []))} /></label></th>
              <Coluna id="data" nome="Data" desc ordem={ordem} mudar={setOrdem} />
              <Coluna id="descricao" nome="Descrição" ordem={ordem} mudar={setOrdem} />
              <Coluna id="valor" nome="Valor" numero ordem={ordem} mudar={setOrdem} />
              <Coluna id="categoria" nome="Categoria" ordem={ordem} mudar={setOrdem} />
              <Coluna id="situacao" nome="Situação" ordem={ordem} mudar={setOrdem} />
              <Coluna id="observacao" nome="Observação" ordem={ordem} mudar={setOrdem} />
            </tr>
          </thead>
          <tbody>
            {visiveis.map((m) => {
              const s = sit(m);
              return (
                <tr key={m.id}>
                  <td>{podeMarcar(m) && <label className="marcar"><input type="checkbox" aria-label={`Marcar ${descricaoParaAuvo(m.descricao)}`} title="Segure Shift e clique em outra para marcar todas entre elas" checked={marcadas.has(m.id)}
                    onMouseDown={(e) => { if (e.shiftKey) e.preventDefault(); }}
                    onChange={(e) => marcar(m.id, e.target.checked, (e.nativeEvent as MouseEvent).shiftKey)} /></label>}</td>
                  <td>{formatarData(m.data)}</td>
                  <td title={m.descricao}>{descricaoParaAuvo(m.descricao)}</td>
                  <td className={m.valor_centavos > 0 ? 'numero credito' : 'numero'}>{formatarReais(m.valor_centavos)}</td>
                  <td>{m.valor_centavos < 0 && (
                    <select aria-label={`Categoria de ${descricaoParaAuvo(m.descricao)}`} value={m.categoria_id ?? ''} disabled={ocupado || !podeMarcar(m)} onChange={(e) => void classificar([m], e.target.value)}>
                      <option value="">Escolher…</option>
                      {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </select>
                  )}{m.origem_categoria && AUTOMATICA[m.origem_categoria] && <span className="fraco origem" title={`Categorizada sozinha, por ${AUTOMATICA[m.origem_categoria]}`}>{AUTOMATICA[m.origem_categoria]}</span>}</td>
                  <td><Estado m={m} s={s} ctx={ctx} /></td>
                  <td>{m.valor_centavos < 0 && <Observacao m={m} ctx={ctx} travada={s.tipo !== 'pronta' && s.tipo !== 'sem_categoria'} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}

function Estado({ m, s, ctx }: { m: Movimentacao; s: Situacao; ctx: Contexto }) {
  const codigos = s.tipo === 'provavel' ? [s.codigo] : s.tipo === 'ambigua' ? s.codigos : [];
  const conta = (codigo: number) => ctx.dados.contas.find((c) => c.codigo === codigo);
  return (
    <>
      <span className={`selo ${s.tipo}`}>{ROTULOS[s.tipo]}{s.tipo === 'no_auvo' && ` #${s.codigo}`}</span>
      {codigos.map((codigo) => (
        <button key={codigo} className="leve pequeno" disabled={ctx.ocupado} title="Confirma que esta conta do Auvo é este pagamento"
          onClick={() => void ctx.fazer(() => ctx.api.vincular(m.id, codigo), `Ligada à conta #${codigo}.`)}>
          É a #{codigo}{conta(codigo)?.descricao && ` · ${conta(codigo)!.descricao.slice(0, 28)}`}
        </button>
      ))}
    </>
  );
}

function Observacao({ m, ctx, travada }: { m: Movimentacao; ctx: Contexto; travada: boolean }) {
  const [texto, setTexto] = useState<string | null>(null);
  if (texto === null) {
    if (travada) return m.observacao ? <span className="observacao">{m.observacao}</span> : null;
    return <button className="observacao" title={m.observacao || 'Adicionar observação'} onClick={() => setTexto(m.observacao)}>{m.observacao || <span className="fraco">+ observação</span>}</button>;
  }
  const salvar = async () => {
    if (texto === m.observacao || await ctx.fazer(() => ctx.api.classificar([m.id], m.categoria_id, texto.trim()))) setTexto(null);
  };
  return (
    <input className="observacao" aria-label="Observação" autoFocus maxLength={900} value={texto} disabled={ctx.ocupado}
      onChange={(e) => setTexto(e.target.value)} onBlur={() => void salvar()}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setTexto(null); }} />
  );
}

function NovaRegra({ ctx, mov, categoria, fechar }: { ctx: Contexto; mov: Movimentacao; categoria: string; fechar: () => void }) {
  const [padrao, setPadrao] = useState(normalizar(descricaoParaAuvo(mov.descricao)));
  const [comValor, setComValor] = useState(false);
  const nome = ctx.dados.categorias.find((c) => c.id === categoria)?.nome;
  const valor = comValor ? -mov.valor_centavos : null;
  const outras = ctx.dados.movimentacoes.filter((m) => m.id !== mov.id && ctx.situacoes.get(m.id)?.tipo === 'sem_categoria' &&
    normalizar(m.descricao).includes(normalizar(padrao) || '\0') && (valor === null || -m.valor_centavos === valor));
  const criar = () => ctx.fazer(async () => {
    await ctx.api.criarRegra({ modo: 'contem', padrao: validarPadrao('contem', padrao), valor_centavos: valor, categoria_id: categoria });
    if (outras.length) await ctx.api.classificar(outras.map((m) => m.id), categoria, undefined, 'regra');
  }, outras.length ? `Regra criada e aplicada a mais ${outras.length}.` : 'Regra criada.').then((ok) => { if (ok) fechar(); });
  return (
    <div className="acoes" role="region" aria-label="Repetir esta classificação">
      <span>Usar sempre <strong>{nome}</strong> quando a descrição tiver</span>
      <input aria-label="Texto da regra" value={padrao} onChange={(e) => setPadrao(e.target.value)} />
      <label className="linha"><input type="checkbox" checked={comValor} onChange={(e) => setComValor(e.target.checked)} /> só no valor de {formatarReais(-mov.valor_centavos)}</label>
      <button disabled={ctx.ocupado} onClick={() => void criar()}>{outras.length ? `Criar e aplicar a mais ${outras.length}` : 'Criar regra'}</button>
      <button className="leve" onClick={fechar}>Agora não</button>
    </div>
  );
}
