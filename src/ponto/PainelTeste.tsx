import {lazy,Suspense} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';

const Painel=import.meta.env.VITE_PONTO_TESTE==='1'
  ?lazy(async()=>({default:(await import('./Integracoes.tsx')).PainelDoPonto}))
  :null;

// Na prévia as telas operacionais não são montadas. Seus efeitos de sincronização ficam inativos.
export function PainelTeste(props:{db:SupabaseClient,area:'financeiro'|'servicos'|'ia'|'agenda'}){
  return Painel?<Suspense fallback={<p role="status">Carregando o Move Ponto…</p>}><Painel {...props}/></Suspense>:null;
}
