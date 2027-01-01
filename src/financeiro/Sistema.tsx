import {Filtros,filtrosAtivos} from '../ui/Filtros';
import {useNoHistorico} from '../voltar';
import {Cobrancas} from './Cobrancas';
import type {SupabaseClient} from '@supabase/supabase-js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Api, Dados, Periodo } from './api.ts';
import { conciliar, precisaResolver, type Situacao } from '../../supabase/functions/financeiro/dominio/conciliacao.ts';
import { diasEntre, hojeEmBrasilia, somarDias } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { agruparPorFornecedor, aprender, automaticas, juntarExemplos, type Exemplo, type ExemploGuardado, type Memoria } from '../../supabase/functions/financeiro/dominio/aprendizado.ts';
import { Moldura, type Conta } from './Moldura.tsx';
import { NaTopbar, ScopeBadge } from '../ui/index.ts';
import { Grupos } from './Grupos.tsx';
import { Extrato } from './Extrato.tsx';
import { Lancamentos } from './Lancamentos.tsx';
import { Categorias } from './Categorias.tsx';
import { Ajustes } from './Ajustes.tsx';
import { Boletos } from './Boletos.tsx';
import { Painel } from './Painel.tsx';
import { APagar } from './APagar.tsx';
import { Contas } from './Contas.tsx';
import { Aviso } from '../Aviso.tsx';
import { formatarData } from '../../supabase/functions/financeiro/dominio/datas.ts';

export type Contexto = {
  api: Api;
  dados: Dados;
  situacoes: Map<string, Situacao>;
  exemplos: Exemplo[];
  memoria: Memoria;
  periodo: Periodo;
  ocupado: boolean;
  /** A última leitura falhou: o que está na tela pode estar desatualizado. */
  erroCarga: string;
  /** Executa, recarrega e mostra o resultado. Devolve false se falhou. */
  fazer: (acao: () => Promise<unknown>, sucesso?: string) => Promise<boolean>;
  aprenderDoAuvo: () => Promise<boolean>;
};

function interpretar(dados: Dados, historico: ExemploGuardado[]) {
  return {
    exemplos: juntarExemplos(historico, dados.movimentacoes, new Set(dados.categorias.filter((c) => c.ativa).map((c) => c.id))),
    situacoes: conciliar(dados.movimentacoes, dados.contas, dados.envios, dados.categorias),
  };
}

const CONCILIACAO = ['Extrato conciliação', 'Categorias e regras', 'Ajustes'] as const;
const MENU = ['Painel', { nome: 'A pagar', telas: ['Contas a pagar', ...CONCILIACAO] },
  'A receber', { nome: 'Cobranças', telas: ['Serviços pendentes', 'Boletos', 'Nota fiscal'] }] as const;
type Tela = (typeof CONCILIACAO)[number] | 'Painel' | 'A receber' | 'Contas a pagar' | 'Nota fiscal' | 'Boletos' | 'Serviços pendentes';

