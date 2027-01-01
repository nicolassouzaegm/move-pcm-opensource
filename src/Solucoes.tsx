import {useNoHistorico} from './voltar';
import {Filtros,filtrosAtivos} from './ui/Filtros';
import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {todas} from './Calendario';
import {loadHistory} from './history';
import {OrderService} from './OrderService';
import {diaCivil} from './domain/calendario.mjs';
import {buscar,modelos,type Registro} from './domain/solucoes.mjs';
import './calendario.css';

const br=(d:string)=>d.split('-').reverse().join('/');
const TESTE=['0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002'];
type Linha=Record<string,any>;
type Dados={registros:Registro[];equipamentos:Linha[];clientes:Map<string,string>};

async function carregar(db:SupabaseClient):Promise<Dados>{
 const [visitas,importados,equipamentos,clientes]=await Promise.all([
  todas((a,b)=>db.from('visits').select('id,equipment_id,client_id,technician_id,started_at,ended_at,description,fault_description,pending_description,parts_used,parts_required').eq('status','finalized').order('id').range(a,b)),
  loadHistory(db),
  todas((a,b)=>db.from('equipment').select('id,name,asset_code,manufacturer_model').order('id').range(a,b)),
  todas((a,b)=>db.from('clients').select('id,name,auvo_id').order('id').range(a,b)),
 ]);
 const deTeste=new Set(clientes.filter(c=>String(c.auvo_id??'').startsWith('PCM-TEST-')).map(c=>c.id));
 const registros:Registro[]=[
  ...visitas.filter(v=>!TESTE.includes(v.technician_id)).map(v=>({id:v.id,origem:'pcm' as const,data:diaCivil(Date.parse(v.ended_at??v.started_at)),tarefa:null,clientId:v.client_id,equipamentos:[v.equipment_id],falha:v.fault_description,servico:v.description,pecas:v.parts_used,necessarias:v.parts_required,pendencia:v.pending_description})),
  ...importados.map(a=>({id:a.id,origem:'auvo' as const,data:a.date,tarefa:a.auvoId,clientId:a.clientId,equipamentos:a.equipmentIds,falha:a.fault,servico:a.description,pecas:a.partsUsed,necessarias:a.partsRequired,pendencia:a.pending})),
 ].filter(r=>!deTeste.has(r.clientId));
 return {registros,equipamentos,clientes:new Map(clientes.map(c=>[c.id,c.name]))};
}

export function Solucoes({db}:{db:SupabaseClient}){
 const [dados,setDados]=useState<Dados|null>(null),[falha,setFalha]=useState(false),[tentativa,setTentativa]=useState(0);
 const [termo,setTermo]=useNoHistorico('solucoes-termo',''),[modelo,setModelo]=useNoHistorico('solucoes-modelo',''),[limite,setLimite]=useNoHistorico('solucoes-limite',20),[os,setOs]=useState('');
 useEffect(()=>{let vale=true;setFalha(false);carregar(db).then(d=>{if(vale)setDados(d)},()=>{if(vale){setDados(null);setFalha(true)}});return()=>{vale=false}},[db,tentativa]);
 if(falha)return <section className="panel"><p role="alert">Não foi possível consultar os atendimentos.</p><button type="button" onClick={()=>setTentativa(n=>n+1)}>Tentar novamente</button></section>;
 if(!dados)return <p role="status">Carregando…</p>;
 const lista=buscar(dados.registros,dados.equipamentos as any,{termo,modelo});
 const nomes=new Map(dados.equipamentos.map(e=>[e.id,[e.name,e.asset_code,e.manufacturer_model&&'('+e.manufacturer_model+')'].filter(Boolean).join(' ')]));
 return <div className="calendario planejamento ferramentas">
  <p>Procura no que foi escrito nos atendimentos já feitos, do PCM e importados do Auvo. Mostra o registro original: confira antes de repetir o reparo.</p>
  <div className="ferr-form">
   <label>Falha, serviço ou peça<input type="search" value={termo} onChange={e=>{setTermo(e.target.value);setLimite(20)}} placeholder="Ex.: porta não fecha"/></label>
   <Filtros ativos={filtrosAtivos(modelo)} limpar={()=>{setModelo('');setLimite(20)}}><label>Fabricante e modelo<select value={modelo} onChange={e=>{setModelo(e.target.value);setLimite(20)}}><option value="">Todos</option>{modelos(dados.equipamentos as any).map(m=><option key={m.chave} value={m.chave}>{m.nome}</option>)}</select></label></Filtros>
  </div>
  {(termo.trim()||modelo)&&<p><a href={'https://drive.google.com/drive/search?q='+encodeURIComponent([termo.trim(),modelos(dados.equipamentos as any).find(m=>m.chave===modelo)?.nome].filter(Boolean).join(' '))} target="_blank" rel="noopener noreferrer">Procurar manuais no Drive</a> <small>Abre o seu Drive, que procura também dentro dos PDFs.</small></p>}
  <p role="status">{!termo.trim()&&!modelo?'Digite o que procura ou escolha um modelo.':lista.length===0?'Nenhum atendimento com isso escrito.':lista.length===1?'1 atendimento':lista.length+' atendimentos'}</p>
  {lista.slice(0,limite).map(r=><article className="cal-dia" key={r.origem+r.id}>
   <b>{br(r.data)} · {dados.clientes.get(r.clientId)??'Cliente não identificado'}</b>
   <p>{r.equipamentos.map(id=>nomes.get(id)??'Equipamento não identificado').join(' · ')||'Sem equipamento'}</p>
   {r.falha&&<p>Falha: {r.falha}</p>}{r.servico&&<p>Serviço: {r.servico}</p>}{r.pecas&&<p>Peças usadas: {r.pecas}</p>}{r.necessarias&&<p>Peças necessárias: {r.necessarias}</p>}{r.pendencia&&<p>Pendência: {r.pendencia}</p>}
   {r.origem==='pcm'?<button type="button" onClick={()=>setOs(r.id)}>Abrir OS</button>:<small>Origem: Auvo, tarefa {r.tarefa}</small>}
  </article>)}
  {lista.length>limite&&<button type="button" onClick={()=>setLimite(n=>n+20)}>Mostrar mais</button>}
  {os&&<OrderService db={db} id={os} onClose={()=>setOs('')}/>}
 </div>;
}
