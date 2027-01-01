import { PainelTeste } from '../ponto/PainelTeste';
import { useMemo } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { apiSupabase } from './supabase.ts';
import { Sistema } from './Sistema.tsx';
import { Moldura, type Conta } from './Moldura.tsx';
import './estilo.css';
import './painel.css';

/** Módulo Financeiro: concilia o Banco Inter com o Contas a Pagar do Auvo. */
export function Financeiro({ db, ...conta }: { db: SupabaseClient } & Conta) {
  const api = useMemo(() => apiSupabase(db), [db]);
  if (import.meta.env.VITE_PONTO_TESTE === '1') return (
    <Moldura conta={conta} menu={{ itens: ['Painel'], atual: 'Painel', contadores: {}, abrir: () => {} }}>
      <PainelTeste db={db} area="financeiro" />
    </Moldura>
  );
  return <Sistema db={db} api={api} conta={conta} />;
}
