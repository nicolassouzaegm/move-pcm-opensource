import { nfse } from './nfse.ts';
import { FiscalErro } from './dps.ts';
import { InterErro } from './inter.ts';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.89.0';
import type { Regra } from './dominio/tipos.ts';
import { diasEntre, hojeEmBrasilia, lerData, somarDias } from './dominio/datas.ts';
import { sugerirCategoria } from './dominio/regras.ts';
import { entrar, type EnvioReservado } from './auvo.ts';
import { buscarExtrato, buscarSaldo } from './inter.ts';
import { partesDoHistorico } from './dominio/periodoHistorico.ts';
import { Cobranca } from './cobranca.ts';
import { servicoBoletos } from './boletos.ts';
import type { Boleto } from './dominio/boleto.ts';

// Consulta o Inter e o Auvo e envia a fila de despesas. É o único lugar com as senhas dos dois.
const ENVIOS_POR_VEZ = 10;
// Contas podem ter sido pagas longe do vencimento.
const FOLGA_VENCIMENTO = 60;
const ORIGENS = new Set(['http://localhost:5173','https://pages.example.com','https://app.example.com', 'https://preview.example.com', 'https://pcm.example.com']);

const env = (nome: string) => Deno.env.get(nome) ?? '';
const semSessao = { auth: { persistSession: false, autoRefreshToken: false } };
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), semSessao);

async function rpc<T>(nome: string, dados: Record<string, unknown> = {}, cliente: SupabaseClient = db): Promise<T> {
  const { data, error } = await cliente.rpc(nome, dados);
  if (error) throw new Error(error.message);
  return data as T;
}

const entrarNoAuvo = () => {
  if (!env('AUVO_API_KEY') || !env('AUVO_API_TOKEN')) throw new Error('A chave do Auvo não está cadastrada no servidor.');
  return entrar(env('AUVO_API_KEY'), env('AUVO_API_TOKEN'));
};

/** Registra o resultado da consulta. Em falha, os dados anteriores continuam valendo. */
async function sincronizar(fonte: 'inter' | 'auvo', inicio: string, fim: string, tarefa: () => Promise<number>) {
  try {
    const quantidade = await tarefa();
    await rpc('fin_srv_sincronizacao', { p_fonte: fonte, p_ok: true, p_quantidade: quantidade, p_erro: null, p_inicio: inicio, p_fim: fim });
    return { fonte, ok: true, quantidade };
  } catch (e) {
    const erro = e instanceof Error ? e.message : 'Falha desconhecida';
    await rpc('fin_srv_sincronizacao', { p_fonte: fonte, p_ok: false, p_quantidade: 0, p_erro: erro, p_inicio: null, p_fim: null });
    return { fonte, ok: false, erro };
  }
}

const interCadastrado = () => ['INTER_CERT', 'INTER_KEY', 'INTER_CLIENT_ID', 'INTER_CLIENT_SECRET'].every((n) => env(n));

/** O certificado do Inter identifica a empresa em cada conexão. */
function conexaoInter() {
  const pem = (nome: string) => env(nome).replaceAll('\\n', '\n');
  const client = Deno.createHttpClient({ cert: pem('INTER_CERT'), key: pem('INTER_KEY') });
  const buscar = (url: RequestInfo | URL, opcoes?: RequestInit) => fetch(url, { ...opcoes, client } as RequestInit);
  return { fetch: buscar as typeof fetch, fechar: () => client.close() };
}

const credenciaisInter = () => ({ clientId: env('INTER_CLIENT_ID'), clientSecret: env('INTER_CLIENT_SECRET'), conta: env('INTER_CONTA') });

const sincronizarInter = (inicio: string, fim: string) => sincronizar('inter', inicio, fim, async () => {
  if (!interCadastrado()) throw new Error('O certificado do Inter ainda não foi cadastrado. Importe o arquivo CSV em Ajustes.');
  const conexao = conexaoInter();
  try {
    const itens = await buscarExtrato(conexao, credenciaisInter(), inicio, fim);
    const { data: regras, error } = await db.from('fin_regras').select('*');
    if (error) throw new Error(error.message);
    await rpc('fin_srv_importar', { p_itens: itens.map((m) => ({
      ...m, categoria_id: sugerirCategoria(m.descricao, m.valor_centavos, regras as Regra[]).categoria_id,
    })) });
    return itens.length;
  } finally { conexao.fechar(); }
});

