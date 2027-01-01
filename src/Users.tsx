import React,{useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';

export async function usersApi(db:SupabaseClient,body:Record<string,unknown>){
 const r=await db.functions.invoke('pcm-users',{body});
 if(r.error){let message='Falha de comunicação. Tente novamente.';try{const b=await (r.error as any).context?.json();if(b?.error)message=b.error}catch{}throw Error(message)}
 return r.data;
}

export function PasswordForm({db,email,forced,onDone,onCancel}:{db:SupabaseClient;email:string;forced:boolean;onDone:()=>void;onCancel?:()=>void}){
 const [a,A]=useState(''),[b,B]=useState(''),[busy,Busy]=useState(false),[error,E]=useState('');
 async function save(e:React.FormEvent){e.preventDefault();if(a!==b){E('As duas senhas estão diferentes.');return}Busy(true);E('');
  try{await usersApi(db,{action:'own_password',password:a});const r=await db.auth.signInWithPassword({email,password:a});if(r.error)await db.auth.signOut();onDone()}
  catch(x){E((x as Error).message)}finally{Busy(false)}}
 return <form className="panel" onSubmit={save}><h3>{forced?'Crie sua senha':'Alterar minha senha'}</h3>{forced&&<p>A senha que você usou é provisória. Crie uma só sua para continuar.</p>}
  <label>Nova senha<input type="password" autoComplete="new-password" minLength={8} required value={a} onChange={e=>A(e.target.value)}/></label>
  <label>Repita a nova senha<input type="password" autoComplete="new-password" minLength={8} required value={b} onChange={e=>B(e.target.value)}/></label>
  <small>Mínimo de 8 caracteres, com letras e números, sem começar pelo seu nome.</small>{error&&<p role="alert">{error}</p>}
  <button disabled={busy}>{busy?'Salvando…':'Salvar nova senha'}</button>{onCancel&&<button type="button" onClick={onCancel}>Cancelar</button>}</form>;
}

type User={id:string;name:string;email:string;role:'admin'|'technician';active:boolean;must_change_password:boolean;last_sign_in_at:string|null};
export function Users({db,me,onChange}:{db:SupabaseClient;me:string;onChange?:()=>Promise<void>}){
 const [users,U]=useState<User[]>([]),[error,E]=useState(''),[notice,N]=useState(''),[busy,B]=useState(false),[resetting,R]=useState(''),[creating,C]=useState(false);
 async function load(){try{U((await usersApi(db,{action:'list'}))?.users??[])}catch(x){E((x as Error).message)}}
 useEffect(()=>{void load()},[db]);
 async function run(work:()=>Promise<unknown>,ok:string){B(true);E('');N('');try{await work();N(ok);R('');C(false);await load();await onChange?.()}catch(x){E((x as Error).message)}finally{B(false)}}
 const value=(f:FormData,k:string)=>String(f.get(k)??'');
 const setActive=(u:User)=>{if(!window.confirm((u.active?'Bloquear o acesso de ':'Liberar o acesso de ')+u.name+'?'))return;void run(async()=>{const r=await db.from('profiles').update({active:!u.active}).eq('id',u.id);if(r.error)throw Error('Não foi possível alterar o acesso.')},u.active?'Acesso bloqueado.':'Acesso liberado.')};
 return <section className="panel"><div className="list-tools"><h3>Usuários do sistema</h3><button type="button" onClick={()=>{C(x=>!x);R('')}}>{creating?'Fechar':'+ Novo usuário'}</button></div>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {creating&&<form className="panel" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run(()=>usersApi(db,{action:'create',name:value(f,'name'),email:value(f,'email'),role:value(f,'role'),password:value(f,'password')}),'Usuário criado. Informe a senha provisória à pessoa.')}}><h3>Novo usuário</h3><label>Nome<input name="name" required/></label><label>E-mail de acesso<input name="email" type="email" required placeholder="nome@example.com" autoComplete="off"/></label><label>Perfil<select name="role" defaultValue="technician"><option value="technician">Técnico / auxiliar</option><option value="admin">Gestor</option></select></label><label>Senha provisória<input name="password" minLength={6} required autoComplete="off"/></label><button disabled={busy}>Criar usuário</button></form>}
  {users.map(u=><article className="panel pcm-entry" key={u.id}><small>{u.role==='admin'?'Gestor':'Técnico / auxiliar'} · {u.active?'Acesso liberado':'Bloqueado'}{u.must_change_password?' · Senha provisória':''}</small><h3>{u.name}</h3><p>{u.email}<br/><small>Último acesso: {u.last_sign_in_at?new Date(u.last_sign_in_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}):'nunca entrou'}</small></p>
   {u.id===me?<small>Você.</small>:<div className="account-actions"><button type="button" onClick={()=>{R(resetting===u.id?'':u.id);C(false)}}>Resetar senha</button><button type="button" onClick={()=>setActive(u)}>{u.active?'Bloquear':'Liberar'}</button></div>}
   {resetting===u.id&&<form onSubmit={e=>{e.preventDefault();const password=value(new FormData(e.currentTarget),'password');void run(()=>usersApi(db,{action:'reset',userId:u.id,password}),'Senha de '+u.name+' redefinida. No próximo acesso a pessoa cria outra.')}}><label>Nova senha provisória<input name="password" minLength={6} required autoComplete="off" defaultValue={u.name.split(' ')[0]+'123'}/></label><button disabled={busy}>Confirmar reset</button></form>}
  </article>)}</section>;
}
