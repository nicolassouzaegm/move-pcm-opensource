import {carimbo,relatos,type PedidoFerramenta,type Recibo} from './controleFerramentas';
import {useNoHistorico} from './voltar';
import {Filtros,filtrosAtivos} from './ui/Filtros';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import QRCode from 'qrcode';
import {todas} from './Calendario';
import {QrCamera} from './QrCamera';
import {enviarFoto,VerFoto} from './FotoFerramenta';
import {diaCivil,hora} from './domain/calendario.mjs';
import {comAlguem,CONDICOES,filtrar,MOVIMENTOS,movimentosPossiveis,temDestino,termoPendente,ultimas,type Condicao,type Ferramenta,type Movimento,type Registro} from './domain/ferramentas.mjs';
import './calendario.css';

const br=(d:string)=>d.split('-').reverse().join('/');
const quando=(v:string)=>br(diaCivil(v))+' '+hora(v);
type Pessoa={id:string;name:string;active:boolean;role:string};
type Equipe={id:number;name:string;active:boolean};
type Aviso={id:number;tool_id:string;profile_id:string;resolved_at:string|null;kind:keyof typeof relatos;note:string;created_at:string};
type Dados={ferramentas:Ferramenta[];movimentos:Registro[];pessoas:Pessoa[];equipes:Equipe[];membros:{team_id:number;profile_id:string}[];pedidos:PedidoFerramenta[];recebidos:Recibo[];avisos:Aviso[]};

async function carregar(db:SupabaseClient):Promise<Dados>{
 const [ferramentas,movimentos,pessoas,equipes,membros,recebidos,pedidos,avisos]=await Promise.all([
  todas((a,b)=>db.from('tools').select('id,code,name,manufacturer,model,serial_number,condition,calibration_due,holder_id,team_id,lost,active,photo_path').order('id').range(a,b)),
  todas((a,b)=>db.from('tool_movements').select('id,tool_id,kind,from_id,to_id,from_team,to_team,condition,note,created_at,accepted_at').order('id').range(a,b)),
  todas((a,b)=>db.from('profiles').select('id,name,active,role').order('name').order('id').range(a,b)),
  todas((a,b)=>db.from('tool_teams').select('id,name,active').order('name').order('id').range(a,b)),
  todas((a,b)=>db.from('tool_team_members').select('team_id,profile_id').order('team_id').order('profile_id').range(a,b)),
  todas((a,b)=>db.from('tool_receipts').select('*').order('movement_id').order('profile_id').range(a,b)),
  todas((a,b)=>db.from('tool_requests').select('*').order('id',{ascending:false}).range(a,b)),
  todas((a,b)=>db.from('tool_reports').select('*').order('id').range(a,b)),
 ]);
 return {ferramentas,movimentos,pessoas,equipes,membros,recebidos,pedidos,avisos};
}
/** Mensagem do banco quando é uma regra; o resto vira um aviso de conexão. */
const motivo=(e:{message?:string;code?:string})=>e.code==='23505'?'Este registro já existe.':e.code==='23514'?'Confira o tamanho dos campos preenchidos.':e.code==='P0001'?e.message!+'.':'Não foi possível gravar. Confira a conexão e tente de novo.';