const sincronizarAuvo = (inicio: string, fim: string) => sincronizar('auvo', inicio, fim, async () => {
  const auvo = await entrarNoAuvo();
  const contas = await auvo.contasPagas(somarDias(inicio, -FOLGA_VENCIMENTO), somarDias(fim, FOLGA_VENCIMENTO));
  const cadastros = await auvo.cadastros();
  await rpc('fin_srv_cadastros_auvo', { p_categorias: cadastros.categorias, p_fornecedor: cadastros.fornecedor, p_conta: cadastros.conta });
  await rpc('fin_srv_contas_auvo', { p_inicio: inicio, p_fim: fim, p_contas: contas });
  return contas.length;
});

async function processarFila() {
  let auvo: Awaited<ReturnType<typeof entrar>> | null = null;
  let feitos = 0;
  while (feitos < ENVIOS_POR_VEZ) {
    // Entra no Auvo antes de reservar: se o acesso falhar, a despesa continua na fila.
    if (!auvo) {
      const { count, error } = await db.from('fin_envios').select('id', { count: 'exact', head: true }).in('estado', ['na_fila', 'enviando']);
      if (error) throw new Error('Não foi possível ler a fila.');
      if (!count) break;
      auvo = await entrarNoAuvo();
    }
    const [envio] = await rpc<EnvioReservado[]>('fin_srv_reservar_envio');
    if (!envio) break;
    const r = await auvo.lancar(envio);
    await rpc('fin_srv_concluir_envio', { p_envio: envio.envio, p_estado: r.estado, p_codigo: r.codigo, p_erro: r.erro });
    feitos++;
  }
  return { feitos };
}

/** Abre a conexão com o Inter só durante a tarefa. */
async function comBoletos<T>(tarefa: (boletos: ReturnType<typeof servicoBoletos>) => Promise<T>): Promise<T> {
  if (!interCadastrado()) throw new InterErro('Confira as credenciais e o certificado do Inter.');
  const conexao = conexaoInter();
  try {
    return await tarefa(servicoBoletos({
      rpc,
      ler: async (id) => {
        const { data, error } = await db.from('fin_boletos').select('*').eq('id', id).maybeSingle<Boleto>();
        if (error) throw new Error(error.message);
        return data;
      },
      entrar: (uso) => Cobranca.entrar(conexao, credenciaisInter(), uso),
      esperar: (ms) => new Promise((ok) => setTimeout(ok, ms)),
    }));
  } finally { conexao.fechar(); }
}

/** Saldo e, enquanto faltar, o extrato antigo que só o painel usa. Só lê o Inter. O que já veio fica guardado se uma parte falhar. */
async function atualizarPainel() {
  if (!interCadastrado()) throw new InterErro('Confira as credenciais e o certificado do Inter.');
  const { data, error } = await db.from('fin_painel').select('historico_inicio').single<{ historico_inicio: string | null }>();
  if (error) throw new Error(error.message);
  const conexao = conexaoInter();
  const erros: string[] = [];
  const tentar = async <T>(tarefa: () => Promise<T>) => {
    try { return await tarefa(); } catch (e) { erros.push(e instanceof Error ? e.message : 'Falha desconhecida'); return null; }
  };
  try {
    const saldo = await tentar(() => buscarSaldo(conexao, credenciaisInter()));
    await tentar(async () => {
      for (const { inicio, fim } of partesDoHistorico(data.historico_inicio)) {
        await rpc('fin_srv_historico', { p_inicio: inicio, p_fim: fim, p_itens: await buscarExtrato(conexao, credenciaisInter(), inicio, fim) });
      }
    });
    await rpc('fin_srv_painel', { p_saldo: saldo, p_erro: erros.join(' ') || null });
    return { ok: !erros.length };
  } finally { conexao.fechar(); }
}