export function Sistema({ api, conta, db }: { db:SupabaseClient; api: Api; conta: Conta }) {
  const [tela, setTela] = useNoHistorico<Tela>('financeiro', 'Painel', 'tela');
  const [periodo, setPeriodo] = useState<Periodo>(() => ({ inicio: somarDias(hojeEmBrasilia(), -30), fim: hojeEmBrasilia() }));
  const [carga, setCarga] = useState<{ dados: Dados; periodo: Periodo } | null>(null);
  const dados = carga?.dados ?? null;
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; erro: boolean } | null>(null);
  // Separado do aviso: a falha de leitura continua à vista ao trocar de tela, até uma leitura dar certo.
  const [erroCarga, setErroCarga] = useState('');

  const historico = useRef<ExemploGuardado[] | null>(null);
  const periodoAtual = useRef(periodo);
  periodoAtual.current = periodo;
  const pedido = useRef(0);
  const emAndamento = useRef(0);

  /** Lê o período escolhido agora. Resposta atrasada de um pedido antigo é ignorada. Devolve a falha, se houve. */
  const recarregar = useCallback(async () => {
    const n = ++pedido.current;
    const doPeriodo = periodoAtual.current;
    try {
      let novos = await api.carregar(doPeriodo);
      historico.current ??= await api.exemplos();
      const { exemplos, situacoes } = interpretar(novos, historico.current);
      const lotes = automaticas(novos.movimentacoes.filter((m) => situacoes.get(m.id)!.tipo === 'sem_categoria'), novos.regras, aprender(exemplos, novos.categorias));
      if (lotes.length) {
        // Se falhar, as despesas só continuam sem categoria.
        await Promise.allSettled(lotes.map((l) => api.classificar(l.ids, l.categoria_id, undefined, l.origem)));
        novos = await api.carregar(doPeriodo);
      }
      if (n !== pedido.current) return '';
      setCarga({ dados: novos, periodo: doPeriodo });
      setErroCarga('');
      return '';
    } catch (e) {
      const falha = e instanceof Error ? e.message : 'Não foi possível ler os dados.';
      if (n === pedido.current) setErroCarga(falha);
      return falha;
    }
  }, [api]);
  const fazer = useCallback(async (acao: () => Promise<unknown>, sucesso?: string) => {
    emAndamento.current++;
    setOcupado(true);
    setAviso(null);
    let falha = '';
    try { await acao(); } catch (e) { falha = e instanceof Error ? e.message : 'Não foi possível concluir.'; }
    // Mesmo após uma falha, a tela deve mostrar o que está guardado.
    const semLeitura = await recarregar();
    if (!--emAndamento.current) setOcupado(false);
    if (falha) setAviso({ texto: falha, erro: true });
    // Gravou, mas não releu: é sucesso, e repetir seria gravar duas vezes.
    else if (sucesso) setAviso({ texto: semLeitura ? `${sucesso} A tela não foi atualizada; não repita a operação.` : sucesso, erro: false });
    return !falha;
  }, [recarregar]);

  useEffect(() => {
    if (diasEntre(periodo.inicio, periodo.fim) >= 0) void fazer(async () => {});
  }, [periodo, fazer]);
  const anterior = carga && (carga.periodo.inicio !== periodo.inicio || carga.periodo.fim !== periodo.fim) ? carga.periodo : null;

  const leitura = useMemo(() => {
    if (!dados) return null;
    const { exemplos, situacoes } = interpretar(dados, historico.current ?? []);
    return { dados, exemplos, situacoes, memoria: aprender(exemplos, dados.categorias) };
  }, [dados]);
  // Conta decisões, não despesas: um fornecedor com dez compras pede uma escolha só.
  const aResolver = useMemo(() => {
    if (!leitura) return { grupos: 0, outras: 0 };
    const tipo = (id: string) => leitura.situacoes.get(id)!;
    return {
      grupos: agruparPorFornecedor(leitura.dados.movimentacoes.filter((m) => tipo(m.id).tipo === 'sem_categoria'), leitura.memoria).length,
      outras: leitura.dados.movimentacoes.filter((m) => tipo(m.id).tipo !== 'sem_categoria' && precisaResolver(tipo(m.id))).length,
    };
  }, [leitura]);
  const decisoes = aResolver.grupos + aResolver.outras;

  const atualizar = () => fazer(async () => {
    if (diasEntre(periodo.inicio, periodo.fim) > 90) throw new Error('Para atualizar, escolha um período de até 90 dias.');
    // Uma fonte com falha não impede a outra.
    const r = await Promise.allSettled([api.sincronizar('inter', periodo), api.sincronizar('auvo', periodo)]);
    historico.current = null;
    const falhas = r.flatMap((x, i) => (x.status === 'rejected' ? [`${i ? 'Auvo' : 'Inter'}: ${(x.reason as Error).message}`] : []));
    if (falhas.length) throw new Error(falhas.join(' '));
  }, 'Inter e Auvo atualizados.');

  /** Traz um ano de contas, da parte mais antiga para a mais nova, para que a última consulta seja a atual. */
  const aprenderDoAuvo = () => fazer(async () => {
    const hoje = hojeEmBrasilia();
    try {
      for (let parte = 3; parte >= 0; parte--) {
        const fim = somarDias(hoje, -90 * parte);
        await api.sincronizar('auvo', { inicio: somarDias(fim, -90), fim });
      }
    } finally { historico.current = null; }
  }, 'Histórico do Auvo atualizado.');

  const ctx = leitura && { api, ...leitura, periodo, ocupado, erroCarga, fazer, aprenderDoAuvo };
  return (
    <Moldura conta={conta} menu={{ itens: MENU, atual: tela, contadores: { 'Extrato conciliação': decisoes }, abrir: (t) => { setAviso(null); setTela(t as Tela); } }}>
      {tela === 'Painel' ? <Painel api={api.painel} /> : tela === 'Boletos' ? <Boletos api={api.boletos} /> : tela === 'Serviços pendentes' ? <Cobrancas db={db} api={api.boletos} boletos={()=>setTela('Boletos')}/> : tela === 'Nota fiscal' || tela === 'A receber' || tela === 'Contas a pagar' ? <>{tela==='Contas a pagar'&&<details><summary>Conferir a pagar · informar linha ou abrir PDF</summary><APagar api={api.aPagar}/></details>}<Contas notas={tela === 'Nota fiscal'} key={tela} api={api.contas} tipo={tela === 'Contas a pagar' ? 'pagar' : 'receber'} /></> : <>
      <NaTopbar>
        {tela === 'Extrato conciliação' && dados && !dados.envioLiberado && <ScopeBadge rotulo="Auvo">somente leitura</ScopeBadge>}
        <Filtros rotulo="Período" ativos={filtrosAtivos(periodo.inicio!==somarDias(hojeEmBrasilia(),-30),periodo.fim!==hojeEmBrasilia())} limpar={()=>setPeriodo({inicio:somarDias(hojeEmBrasilia(),-30),fim:hojeEmBrasilia()})}>
        <label className="mv-controle">De<input className="mv-campo" type="date" value={periodo.inicio} max={periodo.fim} onChange={(e) => e.target.value && setPeriodo({ ...periodo, inicio: e.target.value })} /></label>
        <label className="mv-controle">Até<input className="mv-campo" type="date" value={periodo.fim} min={periodo.inicio} onChange={(e) => e.target.value && setPeriodo({ ...periodo, fim: e.target.value })} /></label>
        </Filtros>
        <button type="button" className="mv-botao" onClick={atualizar} disabled={ocupado}>{ocupado ? 'Aguarde…' : 'Atualizar extratos'}</button>
      </NaTopbar>
      {dados && <Atualizacoes dados={dados} />}
      {aviso && <Aviso texto={aviso.texto} erro={aviso.erro} />}
      {erroCarga && aviso?.texto !== erroCarga && (
        <Aviso erro texto={`Não foi possível ${ctx ? 'atualizar' : 'carregar'} os dados. ${erroCarga}`}>
          <button type="button" className="leve" disabled={ocupado} onClick={() => void fazer(async () => {})}>Tentar de novo</button>
        </Aviso>
      )}
      {erroCarga && aviso?.texto === erroCarga && <button type="button" className="leve" disabled={ocupado} onClick={() => void fazer(async () => {})}>Tentar de novo</button>}
      {anterior && <p role="status" className="aviso">Os dados abaixo são da consulta anterior, de {formatarData(anterior.inicio)} a {formatarData(anterior.fim)}.</p>}
      {!ctx && !erroCarga && <p role="status">Carregando…</p>}
      {ctx && tela === 'Extrato conciliação' && <>
        <details><summary>Classificar por fornecedor</summary><Grupos ctx={ctx}/></details>
        <details><summary>Lançar e consultar movimentações</summary><Lancamentos ctx={ctx}/></details>
        <Extrato ctx={ctx} soPendentes={false}/>
      </>}
      {ctx && tela === 'Categorias e regras' && <Categorias ctx={ctx} />}
      {ctx && tela === 'Ajustes' && <Ajustes ctx={ctx} />}
      </>}
    </Moldura>
  );
}

function Atualizacoes({ dados }: { dados: Dados }) {
  const hora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  return (
    <span className="fraco fin-atualizacoes">
      {dados.sincronizacoes.map((s) => (
        <span key={s.fonte} className={s.erro ? 'erro' : undefined}>
          {s.fonte === 'inter' ? 'Inter' : 'Auvo'}: {s.ultimo_ok ? hora(s.ultimo_ok) : 'nunca atualizado'}{s.erro && ', última tentativa falhou'}
        </span>
      ))}
    </span>
  );
}