export function Ferramentas({db}:{db:SupabaseClient}){
 const [aba,abrir]=useState('Visão geral');
 const hoje=diaCivil(Date.now());
 const [dados,setDados]=useState<Dados|null>(null),[falha,setFalha]=useState(false),[tentativa,setTentativa]=useState(0);
 const [termo,setTermo]=useNoHistorico('ferramentas-termo',''),[situacao,setSituacao]=useNoHistorico('ferramentas-situacao',''),[aberta,setAberta]=useState(''),[aviso,setAviso]=useState(''),[enviando,setEnviando]=useState(false);
 const pedido=useRef(0);
 const ler=()=>{const n=++pedido.current;setFalha(false);return carregar(db).then(d=>{if(n===pedido.current)setDados(d)},()=>{if(n===pedido.current){setDados(null);setFalha(true)}})};
 useEffect(()=>{void ler()},[db,tentativa]);
 if(falha)return <section className="panel"><p role="alert">Não foi possível consultar as ferramentas.</p><button type="button" onClick={()=>setTentativa(n=>n+1)}>Tentar novamente</button></section>;
 if(!dados)return <p role="status">Carregando…</p>;
  const nomes=new Map<any,string>([...dados.pessoas.map(p=>[p.id,p.name] as const),...dados.equipes.map(e=>[e.id,e.name] as const)]),ult=ultimas(dados.movimentos);
 const daEquipe=(id:number)=>dados.membros.filter(m=>m.team_id===id).map(m=>m.profile_id);
 const com=(holder?:string|null,team?:number|null)=>team?(nomes.get(team)??'Equipe')+' ('+daEquipe(team).map(id=>nomes.get(id)??'?').join(' + ')+')':holder?nomes.get(holder)??'pessoa não identificada':'';
 /** Quem ainda não marcou o recebimento desta movimentação. */
 const faltam=(m:Registro)=>(m.to_team?daEquipe(m.to_team):m.to_id?[m.to_id]:[]).filter(id=>!dados.recebidos.some(r=>r.movement_id===m.id&&r.profile_id===id));
 const equipes=dados.equipes.filter(e=>e.active),colaboradores=dados.pessoas.filter(p=>p.active&&p.role==='technician');
 const pendentes=dados.pedidos.filter(p=>p.status==='pendente');
 const avisos=dados.avisos.filter(a=>!a.resolved_at);
 const devolucoes=avisos.filter(a=>a.kind==='devolucao');
 const estoque=dados.ferramentas.filter(f=>f.active&&!comAlguem(f)&&!f.lost&&f.condition!=='danificada');
 const geral=aba==='Visão geral';
 const filtros:Record<string,string>={'Nova entrega':'estoque','Estoque':'estoque','Com a equipe':'entregue','Aguardando confirmação':'termo'};
 const lista=filtrar(aba==='Nova entrega'?estoque:dados.ferramentas,{termo,situacao:filtros[aba]??situacao},nomes,hoje,dados.movimentos);
 const contar=(s:string)=>filtrar(dados.ferramentas,{situacao:s},nomes,hoje,dados.movimentos).length;
 // Depois de gravar ou recusar, lê de novo: a tela mostra sempre o que está no banco.
 const gravar=async(funcao:string,args:Record<string,unknown>,feito:string)=>{
  const {error}=await db.rpc(funcao,args);
  setAviso(error?motivo(error):feito);await ler();return !error;
 };
 const abas=['Visão geral','Solicitações','Nova entrega','Aguardando confirmação','Devoluções','Ocorrências','Com a equipe','Estoque','Histórico','Cadastros'];
 const totais:Record<string,number>={'Solicitações':pendentes.length,'Aguardando confirmação':contar('termo'),'Devoluções':devolucoes.length,'Ocorrências':avisos.length-devolucoes.length,'Com a equipe':contar('entregue'),'Estoque':contar('estoque')};
 function ir(nome:string){abrir(nome);setSituacao('');setTermo('');setAberta('');setAviso('');void ler()}
 return <div className="calendario planejamento ferramentas epi-panel">
  <h2>Ferramentas e equipamentos</h2>
  <div className="epi-filters" role="group" aria-label="Áreas de ferramentas">{abas.map(a=><button type="button" key={a} aria-pressed={aba===a} onClick={()=>ir(a)}>{a}{totais[a]>0&&<b> {totais[a]}</b>}</button>)}</div>
  {aviso&&<p role="status">{aviso}</p>}
  {geral&&<div className="epi-actions">{['Solicitações','Devoluções','Ocorrências'].map(a=><button key={a} className="secondary-action" onClick={()=>ir(a)}>{a} · {totais[a]}</button>)}</div>}
  {aba==='Solicitações'&&<>
   {!pendentes.length&&<p>Nenhuma solicitação em aberto.</p>}
   {pendentes.map(p=><AtenderPedido key={p.id} p={p} pessoa={nomes.get(p.profile_id)??'Colaborador'} estoque={estoque} gravar={gravar}/>)}
  </>}
  {(aba==='Devoluções'||aba==='Ocorrências')&&<>
   {!totais[aba]&&<p>Nenhuma pendência.</p>}
   {avisos.filter(a=>(a.kind==='devolucao')===(aba==='Devoluções')).map(a=>{
    const f=dados.ferramentas.find(x=>x.id===a.tool_id);
    return <section key={a.id} className="cal-dia">
     <h4>{relatos[a.kind]} · {f?.name} · {f?.code}</h4>
     <p>{nomes.get(a.profile_id)} · {quando(a.created_at)} · {a.note}</p>
     {avisos.filter(o=>o.tool_id===a.tool_id&&o.id!==a.id).map(o=><p key={o.id}>{relatos[o.kind]} · {o.note}</p>)}
     {f&&<button onClick={()=>{ir('Com a equipe');setTermo(f.code);setAberta(f.id)}}>Conferir item e registrar movimentação</button>}
     {a.kind!=='devolucao'&&<button className="secondary-action" onClick={()=>void gravar('pcm_resolve_tool_report',{p_id:a.id},'Aviso resolvido.')}>Marcar como resolvido</button>}
    </section>})}
  </>}
  {aba==='Histórico'&&<>
   <h3>Movimentações e confirmações</h3>
   {dados.movimentos.slice().reverse().map(m=>{const f=dados.ferramentas.find(x=>x.id===m.tool_id);return <article className="epi-row" key={m.id}>
    <b>{MOVIMENTOS[m.kind]} · {f?.name} · {f?.code}</b><small>{quando(m.created_at)} · {com(m.to_id,m.to_team)||com(m.from_id,m.from_team)} · {CONDICOES[m.condition]} {m.note}</small>
    {dados.recebidos.filter(r=>r.movement_id===m.id).map(r=><small key={r.profile_id}>{carimbo(r,nomes.get(r.profile_id)??'Colaborador')}</small>)}
   </article>})}
   <h3>Solicitações e ocorrências</h3>
   {dados.pedidos.map(p=><p key={p.id}>{quando(p.created_at)} · {nomes.get(p.profile_id)} · {p.item} · {p.status} · {p.note} {p.reply}</p>)}
   {dados.avisos.slice().reverse().map(a=><p key={a.id}>{quando(a.created_at)} · {nomes.get(a.profile_id)} · {dados.ferramentas.find(f=>f.id===a.tool_id)?.code} · {relatos[a.kind]} · {a.note} · {a.resolved_at?'Resolvida':'Pendente'}</p>)}
  </>}
  {(geral||aba==='Cadastros')&&<>
  <details className="cal-dia"><summary>+ Cadastrar ferramenta</summary><Cadastro gravar={gravar}/></details>
  <details className="cal-dia"><summary>Equipes ({equipes.length})</summary>
   {dados.equipes.map(e=><details key={e.id}><summary>{e.name}{!e.active&&' (desativada)'} · {daEquipe(e.id).map(id=>nomes.get(id)??'?').join(' + ')}</summary><Time key={daEquipe(e.id).join()+e.name+e.active} equipe={e} membros={daEquipe(e.id)} pessoas={colaboradores} gravar={gravar}/></details>)}
   <details><summary>+ Nova equipe</summary><Time membros={[]} pessoas={colaboradores} gravar={gravar}/></details>
  </details>
  </>}
  {geral&&<div className="fec-cartoes"  role="group" aria-label="Situação">{([['','Ativas'],['estoque','No estoque'],['entregue','Com a equipe'],['termo','Falta marcar recebimento'],['perdida','Perdidas'],['baixada','Baixadas']] as const).map(([s,n])=><button key={s} type="button" className="secondary-action" aria-pressed={situacao===s} onClick={()=>setSituacao(s)}><span>{n}</span><strong>{contar(s)}</strong></button>)}</div>}
  {(geral||aba==='Cadastros'||aba in filtros)&&<>
  {aba==='Nova entrega'&&<p>Escolha uma unidade disponível para entregar a uma pessoa ou equipe.</p>}
  <Filtros ativos={filtrosAtivos(termo)} limpar={()=>setTermo('')}><input type="search" aria-label="Buscar ferramenta" placeholder="Fabricante, modelo, série ou responsável" value={termo} onChange={e=>setTermo(e.target.value)}/><QrCamera onRead={v=>{setSituacao('');setTermo(v.trim())}}/></Filtros>
  {lista.map(f=>{const pendente=termoPendente(ult.get(f.id)),quem=com(f.holder_id,f.team_id);return <section key={f.id} className="cal-dia" aria-label={f.code}>
   <h4>{f.name} <small>{f.code}{f.serial_number&&' · série '+f.serial_number}</small></h4>
   <p>{f.lost?'PERDIDA · estava com '+(quem||'o estoque'):quem?'Com '+quem:'No estoque'} · Estado: {CONDICOES[f.condition].toLocaleLowerCase('pt-BR')}{!f.active&&' · baixada'}</p>
   {pendente&&faltam(pendente).length>0&&<p className="plan-alerta">Falta marcar recebimento: {faltam(pendente).map(id=>nomes.get(id)??'?').join(' e ')}.</p>}
   <button type="button" className="secondary-action" aria-expanded={aberta===f.id} onClick={()=>setAberta(aberta===f.id?'':f.id)}>{aberta===f.id?'Fechar':'Entregar e ver histórico'}</button>
   {aberta===f.id&&<>
    {movimentosPossiveis(f).length>0&&<Movimentar key={f.holder_id+'|'+f.team_id+'|'+f.lost} f={f} pessoas={dados.pessoas.filter(p=>p.active&&p.id!==f.holder_id)} equipes={equipes.filter(e=>e.id!==f.team_id&&daEquipe(e.id).length>0).map(e=>({id:e.id,name:com(null,e.id)}))} gravar={gravar}/>}
    <VerFoto key={f.photo_path} db={db} caminho={f.photo_path} nome={f.name}/>
    <label>{f.photo_path?'Trocar a foto':'Adicionar foto'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={enviando} onChange={async e=>{const a=e.target.files?.[0];e.target.value='';if(!a)return;setEnviando(true);setAviso('Enviando a foto…');try{await enviarFoto(db,f.id,a);setAviso('Foto guardada.');await ler()}catch(x){setAviso((x as Error).message)}finally{setEnviando(false)}}}/></label>
    <h4>Histórico</h4>
    <ul>{dados.movimentos.filter(m=>m.tool_id===f.id).sort((a,b)=>b.id-a.id).map(m=>{const recebeu=dados.recebidos.filter(r=>r.movement_id===m.id).map(r=>carimbo(r,nomes.get(r.profile_id)??'?'));return <li key={m.id}>{quando(m.created_at)} · {MOVIMENTOS[m.kind]}{m.to_id||m.to_team?' para '+(nomes.get(m.to_team??m.to_id)??'?'):m.from_id||m.from_team?' (estava com '+(nomes.get(m.from_team??m.from_id)??'?')+')':''} · estado {CONDICOES[m.condition].toLocaleLowerCase('pt-BR')}{recebeu.length>0&&' · '+recebeu.join(' e ')}{m.note&&' · '+m.note}</li>})}</ul>
    {!dados.movimentos.some(m=>m.tool_id===f.id)&&<p className="muted">Sem movimentações.</p>}
    <details><summary>Corrigir cadastro ou dar baixa</summary><Cadastro f={f} gravar={gravar}/></details>
    <Etiqueta f={f}/>
   </>}
  </section>})}
  {!lista.length&&<section className="panel">{dados.ferramentas.length?'Nenhuma ferramenta com este filtro.':'Nenhuma ferramenta cadastrada.'}</section>}
  </>}
  <p className="muted cal-nota">Perda e dano ficam registrados para apuração. Nada aqui gera desconto ou cobrança.</p>
 </div>;
}

type Gravar=(funcao:string,args:Record<string,unknown>,feito:string)=>Promise<boolean>;

function Cadastro({f,gravar}:{f?:Ferramenta;gravar:Gravar}){
 const [ocupado,setOcupado]=useState(false);
 const enviar=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const form=e.currentTarget,d=new FormData(form),texto=(n:string)=>String(d.get(n)??'').trim();
  setOcupado(true);
  const ok=await gravar('pcm_tool_register',{p_id:f?.id??null,p_manufacturer:texto('manufacturer'),p_model:texto('model'),p_serial:texto('serial'),p_active:f?d.get('active')==='on':true},f?'Cadastro atualizado.':'Ferramenta cadastrada.');
  setOcupado(false);if(ok&&!f)form.reset();
 };
 return <form className="ferr-form" onSubmit={enviar}>
  <label>Fabricante<input name="manufacturer" required maxLength={80} defaultValue={f?.manufacturer}/></label>
  <label>Modelo<input name="model" required maxLength={80} defaultValue={f?.model}/></label>
  <label>Número de série<input name="serial" maxLength={80} defaultValue={f?.serial_number}/></label>
  {f&&<label className="plan-opcao"><input type="checkbox" name="active" defaultChecked={f.active}/> Em uso (desmarque para dar baixa)</label>}
  <button type="submit" disabled={ocupado}>{f?'Salvar cadastro':'Cadastrar'}</button>
 </form>;
}