/** Consulta diária dos últimos 15 dias. */
async function rotina() {
  const fim = hojeEmBrasilia();
  const inicio = somarDias(fim, -15);
  if (interCadastrado()) {
    await sincronizarInter(inicio, fim);
    await comBoletos((b) => b.atualizar()).catch((e) => console.error('boletos:', e instanceof InterErro ? e.message : 'falha desconhecida'));
    await atualizarPainel().catch((e) => console.error('painel:', e instanceof Error ? e.message : 'falha desconhecida'));
  }
  return sincronizarAuvo(inicio, fim);
}

async function quemChama(req: Request): Promise<'rotina' | 'pessoa' | null> {
  const segredo = req.headers.get('x-pcm-cron');
  if (segredo) return (await rpc<boolean>('pcm_cron_ok', { p_secret: segredo })) === true ? 'rotina' : null;
  const autorizacao = req.headers.get('Authorization');
  if (!autorizacao) return null;
  const pessoa = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { ...semSessao, global: { headers: { Authorization: autorizacao } } });
  const { data } = await pessoa.rpc('fin_tenho_acesso');
  return data === true ? 'pessoa' : null;
}

Deno.serve(async (req) => {
  const origem = req.headers.get('origin') ?? '';
  const headers = {
    'Access-Control-Allow-Origin': ORIGENS.has(origem) ? origem : 'https://app.example.com',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  const responder = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers });
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method !== 'POST') return responder({ erro: 'Método não permitido' }, 405);
  try {
    const quem = await quemChama(req);
    if (!quem) return responder({ erro: 'Acesso restrito aos gestores.' }, 403);
    const corpo = (await req.json().catch(() => ({}))) as { acao?: string; id?: string; fonte?: string; inicio?: string; fim?: string };
    if (corpo.acao === 'processar') return responder(await processarFila());
    if (corpo.acao === 'rotina' && quem === 'rotina') return responder(await rotina());
    if (corpo.acao === 'painel') return responder(await atualizarPainel());
    if (corpo.acao?.startsWith('nfse_')) {
      if (quem !== 'pessoa') return responder({erro:'Acesso restrito aos gestores.'},403);
      try {return responder(await nfse(db,corpo,env))}
      catch(e){return responder({erro:e instanceof FiscalErro?e.message:'Falha fiscal. Consulte o estado da medição antes de repetir.'},400)}
    }
    if (corpo.acao?.startsWith('boleto_')) {
      if (quem !== 'pessoa') return responder({ erro: 'Acesso restrito aos gestores.' }, 403);
      const { acao, id = '' } = corpo;
      try {
        return responder(await comBoletos<unknown>((b) => {
          if (acao === 'boleto_emitir') return b.emitir(id);
          if (acao === 'boleto_pdf') return b.pdf(id);
          if (acao === 'boleto_cancelar') return b.cancelar(id);
          if (acao === 'boleto_testar') return b.testar();
          if (acao === 'boleto_atualizar') return b.atualizar();
          throw new Error('Ação desconhecida');
        }));
      } catch (e) { return responder({ erro: e instanceof InterErro ? e.message : 'Confira o cadastro, certificado e situação do boleto antes de repetir.' }, 400); }
    }
    if (corpo.acao !== 'sincronizar') return responder({ erro: 'Ação desconhecida' }, 400);
    let inicio: string, fim: string;
    try {
      inicio = lerData(corpo.inicio ?? '');
      fim = lerData(corpo.fim ?? '');
    } catch { return responder({ erro: 'Informe o período' }, 400); }
    if (diasEntre(inicio, fim) < 0 || diasEntre(inicio, fim) > 90) return responder({ erro: 'O período deve ter até 90 dias' }, 400);
    if (corpo.fonte === 'inter') return responder(await sincronizarInter(inicio, fim));
    if (corpo.fonte === 'auvo') return responder(await sincronizarAuvo(inicio, fim));
    return responder({ erro: 'Fonte desconhecida' }, 400);
  } catch (e) {
    console.error('financeiro:', e instanceof Error ? e.message : 'falha desconhecida');
    return responder({ erro: 'Não foi possível concluir. Tente de novo.' }, 500);
  }
});
