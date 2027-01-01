// Importação do financeiro do Auvo para o livro de contas. Só lê o Auvo; grava apenas no PCM.
// Chamada por um gestor logado ou pelo segredo das rotinas. Sem "simular: false" explícito, só mostra a prévia.
import { createClient } from 'npm:@supabase/supabase-js@2.89.0';
import { lerFinanceiro } from './leitor.ts';
import { hojeEmBrasilia } from '../financeiro/dominio/datas.ts';
import { montarImportacao } from '../financeiro/dominio/importacaoAuvo.ts';

const ORIGENS = new Set(['http://localhost:5173','https://app.example.com', 'https://preview.example.com', 'https://pcm.example.com']);
const env = (nome: string) => Deno.env.get(nome) ?? '';
const semSessao = { auth: { persistSession: false, autoRefreshToken: false } };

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
    const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), semSessao);
    let quem = '';
    const segredo = req.headers.get('x-pcm-cron');
    if (segredo) {
      if ((await db.rpc('pcm_cron_ok', { p_secret: segredo })).data === true) {
        const gestor = await db.from('profiles').select('id').eq('role', 'admin').eq('active', true).order('created_at').limit(1).single();
        quem = gestor.data?.id ?? '';
      }
    } else {
      const jwt = req.headers.get('Authorization')?.replace(/^Bearer /i, '');
      const usuario = jwt ? (await db.auth.getUser(jwt)).data.user : null;
      if (usuario) {
        const perfil = await db.from('profiles').select('role,active').eq('id', usuario.id).single();
        if (perfil.data?.role === 'admin' && perfil.data.active) quem = usuario.id;
      }
    }
    if (!quem) return responder({ erro: 'Acesso restrito aos gestores.' }, 403);
    const corpo = (await req.json().catch(() => ({}))) as { simular?: boolean };
    const conhecidos = await db.from('fin_auvo_titulos').select('origem_chave').limit(10000);
    if (conhecidos.error) throw new Error(conhecidos.error.message);
    const { itens, ignorados, encontrados, corte } = montarImportacao(await lerFinanceiro(env('AUVO_API_KEY'), env('AUVO_API_TOKEN')), hojeEmBrasilia(), new Set(conhecidos.data.map((c) => c.origem_chave as string)));
    const r = await db.rpc('fin_srv_importar_auvo', { p_itens: itens, p_quem: quem, p_simular: corpo.simular !== false });
    if (r.error) throw new Error(r.error.message);
    return responder({ ...r.data, no_auvo: encontrados, corte, ignorados });
  } catch (e) {
    const erro = e instanceof Error ? e.message : 'falha desconhecida';
    console.error('auvo-financeiro:', erro);
    return responder({ erro: 'Não foi possível concluir a importação. ' + erro.slice(0, 200) }, 500);
  }
});
