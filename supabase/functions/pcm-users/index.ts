import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
const origins=new Set(['http://localhost:5173','https://app.example.com','https://preview.example.com','https://pages.example.com','https://pcm.example.com']);
const simple=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
Deno.serve(async req=>{
 const origin=req.headers.get('origin')??'';
 const headers={'Access-Control-Allow-Origin':origins.has(origin)?origin:'https://app.example.com','Vary':'Origin','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json'};
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
 if(req.method==='OPTIONS')return new Response(null,{headers});
 if(req.method!=='POST')return reply({error:'Método inválido'},405);
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
 try{
  const jwt=req.headers.get('Authorization')?.replace(/^Bearer /i,'');if(!jwt)return reply({error:'Autenticação necessária'},401);
  const u=await db.auth.getUser(jwt);if(u.error||!u.data.user)return reply({error:'Sessão inválida. Entre novamente.'},401);
  const me=await db.from('profiles').select('id,name,role,active,must_change_password').eq('id',u.data.user.id).single();
  if(me.error||!me.data?.active)return reply({error:'Acesso restrito'},403);
  const admin=me.data.role==='admin';
  const body=await req.json().catch(()=>({}));
  const password=typeof body.password==='string'?body.password:'';
  const audit=async(entity:string,action:string)=>{await db.from('audit_events').insert({actor_id:me.data.id,entity_type:'profiles',entity_id:entity,action:'update',new_values:{operation:action}})};
  if(body.action==='own_password'){
   // Técnico só troca a própria senha quando ela é provisória; depois, só a gestão redefine.
   if(!admin&&!me.data.must_change_password)return reply({error:'Peça à gestão para redefinir sua senha.'},403);
   if(password.length<8||password.length>72||!/[a-z]/i.test(password)||!/\d/.test(password))return reply({error:'Use pelo menos 8 caracteres, com letras e números.'},400);
   if(simple(password).startsWith(simple(me.data.name.split(' ')[0])))return reply({error:'A senha nova não pode começar com o seu nome.'},400);
   const r=await db.auth.admin.updateUserById(me.data.id,{password});if(r.error)return reply({error:'Senha recusada. Escolha outra.'},400);
   const p=await db.from('profiles').update({must_change_password:false}).eq('id',me.data.id);if(p.error)throw p.error;
   await audit(me.data.id,'senha alterada pelo próprio usuário');return reply({saved:true});
  }
  if(!admin)return reply({error:'Acesso restrito à gestão'},403);
  if(body.action==='list'){
   const p=await db.from('profiles').select('id,name,role,active,must_change_password').order('name');if(p.error)throw p.error;
   const a=await db.auth.admin.listUsers({page:1,perPage:1000});if(a.error)throw a.error;
   const by=new Map(a.data.users.map(x=>[x.id,x]));
   return reply({users:p.data.map(x=>({...x,email:by.get(x.id)?.email??'',last_sign_in_at:by.get(x.id)?.last_sign_in_at??null}))});
  }
  if(password.length<6||password.length>72)return reply({error:'A senha provisória precisa ter pelo menos 6 caracteres.'},400);
  if(body.action==='create'){
   const name=String(body.name??'').trim(),email=String(body.email??'').trim().toLowerCase(),role=String(body.role??'');
   if(!name||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!['admin','technician'].includes(role))return reply({error:'Preencha nome, e-mail e perfil.'},400);
   const c=await db.auth.admin.createUser({email,password,email_confirm:true});
   if(c.error||!c.data.user)return reply({error:/already|registered|exists/i.test(c.error?.message??'')?'Já existe um usuário com esse e-mail.':'Não foi possível criar o usuário.'},400);
   const p=await db.from('profiles').insert({id:c.data.user.id,name,role,active:true,must_change_password:true});
   if(p.error){await db.auth.admin.deleteUser(c.data.user.id);return reply({error:'Não foi possível criar o perfil.'},400)}
   await audit(c.data.user.id,'usuário criado');return reply({saved:true});
  }
  if(body.action==='reset'){
   const id=String(body.userId??'');if(!/^[0-9a-f-]{36}$/i.test(id)||id===me.data.id)return reply({error:'Usuário inválido. Para a sua senha, use "Alterar minha senha".'},400);
   const target=await db.from('profiles').select('id').eq('id',id).maybeSingle();if(target.error||!target.data)return reply({error:'Usuário não encontrado.'},404);
   const r=await db.auth.admin.updateUserById(id,{password});if(r.error)return reply({error:'Senha recusada. Escolha outra.'},400);
   const p=await db.from('profiles').update({must_change_password:true}).eq('id',id);if(p.error)throw p.error;
   await audit(id,'senha redefinida pela gestão');return reply({saved:true});
  }
  return reply({error:'Ação inválida'},400);
 }catch(e){console.error(e);return reply({error:'Falha ao processar. Tente novamente.'},500)}
});