function Time({equipe,membros,pessoas,gravar}:{equipe?:Equipe;membros:string[];pessoas:Pessoa[];gravar:Gravar}){
 const [nome,setNome]=useState(equipe?.name??''),[marcados,setMarcados]=useState(membros),[ativa,setAtiva]=useState(equipe?.active??true),[ocupado,setOcupado]=useState(false);
 const enviar=async(e:FormEvent)=>{
  e.preventDefault();setOcupado(true);
  const ok=await gravar('pcm_save_tool_team',{p_id:equipe?.id??null,p_name:nome.trim(),p_members:marcados,p_active:ativa},equipe?'Equipe atualizada.':'Equipe cadastrada.');
  setOcupado(false);if(ok&&!equipe){setNome('');setMarcados([])}
 };
 return <form className="ferr-form" aria-label={equipe?'Editar '+equipe.name:'Nova equipe'} onSubmit={enviar}>
  <label>Nome da equipe<input required maxLength={60} value={nome} onChange={e=>setNome(e.target.value)} placeholder="Ex.: Equipe 4"/></label>
  {pessoas.map(p=><label className="plan-opcao" key={p.id}><input type="checkbox" checked={marcados.includes(p.id)} onChange={e=>setMarcados(m=>e.target.checked?[...m,p.id]:m.filter(x=>x!==p.id))}/> {p.name}</label>)}
  {equipe&&<label className="plan-opcao"><input type="checkbox" checked={ativa} onChange={e=>setAtiva(e.target.checked)}/> Equipe ativa</label>}
  <button type="submit" disabled={ocupado||!nome.trim()||!marcados.length}>{equipe?'Salvar equipe':'Cadastrar equipe'}</button>
 </form>;
}

