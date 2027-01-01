import {PainelTeste} from './ponto/PainelTeste';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {OrderService} from './OrderService';
import {Importado,todas} from './Calendario';
import {normalizeHistory,type HistoryAttendance} from './domain/history.mjs';
import {diaCivil,somarDias,somarMeses} from './domain/calendario.mjs';
import {HorasCusto} from './HorasCusto';
import type {ViagemDoMes} from './domain/viagem.mjs';
import {Faturado,type GravarMarca} from './Faturado';
import {marcasPorCliente,referencias,type Marca} from './domain/faturado.mjs';
import {boletosDoMes,COBERTURAS,csv,fecharMes,FILTROS,porCliente,type BoletoDoMes,type Filtro,type Fontes} from './domain/fechamento.mjs';

import {formatarReais} from '../supabase/functions/financeiro/dominio/dinheiro.ts';

const br=(d:string)=>d.split('-').reverse().join('/');
const nomeMes=(d:string)=>new Date(d+'T12:00:00Z').toLocaleDateString('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'});
type Carga={mes:string;fontes:Fontes;equipamentos:Map<string,string>;pessoas:Map<string,string>;boletos:BoletoDoMes[]|'falha'|null;viagens:ViagemDoMes[]|'falha'};
type Aba=Filtro|'sem'|'avisos'|'boletos'|'horas';

/** null: o banco ainda não tem a tabela, e a marcação não aparece. */
async function lerMarcas(db:SupabaseClient,mes:string):Promise<Marca[]|'falha'|null>{
 const r=await db.from('billing_marks').select('id,client_id,month,items,reference,created_at,voided_at').eq('month',mes).is('voided_at',null).order('id').limit(1000);
 return r.error?(['PGRST205','42P01'].includes(r.error.code)?null:'falha'):(r.data??[]) as Marca[];
}

/** null: sem acesso ao Financeiro, o cartão não aparece. Uma falha aqui não derruba o resto da conferência. */
async function lerBoletos(db:SupabaseClient,mes:string):Promise<Carga['boletos']>{
 const acesso=await db.rpc('fin_tenho_acesso');
 if(acesso.error)return acesso.error.code==='PGRST202'?null:'falha';
 if(acesso.data!==true)return null;
 return todas((a,b)=>db.from('fin_boletos').select('id,numero,pagador,valor_centavos,vencimento,estado,situacao').gte('vencimento',mes).lte('vencimento',somarDias(somarMeses(mes,2),-1)).order('id').range(a,b)).catch(()=>'falha' as const) as Promise<Carga['boletos']>;
}

/** Sem a tabela no banco, não há viagem guardada a considerar. */
async function lerViagens(db:SupabaseClient,mes:string,fim:string):Promise<Carga['viagens']>{
 const r=await db.from('trip_records').select('total_cents,content').is('voided_at',null).gte('happened_on',mes).lte('happened_on',fim).order('id').limit(1000);
 return r.error?(['PGRST205','42P01'].includes(r.error.code)?[]:'falha'):(r.data??[]) as ViagemDoMes[];
}

