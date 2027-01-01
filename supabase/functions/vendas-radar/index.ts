import { createClient } from 'npm:@supabase/supabase-js@2.89.0';
import { lerFiemg, licitacaoFiemg } from './fiemg.ts';
import { licitacao } from './filtro.ts';
import { lerPagina } from './portal.ts';

// Lê algumas páginas da fila do radar. É chamada pela agenda do banco, nunca pela tela.
const PAGINAS_POR_VEZ = 12;
const AO_MESMO_TEMPO = 6;

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });

async function rpc<T>(nome: string, dados: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(nome, dados);
  if (error) throw new Error(`${nome}: ${error.message}`);
  return data as T;
}

const responder = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  const segredo = req.headers.get('x-vendas-cron');
  if (req.method !== 'POST' || !segredo || !(await rpc<boolean>('vendas_srv_segredo_ok', { p_segredo: segredo }))) return responder({ erro: 'Acesso restrito' }, 403);

  const fila = await rpc<{ busca_id: number; uf: string; modalidade: number; pagina: number }[]>('vendas_srv_reservar', { p_limite: PAGINAS_POR_VEZ });
  const total = fila.length;
  let falhas = 0;
  const trabalhar = async () => {
    for (let p = fila.shift(); p; p = fila.shift()) {
      const onde = { p_busca: p.busca_id, p_uf: p.uf, p_modalidade: p.modalidade, p_pagina: p.pagina };
      try {
        if (p.uf === 'FIEMG') {
          const processos = await lerFiemg();
          await rpc('vendas_srv_salvar', { ...onde, p_total_paginas: 1, p_lidas: processos.length, p_itens: processos.map(licitacaoFiemg).filter(Boolean) });
        } else {
          const { compras, paginas } = await lerPagina(p.uf, p.modalidade, p.pagina);
          await rpc('vendas_srv_salvar', { ...onde, p_total_paginas: paginas, p_lidas: compras.length, p_itens: compras.map(licitacao).filter(Boolean) });
        }
      } catch (e) {
        falhas++;
        console.error(`${p.uf}, modalidade ${p.modalidade}, página ${p.pagina}:`, e instanceof Error ? e.message : e);
        await rpc('vendas_srv_falhou', onde);
      }
    }
  };
  await Promise.all(Array.from({ length: AO_MESMO_TEMPO }, trabalhar));
  return responder({ paginas: total, falhas });
});