function Movimentar({f,pessoas,equipes,gravar}:{f:Ferramenta;pessoas:Pessoa[];equipes:{id:number;name:string}[];gravar:Gravar}){
 const tipos=movimentosPossiveis(f);
 const [tipo,setTipo]=useState<Movimento>(tipos[0]),[para,setPara]=useState(''),[estado,setEstado]=useState<Condicao>(f.condition),[nota,setNota]=useState(''),[ocupado,setOcupado]=useState(false);
 const enviar=async(e:FormEvent)=>{
  e.preventDefault();setOcupado(true);
  await gravar('pcm_move_tool',{p_tool:f.id,p_kind:tipo,p_expected_holder:f.holder_id,p_to:temDestino(tipo)&&para.startsWith('p:')?para.slice(2):null,p_condition:estado,p_note:nota.trim(),p_to_team:temDestino(tipo)&&para.startsWith('e:')?Number(para.slice(2)):null,p_expected_team:f.team_id??null},MOVIMENTOS[tipo]+' registrada.');
  setOcupado(false);
 };
 return <form className="ferr-form" onSubmit={enviar}>
  <label>Registrar<select value={tipo} onChange={e=>setTipo(e.target.value as Movimento)}>{tipos.map(t=><option key={t} value={t}>{MOVIMENTOS[t]}</option>)}</select></label>
  {temDestino(tipo)&&<label>Para<select required value={para} onChange={e=>setPara(e.target.value)}><option value="">Escolha a equipe ou pessoa</option>{equipes.length>0&&<optgroup label="Equipes">{equipes.map(e=><option key={e.id} value={'e:'+e.id}>{e.name}</option>)}</optgroup>}<optgroup label="Pessoas">{pessoas.map(p=><option key={p.id} value={'p:'+p.id}>{p.name}</option>)}</optgroup></select></label>}
  <label>Estado agora<select value={estado} onChange={e=>setEstado(e.target.value as Condicao)}>{Object.entries(CONDICOES).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
  <label>{tipo==='perda'?'O que aconteceu':tipo==='recuperacao'?'Apuração':'Observação'}<input maxLength={500} required={tipo==='perda'} value={nota} onChange={e=>setNota(e.target.value)}/></label>
  <button type="submit" disabled={ocupado}>Registrar {MOVIMENTOS[tipo].toLocaleLowerCase('pt-BR')}</button>
 </form>;
}

/** QR só com o código: o leitor desta tela encontra a ferramenta. Não dá acesso a nada. */
function Etiqueta({f}:{f:Ferramenta}){
 const [imagem,setImagem]=useState(''),[erro,setErro]=useState(false);
 const gerar=()=>QRCode.toDataURL(f.code,{errorCorrectionLevel:'Q',width:360,margin:4}).then(setImagem,()=>setErro(true));
 if(!imagem)return <><button type="button" className="secondary-action" onClick={()=>void gerar()}>Gerar etiqueta QR</button>{erro&&<p role="alert">Não foi possível gerar a etiqueta.</p>}</>;
 return <figure className="ferr-etiqueta"><img src={imagem} alt={'QR do código '+f.code} width={180} height={180}/><figcaption>{f.code} · {f.name}</figcaption><a href={imagem} download={'etiqueta-'+f.code+'.png'}>Baixar imagem para imprimir</a></figure>;
}

function AtenderPedido({p,pessoa,estoque,gravar}:{p:PedidoFerramenta;pessoa:string;estoque:Ferramenta[];gravar:Gravar}){
 const [recusar,setRecusar]=useState(false),[ocupado,setOcupado]=useState(false);
 async function enviar(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const d=new FormData(e.currentTarget);
  setOcupado(true);
  try{
   await gravar('pcm_decide_tool',{p_id:p.id,p_tool:recusar?null:d.get('unidade'),p_reply:d.get('resposta')},recusar?'Solicitação recusada.':'Entrega registrada. Aguardando confirmação.')
  }finally{setOcupado(false)}
 }
 return <form className="cal-dia ferr-form" onSubmit={enviar}>
  <h4>{p.item} · {pessoa}</h4><small>{quando(p.created_at)} {p.note}</small>
  <label>Atendimento<select onChange={e=>setRecusar(e.target.value==='recusar')}><option value="entregar">Entregar</option><option value="recusar">Recusar</option></select></label>
  {!recusar&&<label>Item em estoque<select name="unidade" required><option value="">{estoque.length?'Escolha a unidade':'Sem unidades disponíveis'}</option>{estoque.map(f=><option key={f.id} value={f.id}>{f.name} · {f.code} · {CONDICOES[f.condition]}</option>)}</select></label>}
  <label>{recusar?'Motivo da recusa':'Observação (opcional)'}<input name="resposta" required={recusar} maxLength={500}/></label>
  <button disabled={ocupado}>{recusar?'Confirmar recusa':'Confirmar entrega'}</button>
 </form>
}