async function carregar(db:SupabaseClient,mes:string):Promise<Carga>{
 const fim=somarDias(somarMeses(mes,1),-1);
 const [visitas,historico,tipos,avisos,contratos,equipamentos,clientes,pessoas,boletos,viagens]=await Promise.all([
  // Um dia de folga de cada lado para o fuso; a conta usa a data de Brasília.
  todas((a,b)=>db.from('visits').select('id,equipment_id,client_id,technician_id,status,started_at,ended_at,parts_used,parts_required,service_types(name)').eq('status','finalized').gte('started_at',somarDias(mes,-1)+'T00:00:00Z').lte('started_at',somarDias(fim,2)+'T00:00:00Z').order('id').range(a,b)),
  todas((a,b)=>db.from('historical_attendances').select('*,clients(name),historical_attendance_equipment(equipment_id),historical_attendance_executors(profile_id),historical_attendance_activities(service_type_id)').gte('attendance_date',mes).lte('attendance_date',fim).order('id').range(a,b)),
  todas((a,b)=>db.from('service_types').select('id,name').order('id').range(a,b)),
  todas((a,b)=>db.from('launch_requests').select('id,technician_id,client_id,client_name,service_date,message,status').eq('status','pending').gte('service_date',mes).lte('service_date',fim).order('id').range(a,b)),
  todas((a,b)=>db.from('contracts').select('id,equipment_id,client_id,starts_on,ends_on,active').order('id').range(a,b)),
  todas((a,b)=>db.from('equipment').select('id,name,asset_code,client_id,auvo_id').order('id').range(a,b)),
  todas((a,b)=>db.from('clients').select('id,name,auvo_id,tax_document').order('id').range(a,b)),
  todas((a,b)=>db.from('profiles').select('id,name').order('id').range(a,b)),
  lerBoletos(db,mes),
  lerViagens(db,mes,fim),
 ]);
 return {mes,boletos,viagens,fontes:{visitas,importados:normalizeHistory(historico,tipos),avisos,contratos,equipamentos,clientes},
  equipamentos:new Map(equipamentos.map(e=>[e.id,[e.name,e.asset_code].filter(Boolean).join(' ')])),pessoas:new Map(pessoas.map(p=>[p.id,p.name]))};
}

export function Fechamento(props:{db:SupabaseClient;navigate:(pagina:string)=>void}){
  if(import.meta.env.VITE_PONTO_TESTE==='1')return <PainelTeste db={props.db} area="servicos"/>;
  return <FechamentoOperacional {...props}/>;
}

