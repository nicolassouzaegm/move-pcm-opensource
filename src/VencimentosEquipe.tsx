import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {todas} from './Calendario';
import {diaCivil,somarDias} from './domain/calendario.mjs';
import {calibracao,type Ferramenta} from './domain/ferramentas.mjs';
import {classificar,type Registro} from './domain/seguranca.mjs';

/** Calibrações e documentos de segurança vencidos ou a vencer. Sem nada a avisar, não ocupa espaço. */
export function VencimentosEquipe({db,abrir}:{db:SupabaseClient;abrir:(pagina:string)=>void}){
 const [n,setN]=useState<{ferramentas:number;seguranca:number}|null>(null),[falha,setFalha]=useState(false);
 useEffect(()=>{
  let vivo=true;const hoje=diaCivil(Date.now());
  Promise.all([
   todas((a,b)=>db.from('tools').select('id,calibration_due,active').eq('active',true).lte('calibration_due',somarDias(hoje,30)).order('id').range(a,b)),
   todas((a,b)=>db.from('safety_records').select('id,profile_id,kind,title,issued_on,expires_on,voided_at').is('voided_at',null).order('id').range(a,b)),
   todas((a,b)=>db.from('profiles').select('id').eq('active',true).order('id').range(a,b)),
  ]).then(([f,r,p])=>{
   if(!vivo)return;
   const ativos=new Set(p.map(x=>x.id));
   setFalha(false);
   setN({ferramentas:(f as Ferramenta[]).filter(x=>calibracao(x,hoje)).length,
    seguranca:classificar(r as Registro[],hoje).filter(x=>ativos.has(x.profile_id)&&(x.situacao==='vencido'||x.situacao==='vencendo')).length});
  },()=>{if(vivo)setFalha(true)});
  return()=>{vivo=false};
 },[db]);
 if(falha)return <p role="alert">Não foi possível conferir calibrações e documentos de segurança.</p>;
 if(!n||(!n.ferramentas&&!n.seguranca))return null;
 return <section className="panel" aria-label="Vencimentos da equipe">
  <h3>Vencidos ou vencendo em 30 dias</h3>
  <div className="list-tools">
   {n.ferramentas>0&&<button type="button" className="secondary-action" onClick={()=>abrir('Ferramentas')}>Calibração de ferramentas: {n.ferramentas}</button>}
   {n.seguranca>0&&<button type="button" className="secondary-action" onClick={()=>abrir('Segurança do trabalho')}>Segurança do trabalho: {n.seguranca}</button>}
  </div>
 </section>;
}
