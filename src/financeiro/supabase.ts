import type { SupabaseClient } from '@supabase/supabase-js';
import type { Categoria, ContaAuvo, Movimentacao } from '../../supabase/functions/financeiro/dominio/tipos.ts';
import { pagadorDoCadastro, type Boleto } from '../../supabase/functions/financeiro/dominio/boleto.ts';
import type { ContaAPagar } from './radar.ts';
import { hojeEmBrasilia, somarDias } from '../../supabase/functions/financeiro/dominio/datas.ts';
import type { Anexo, Api, Baixa, Dados, DadosPainel, Periodo } from './api.ts';
import { montarCentros, type Titulo } from './contas.ts';
import { subirArquivo } from '../AnexosSeguranca';

const PAGINA = 1000;

type ClientePcm = { name: string; tax_document: string | null; address: string | null; postal_code: string | null; city: string | null; state: string | null; active: boolean };

export function apiSupabase(db: SupabaseClient): Api {
  const chamar = async <T,>(nome: string, dados: Record<string, unknown> = {}): Promise<T> => {
    const { data, error } = await db.rpc(nome, dados);
    if (error) throw new Error(error.message);
    return data as T;
  };

  /** Lê tudo, em páginas: uma lista cortada mostraria despesas lançadas como pendentes. */
  const lerTudo = async <T,>(tabela: string, ordem: string, periodo?: { coluna: string } & Periodo, igual: Record<string, string> = {}, colunas = '*'): Promise<T[]> => {
    const linhas: T[] = [];
    for (;;) {
      let consulta = db.from(tabela).select(colunas).match(igual);
      if (periodo) consulta = consulta.gte(periodo.coluna, periodo.inicio).lte(periodo.coluna, periodo.fim);
      const { data, error } = await consulta.order(ordem).range(linhas.length, linhas.length + PAGINA - 1);
      if (error) throw new Error(error.message);
      linhas.push(...(data as unknown as T[]));
      if (data.length < PAGINA) return linhas;
    }
  };

  const servidor = async (acao: 'sincronizar' | 'processar' | 'painel' | `boleto_${string}`, dados: Record<string, unknown> = {}) => {
    const { data, error } = await db.functions.invoke('financeiro', { body: { acao, ...dados } });
    const resposta = error ? await (error.context as Response | undefined)?.json?.().catch(() => null) : data;
    if (error || resposta?.erro) throw new Error(resposta?.erro ?? 'O servidor não respondeu.');
    return resposta;
  };

  const exemplos = async () => {
    const [contas, manuais, categorias] = await Promise.all([
      lerTudo<ContaAuvo>('fin_contas_auvo', 'codigo'),
      lerTudo<Movimentacao>('fin_movimentacoes', 'id', undefined, { origem_categoria: 'manual' }),
      lerTudo<Categoria>('fin_categorias', 'id'),
    ]);
    const daqui = new Map(categorias.filter((c) => c.auvo_id).map((c) => [c.auvo_id!, c.id]));
    return [
      ...contas.flatMap((c) => {
        const categoria_id = c.categoria_auvo && daqui.get(c.categoria_auvo);
        return categoria_id ? [{ descricao: c.descricao, categoria_id, data: c.data_pagamento, manual: false, movimentacao: null, codigo: c.codigo }] : [];
      }),
      ...manuais.flatMap((m) => (m.categoria_id
        ? [{ descricao: m.descricao, categoria_id: m.categoria_id, data: m.data, manual: true, movimentacao: m.id, codigo: m.auvo_codigo }] : [])),
    ];
  };

  return {
    contas: {
      async carregar() {
        const [anexos, titulos, baixas, clientes, fornecedores, categorias, acesso, equipamentos, contratos, visitas] = await Promise.all([
          // Sem a tabela (migração ainda não aplicada), a tela só esconde os anexos.
          lerTudo<Anexo>('fin_anexos', 'id').catch((e: Error) => { if (/fin_anexos/.test(e.message) && /schema cache|does not exist/.test(e.message)) return null; throw e; }),
          lerTudo<Titulo>('fin_titulos_situacao', 'id'),
          lerTudo<Baixa>('fin_baixas', 'id'),
          lerTudo<{ id: string; name: string; active: boolean }>('clients', 'id'),
          lerTudo<{ id: string; nome: string; ativo: boolean }>('fin_fornecedores', 'id'),
          lerTudo<Categoria>('fin_categorias', 'id'),
          lerTudo<{ envio_liberado: boolean }>('fin_ajustes', 'unico'),
          lerTudo<Parameters<typeof montarCentros>[1][number]>('equipment', 'id', undefined, {}, 'id,name,client_id,active'),
          lerTudo<Parameters<typeof montarCentros>[2][number]>('contracts', 'id', undefined, {}, 'id,client_id,equipment_id,starts_on,active'),
          lerTudo<Parameters<typeof montarCentros>[3][number]>('visits', 'id', undefined, {}, 'id,client_id,equipment_id,started_at,created_at'),
        ]);
        // Sem acesso, o banco devolve listas vazias, que pareceriam "nada a pagar".
        if (!acesso.length) throw new Error('Seu usuário não tem mais acesso ao Financeiro.');
        const emOrdem = <T extends { nome: string }>(l: T[]) => l.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        return {
          anexos, titulos, baixas, categorias: emOrdem(categorias),
          centros: montarCentros(clientes, equipamentos, contratos, visitas),
          clientes: emOrdem(clientes.filter((c) => c.active).map((c) => ({ id: c.id, nome: c.name.trim() }))),
          fornecedores: emOrdem(fornecedores.filter((f) => f.ativo).map((f) => ({ id: f.id, nome: f.nome }))),
        };
      },
      criar: (dados) => chamar('fin_titulo_guardar', { p_id: null, p_versao: null, p_dados: dados }),
      alterar: (id, versao, dados) => chamar('fin_titulo_guardar', { p_id: id, p_versao: versao, p_dados: dados }),
      guardarFornecedor: (dados) => chamar('fin_fornecedor_guardar', { p_id: null, p_dados: dados }),
      baixar: (itens, data, observacao) => chamar('fin_baixar', { p_itens: itens, p_data: data, p_observacao: observacao }),
      estornar: (baixa, motivo) => chamar('fin_baixa_estornar', { p_ids: [baixa], p_motivo: motivo }),
      cancelar: (id, versao, motivo) => chamar('fin_titulo_cancelar', { p_id: id, p_versao: versao, p_motivo: motivo }),
      async notaMedicao(titulo) {
        const link=await db.from('pcm_charges').select('batch').eq('title_id',titulo).limit(1).maybeSingle();
        if(link.error)throw link.error;
        if(!link.data)return null;
        const r=await db.from('pcm_nfse').select('numero,protocolo,xml,pdf,dps').eq('batch',link.data.batch).maybeSingle();
        if(r.error)throw r.error;
        return r.data;
      },
      anexar: (titulo, arquivo) => subirArquivo(db, 'pcm-finance', titulo, arquivo, (caminho) => db.rpc('fin_anexar', { p_titulo: titulo, p_path: caminho })),
      async abrirAnexo(caminho) {
        const { data, error } = await db.storage.from('pcm-finance').createSignedUrl(caminho, 120);
        if (error) throw new Error(error.message);
        return data.signedUrl;
      },
    },
    boletos: {
      listar: () => lerTudo<Boleto>('fin_boletos', 'id'),
      envios: async () => (await lerTudo<{ quando: string; detalhe: { boleto: string; tipo: 'lembrete' | 'pdf' } }>('fin_eventos', 'id', undefined, { acao: 'boleto_envio' }))
        .map((e) => ({ quando: e.quando, boleto: e.detalhe.boleto, tipo: e.detalhe.tipo })),
      anotarEnvio: (id, tipo) => chamar('fin_boleto_anotar_envio', { p_id: id, p_tipo: tipo }),
      creditos: async (desde) => (await lerTudo<Movimentacao>('fin_movimentacoes', 'id', { coluna: 'data', inicio: desde, fim: '9999-12-31' })).filter((m) => m.valor_centavos > 0),
      async clientes() {
        const linhas = await lerTudo<ClientePcm>('clients', 'id');
        return linhas.filter((c) => c.active).map(pagadorDoCadastro);
      },
      testar: () => servidor('boleto_testar'),
      atualizar: async () => (await servidor('boleto_atualizar')).falhas,
      criar: (id, dados) => chamar('fin_criar_boleto', { p_id: id, p_dados: dados }),
      async emitir(id) {
        const r = await servidor('boleto_emitir', { id });
        if (r.estado === 'recusado') throw new Error(`O boleto não foi emitido. ${r.erro_inter}`);
        if (r.estado === 'incerto') throw new Error('O Inter não confirmou se o boleto foi criado. Não emita outro: clique em Atualizar situação para conferir.');
      },
      descartar: (id) => chamar('fin_descartar_boleto', { p_id: id }),
      async cancelar(id, motivo) {
        await chamar('fin_pedir_cancelamento_boleto', { p_id: id, p_motivo: motivo });
        await servidor('boleto_cancelar', { id });
      },
      pdf: async (id) => (await servidor('boleto_pdf', { id })).pdf,
    },
    aPagar: {
      async basePrevisao() {
        const [estado, boletos] = await Promise.all([lerTudo<DadosPainel['estado']>('fin_painel', 'unico'), lerTudo<Boleto>('fin_boletos', 'id')]);
        return { saldo: estado[0]?.saldo_centavos == null ? null : Number(estado[0].saldo_centavos), saldoEm: estado[0]?.saldo_em ?? null, boletos };
      },
      saidas: async (desde) => (await lerTudo<Movimentacao>('fin_movimentacoes', 'id', { coluna: 'data', inicio: desde, fim: '9999-12-31' })).filter((m) => m.valor_centavos < 0),
      listar: async () => {
        try { return await lerTudo<ContaAPagar>('fin_a_pagar', 'id'); }
        catch (e) { if (/fin_a_pagar/.test((e as Error).message) && /schema cache|does not exist/.test((e as Error).message)) return null; throw e; }
      },
      guardar: (c) => chamar('fin_a_pagar_guardar', { p_codigo: c.codigo, p_beneficiario: c.beneficiario, p_valor: c.valor, p_vencimento: c.vencimento, p_observacao: c.observacao }),
      marcar: (id, acao, pagoEm) => chamar('fin_a_pagar_marcar', { p_id: id, p_acao: acao, p_pago_em: pagoEm ?? null }),
    },
    painel: {
      async carregar() {
        const [movimentacoes, historico, guardados, categorias, regras, nomes, estado] = await Promise.all([
          lerTudo<Movimentacao>('fin_movimentacoes', 'id'),
          lerTudo<DadosPainel['historico'][number]>('fin_historico', 'id'),
          exemplos(),
          lerTudo<Categoria>('fin_categorias', 'id'),
          lerTudo<DadosPainel['regras'][number]>('fin_regras', 'id'),
          lerTudo<DadosPainel['nomes'][number]>('fin_painel_nomes', 'chave'),
          lerTudo<DadosPainel['estado']>('fin_painel', 'unico'),
        ]);
        if (!estado.length) throw new Error('Seu usuário não tem mais acesso ao Financeiro.');
        return { movimentacoes, historico, exemplos: guardados, categorias, regras, nomes, estado: estado[0] };
      },
      async atualizar() {
        const hoje = hojeEmBrasilia();
        await servidor('painel');
        const extrato = await servidor('sincronizar', { fonte: 'inter', inicio: somarDias(hoje, -15), fim: hoje });
        if (!extrato.ok) throw new Error(extrato.erro);
      },
      ensinar: (n) => chamar('fin_painel_ensinar', { p_lado: n.lado, p_chave: n.chave, p_categoria: n.categoria_id, p_cliente: n.cliente, ...(n.justificativa && { p_justificativa: n.justificativa }) }),
    },
    async carregar(p): Promise<Dados> {
      const [movimentacoes, contas, envios, categorias, regras, sincronizacoes, ajustes] = await Promise.all([
        lerTudo<Dados['movimentacoes'][number]>('fin_movimentacoes', 'id', { coluna: 'data', ...p }),
        lerTudo<Dados['contas'][number]>('fin_contas_auvo', 'codigo', { coluna: 'data_pagamento', ...p }),
        lerTudo<Dados['envios'][number]>('fin_envios', 'id'),
        lerTudo<Dados['categorias'][number]>('fin_categorias', 'id'),
        lerTudo<Dados['regras'][number]>('fin_regras', 'id'),
        lerTudo<Dados['sincronizacoes'][number]>('fin_sincronizacoes', 'fonte'),
        lerTudo<{ envio_liberado: boolean }>('fin_ajustes', 'unico'),
      ]);
      // Sem acesso, o banco devolve listas vazias, que pareceriam "tudo resolvido".
      if (!ajustes.length) throw new Error('Seu usuário não tem mais acesso ao Financeiro.');
      return { movimentacoes, contas, envios, categorias, regras, sincronizacoes, envioLiberado: ajustes[0].envio_liberado };
    },
    exemplos,
    sincronizar: (fonte, p) => servidor('sincronizar', { fonte, ...p }),
    processar: async () => (await servidor('processar')).feitos,
    importarArquivo: (itens) => chamar('fin_importar_arquivo', { p_itens: itens }),
    classificar: (ids, categoria, observacao, origem = 'manual') =>
      chamar('fin_classificar', { p_ids: ids, p_categoria: categoria, p_observacao: observacao ?? null, p_origem: origem }),
    salvarCategoria: (c) => chamar('fin_salvar_categoria', {
      p_id: c.id, p_nome: c.nome, p_orientacao: c.orientacao, p_lancavel: c.lancavel, p_ativa: c.ativa,
    }),
    criarRegra: (r) => chamar('fin_criar_regra', {
      p_modo: r.modo, p_padrao: r.padrao, p_valor: r.valor_centavos, p_categoria: r.categoria_id,
    }),
    excluirRegra: (id) => chamar('fin_excluir_regra', { p_id: id }),
    vincular: (m, codigo) => chamar('fin_vincular', { p_movimentacao: m, p_codigo: codigo }),
    lancar: (ids, total) => chamar('fin_criar_envios', { p_ids: ids, p_total: total }),
    cancelarFila: () => chamar('fin_cancelar_fila'),
    resolverIncerto: (envio, codigo, justificativa) =>
      chamar('fin_resolver_incerto', { p_envio: envio, p_codigo: codigo, p_justificativa: justificativa }),
    liberarEnvio: (liberado) => chamar('fin_liberar_envio', { p_liberado: liberado }),
    async importarAuvo(simular) {
      const { data, error } = await db.functions.invoke('auvo-financeiro', { body: { simular } });
      const resposta = error ? await (error.context as Response | undefined)?.json?.().catch(() => null) : data;
      if (error || resposta?.erro) throw new Error(resposta?.erro ?? 'O servidor não respondeu.');
      return resposta;
    },
  };
}