function FechamentoOperacional({db,navigate}:Parameters<typeof Fechamento>[0]){
 const hoje=diaCivil(Date.now());
 const [mes,setMes]=useState(somarMeses(hoje,0)),[aba,setAba]=useState<Aba>('todos'),[carga,setCarga]=useState<Carga|null>(null),[falha,setFalha]=useState(false),[tentativa,setTentativa]=useState(0);
 const [os,setOs]=useState(''),[importado,setImportado]=useState<HistoryAttendance|null>(null);
 const pedido=useRef(0);
 const [marcas,setMarcas]=useState<{mes:string;lista:Marca[]|'falha'|null}|null>(null),[aviso,setAviso]=useState(''),[soFalta,setSoFalta]=useState(false);
 const relerMarcas=(m:string)=>lerMarcas(db,m).then(lista=>setMarcas({mes:m,lista}),()=>setMarcas({mes:m,lista:'falha'}));
 useEffect(()=>{setMarcas(null);setAviso('');void relerMarcas(mes)},[db,mes,tentativa]);
 useEffect(()=>{const n=++pedido.current;setFalha(false);setCarga(null);carregar(db,mes).then(c=>{if(n===pedido.current)setCarga(c)},()=>{if(n===pedido.current)setFalha(true)})},[db,mes,tentativa]);
 const dados=useMemo(()=>carga?fecharMes(carga.fontes,carga.mes):null,[carga]);
 const pronto=dados&&carga?.mes===mes;
 const filtro:Filtro=aba==='fora'||aba==='pecas'?aba:'todos';
 const lidas=marcas?.mes===mes&&Array.isArray(marcas.lista)?marcas.lista:null;
 const faturados=lidas?referencias(lidas):undefined,porDono=marcasPorCliente(lidas??[]);
 const itens=(dados?.itens.filter(FILTROS[filtro])??[]).filter(i=>!soFalta||!faturados?.has(i.id));
 // Depois de gravar ou recusar, lê de novo: a tela mostra sempre o que está no banco.
 const gravar:GravarMarca=async(funcao,args,feito)=>{
  const {error}=await db.rpc(funcao,args);
  setAviso(!error?feito:error.code==='P0001'?error.message+'.':'Não foi possível gravar. Confira a conexão e atualize antes de repetir.');
  await relerMarcas(mes);return !error;
 };
 const cobranca=carga&&Array.isArray(carga.boletos)&&dados?boletosDoMes(carga.fontes,dados.itens,carga.boletos,carga.mes):null;
 const cartoes:[Aba,string,number,string][]=dados?[
  ['todos','Atendimentos',dados.itens.length,porCliente(dados.itens).length+' cliente(s)'],
  ['fora','Sem contrato completo',dados.itens.filter(FILTROS.fora).length,'Conferir cobrança avulsa'],
  ['pecas','Com peças anotadas',dados.itens.filter(FILTROS.pecas).length,'Usadas ou necessárias'],
  ['sem','Contratos sem atendimento',dados.semAtendimento.length,'Equipamentos'],
  ['avisos','Lançamentos pendentes',dados.pendentes.length,'Antes de fechar o mês'],
  ['horas','Horas e custo',Math.round(dados.itens.reduce((n,i)=>n+(i.horas??0),0)),'Horas registradas'],
  ...(cobranca?[['boletos','Sem boleto aqui',cobranca.filter(c=>!c.boletos.length).length,'Clientes para conferir'] as [Aba,string,number,string]]:[]),
 ]:[];
 const baixar=()=>{
  const url=URL.createObjectURL(new Blob([csv(itens,faturados)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
  a.href=url;a.download='conferencia-'+mes.slice(0,7)+(filtro==='todos'?'':filtro==='fora'?'-sem-contrato':'-com-pecas')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),60_000);
 };

 return <div className="calendario fechamento">
  <div className="cal-barra">
   <div role="group" aria-label="Navegar"><button type="button" className="secondary-action" aria-label="Mês anterior" onClick={()=>setMes(somarMeses(mes,-1))}>‹</button><button type="button" className="secondary-action" onClick={()=>setMes(somarMeses(hoje,0))}>Mês atual</button><button type="button" className="secondary-action" aria-label="Próximo mês" onClick={()=>setMes(somarMeses(mes,1))}>›</button></div>
   <h3 aria-live="polite">{nomeMes(mes)}</h3>
   <button type="button" className="secondary-action" disabled={!pronto||!itens.length||aba==='sem'||aba==='avisos'||aba==='boletos'||aba==='horas'} onClick={baixar}>Baixar planilha (CSV)</button>
  </div>
  {falha?<section className="panel"><p role="alert">Não foi possível consultar os dados do mês.</p><button type="button" onClick={()=>setTentativa(n=>n+1)}>Tentar novamente</button></section>
  :!pronto?<p role="status">Carregando…</p>:<>
   <div className="fec-cartoes" role="group" aria-label="Resumo do mês">{cartoes.map(([id,nome,n,detalhe])=><button key={id} type="button" className="secondary-action" aria-pressed={aba===id} onClick={()=>setAba(id)}><small>{nome}</small><strong>{n}</strong><span>{detalhe}</span></button>)}</div>
   {carga.boletos==='falha'&&<p role="alert">Não foi possível consultar os boletos. O restante da conferência está completo.</p>}
   {marcas?.lista==='falha'&&<p role="alert">Não foi possível consultar o que já foi faturado.</p>}
   {aviso&&<p role="status">{aviso}</p>}
   {lidas&&(aba==='todos'||aba==='fora'||aba==='pecas')&&<label className="plan-opcao"><input type="checkbox" checked={soFalta} onChange={e=>setSoFalta(e.target.checked)}/>Mostrar só o que falta faturar</label>}
   {aba==='boletos'&&cobranca?<section className="panel" aria-label="Boletos do mês">
     <p className="muted">Boletos emitidos por aqui, com o CNPJ/CPF do cliente, vencendo em {nomeMes(mes)} ou no mês seguinte. Não vê boletos do Auvo ou do banco, e um boleto achado pode ser de outro serviço.</p>
     {cobranca.length?<ul>{cobranca.map(c=><li key={c.id}><b>{c.cliente}</b> · {c.atendimentos} atendimento(s){c.contrato&&' · com contrato'}
      {c.semDocumento?<small>Cadastro sem CNPJ/CPF completo: não dá para comparar.</small>:c.boletos.length?c.boletos.map(b=><small key={b.id}>{b.numero} · {formatarReais(b.valor_centavos)} · vence {br(b.vencimento)}{b.estado==='incerto'&&' · emissão a confirmar'}</small>):<small>Nenhum boleto por aqui.</small>}
      {c.documentoRepetido&&<small>O mesmo CNPJ/CPF está em mais de um cliente: os boletos podem ser do outro.</small>}
     </li>)}</ul>:<p>Nenhum cliente com atendimento ou contrato neste mês.</p>}
    </section>
   :aba==='horas'?<HorasCusto key={mes} db={db} itens={dados.itens} pessoas={carga.pessoas} viagens={carga.viagens}/>
   :aba==='sem'?<section className="panel" aria-label="Contratos sem atendimento">{dados.semAtendimento.length?<ul>{dados.semAtendimento.map((s,i)=><li key={i}><b>{s.cliente}</b> · {s.equipamento}</li>)}</ul>:<p>Todos os equipamentos com contrato tiveram atendimento registrado.</p>}</section>
   :aba==='avisos'?<section className="panel" aria-label="Lançamentos pendentes">{dados.pendentes.length?<><ul>{dados.pendentes.map(r=><li key={r.id}><b>{br(r.service_date)} · {r.client_name}</b> · {r.message}</li>)}</ul><button type="button" onClick={()=>navigate('Avisos aos técnicos')}>Abrir avisos aos técnicos</button></>:<p>Nenhum lançamento pendente neste mês.</p>}</section>
   :itens.length?porCliente(itens).map(g=><details key={g.id} className="panel fec-cliente"><summary><b>{g.cliente}</b><span>{g.itens.length} atendimento(s){g.itens.some(FILTROS.fora)&&' · conferir contrato'}{g.itens.some(FILTROS.pecas)&&' · peças'}{faturados&&(g.itens.every(i=>faturados.has(i.id))?' · faturado':g.itens.some(i=>faturados.has(i.id))?' · faturado em parte':'')}</span></summary>
     {lidas&&dados.itens.some(i=>i.clienteId===g.id)&&<Faturado clienteId={g.id} mes={mes} itens={dados.itens.filter(i=>i.clienteId===g.id)} marcas={porDono.get(g.id)??[]} gravar={gravar}/>}
     {g.itens.map(i=><article key={i.id}>
      <div><b>{br(i.dia)} · {i.servico}</b><small>{i.equipamentos.join(', ')||'Equipamento não informado'} · {COBERTURAS[i.cobertura]}</small>
       {faturados?.has(i.id)&&<small>Faturado: {faturados.get(i.id)}</small>}
       {i.pecasUsadas&&<small>Peças usadas: {i.pecasUsadas}</small>}{i.pecasNecessarias&&<small>Peças necessárias: {i.pecasNecessarias}</small>}
       {i.repetido&&<small>Há também um registro do Move Gestão neste dia e equipamento: confira se é o mesmo serviço.</small>}</div>
      <button type="button" className="secondary-action" onClick={()=>i.visita?setOs(i.visita):setImportado(i.importado!)}>Abrir</button>
     </article>)}
    </details>)
   :<section className="panel">Nenhum atendimento neste mês{(aba!=='todos'||soFalta)&&' com este filtro'}.</section>}
   <p className="muted cal-nota">Conta atendimentos finalizados no Move Gestão e importados; homologação fica de fora. O contrato é o do equipamento na data do serviço. Esta tela não define valores de cobrança, não emite cobrança. “Faturado” é só o que você marcar aqui.</p>
  </>}
  {os&&<OrderService db={db} id={os} onClose={()=>setOs('')}/>}
  {importado&&<Importado a={importado} equipamento={id=>carga?.equipamentos.get(id)??'Equipamento'} pessoa={id=>carga?.pessoas.get(id)??'Não informado'} fechar={()=>setImportado(null)}/>}
 </div>;
}
