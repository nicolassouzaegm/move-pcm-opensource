import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {readDraft,saveDraft} from './offline';
export function useLocalDraft<T>(db:SupabaseClient,key:string,value:T,restore:(v:T,isCurrent:()=>boolean)=>void|Promise<void>,saved:boolean){
const [loaded,L]=useState(''),[owner,O]=useState(''),[error,E]=useState('');
useEffect(()=>{let live=true;L('');E('');if(!key)return;void(async()=>{try{const s=await db.auth.getSession();const uid=s.data.session?.user.id;if(!uid)throw Error('Sessão indisponível');const d=await readDraft(uid,key);if(!live)return;O(uid);if(d)await restore(d as T,()=>live);if(live)L(key)}catch(e){if(live)E(String(e))}})();return()=>{live=false}},[db,key]);
useEffect(()=>{if(!key||loaded!==key||!owner||saved)return;let live=true;void saveDraft(owner,key,value).then(()=>{if(live){E('');window.dispatchEvent(new Event('pcm-draft-status'))}}).catch(e=>{if(live)E('Falha ao gravar rascunho: '+String(e))});return()=>{live=false}},[key,loaded,owner,value,saved]);
return {ready:!!key&&loaded===key,error};
}
