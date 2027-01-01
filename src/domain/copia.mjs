// Cópia dos dados do PCM para o aparelho do gestor: o que o login dele consegue ler, com conferência por SHA-256.
import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate';

export const BUCKETS=['pcm-attachments','move-proposal-files','pcm-tools','pcm-safety','pcm-trips','pcm-finance','pcm-epi'];
/** [tabela, colunas de ordenação (chave primária), colunas permitidas quando nem todas podem ser lidas]. */
export const TABELAS=[
 ['attachments','id'],['audit_events','id'],['auvo_delivery_settings','singleton'],['auvo_historical_tasks','auvo_task_id'],['auvo_sync_history','id'],['auvo_technicians','auvo_id'],
 ['billing_marks','id'],['clients','id'],['company_vehicles','id'],['contracts','id'],['document_sends','id'],['downtime_events','id'],['equipment','id'],['equipment_client_history','id'],['equipment_types','id'],['epi_requests','id'],['pcm_charges','visit_id'],['pcm_value_categories','id'],['pcm_compositions','id'],['pcm_composition_items','id'],['pcm_epi_catalog','id'],['pcm_epi_units','id'],['pcm_epi_balances','catalog_id,state'],['pcm_epi_returns','id'],['pcm_epi_movements','id'],['failure_classifications','visit_id'],
 ['fin_a_pagar','id'],['fin_ajustes','unico'],['fin_anexos','id'],['fin_auvo_importacoes','id'],['fin_auvo_titulos','origem_chave'],['fin_baixas','id'],['fin_boletos','id'],['fin_categorias','id'],['fin_contas_auvo','codigo'],['fin_envios','id'],['fin_eventos','id'],['fin_fornecedores','id'],['fin_historico','id'],['fin_movimentacoes','id'],['fin_painel','unico'],['fin_painel_nomes','lado,chave'],['fin_regras','id'],['fin_sincronizacoes','fonte'],['fin_titulos','id'],
 ['historical_attendance_activities','attendance_id,service_type_id'],['historical_attendance_equipment','attendance_id,equipment_id'],['historical_attendance_executors','attendance_id,profile_id'],['historical_attendances','id'],
 ['inspection_documents','id'],['integration_outbox','id'],['laudo_avisos','id'],['laudo_contatos','client_name'],['laudos','id'],['launch_requests','id'],['maintenance_case_visits','visit_id'],['maintenance_cases','id'],['maintenance_cycles','id'],
 ['move_attachments','id'],['move_clients','id'],['move_equipment_models','id'],['move_norm_catalog','id'],['move_proposals','id'],['move_revisions','id'],['move_service_catalog','id'],['move_settings','id'],['move_status_events','id'],
 ['plan_day_items','id'],['plan_items','id'],['plan_versions','id'],['profiles','id'],['review_requests','id'],['review_settings','unico'],['safety_documents','id'],['safety_files','id'],['safety_incidents','id'],['safety_records','id'],['scheduled_occurrences','id'],['service_types','id'],['signature_requests','id','id,visit_id,signed_at'],['technical_pending','id'],['tool_movements','id'],['tool_receipts','movement_id,profile_id'],['tool_reports','id'],['tool_requests','id'],['tool_team_members','team_id,profile_id'],['tool_teams','id'],['tools','id'],
 ['contract_adjustments','id'],['contract_prices','client_id'],['trip_files','id'],['trip_records','id'],['vendas_ajustes','unico'],['vendas_buscas','id'],['vendas_licitacoes','id'],['vendas_negocios','id'],['visit_amendments','id'],['visit_book_records','visit_id'],['visit_item_results','id'],['visit_os_reviews','id'],['visits','id'],
];
export const FORA_DA_COPIA=[
 'Logins e senhas (Auth do Supabase)',
 'Estrutura do banco, regras de acesso, funções e tarefas agendadas',
 'Tabelas internas que o aplicativo não pode ler (cópias de propostas, municípios, registros de remoção)',
 'Chaves e configurações das integrações',
 'Rascunhos ainda não sincronizados nos celulares',
];

export async function sha256(bytes){
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
}
/** Lê uma tabela em páginas. `pagina(de)` devolve {linhas,total}; o servidor pode limitar o tamanho da página. */
export async function lerTabela(pagina){
 const linhas=[];let total=null;
 for(;;){
  const r=await pagina(linhas.length);
  total??=r.total;
  linhas.push(...r.linhas);
  if(!r.linhas.length||(total!==null&&linhas.length>=total))return {linhas,total};
 }
}
/**
 * fonte: {pagina(tabela,ordem,colunas,de), listar(bucket), baixar(bucket,caminho)}.
 * Nada é omitido em silêncio: falha de tabela ou arquivo entra em `falhas`.
 */
export async function montarCopia(fonte,{versao,geradoEm,avisar=()=>{}},tabelas=TABELAS,buckets=BUCKETS){
 const entradas={},itens=[],falhas=[];
 const guardar=async(nome,bytes,extra,comprimir)=>{entradas[nome]=[bytes,{level:comprimir?6:0}];itens.push({nome,bytes:bytes.length,sha256:await sha256(bytes),...extra})};
 for(const [tabela,ordem,colunas] of tabelas){
  avisar('Lendo '+tabela+'…');
  try{
   const {linhas,total}=await lerTabela(de=>fonte.pagina(tabela,ordem,colunas??'*',de));
   if(total!==null&&linhas.length!==total)falhas.push(tabela+': lidas '+linhas.length+' de '+total+' linhas (mudou durante a cópia?)');
   await guardar('tabelas/'+tabela+'.json',strToU8(JSON.stringify(linhas)),{linhas:linhas.length},true);
  }catch(e){falhas.push(tabela+': '+(e?.message??e))}
 }
 for(const bucket of buckets){
  let caminhos=[];
  try{caminhos=await fonte.listar(bucket)}catch(e){falhas.push('arquivos de '+bucket+': '+(e?.message??e));continue}
  for(const [i,caminho] of caminhos.entries()){
   avisar('Baixando arquivo '+(i+1)+' de '+caminhos.length+'…');
   try{await guardar('arquivos/'+bucket+'/'+caminho,await fonte.baixar(bucket,caminho),{},false)}
   catch(e){falhas.push(bucket+'/'+caminho+': '+(e?.message??e))}
  }
 }
 const manifesto={formato:'move-pcm-copia',versaoFormato:1,versaoAplicativo:versao,geradoEm,aviso:'Contém somente o que o usuário que gerou conseguia ler. Não é um backup completo do banco.',foraDaCopia:FORA_DA_COPIA,falhas,itens};
 entradas['manifesto.json']=[strToU8(JSON.stringify(manifesto,null,1)),{level:6}];
 return {zip:zipSync(entradas),manifesto};
}
/** Reabre o arquivo salvo e confere cada item contra o manifesto. */
export async function conferirCopia(zip){
 let dentro,manifesto;
 try{dentro=unzipSync(zip);manifesto=JSON.parse(strFromU8(dentro['manifesto.json']))}catch{throw Error('Este arquivo não é uma cópia do PCM ou está danificado.')}
 if(manifesto?.formato!=='move-pcm-copia')throw Error('Este arquivo não é uma cópia do PCM.');
 const problemas=[];
 for(const item of manifesto.itens){
  const bytes=dentro[item.nome];
  if(!bytes){problemas.push('Falta '+item.nome);continue}
  if(bytes.length!==item.bytes||await sha256(bytes)!==item.sha256){problemas.push('Alterado ou corrompido: '+item.nome);continue}
  if(item.linhas!==undefined&&JSON.parse(strFromU8(bytes)).length!==item.linhas)problemas.push('Contagem diferente em '+item.nome);
 }
 return {manifesto,problemas,...resumo(manifesto)};
}
export function resumo(manifesto){
 const tabelas=manifesto.itens.filter(i=>i.nome.startsWith('tabelas/'));
 return {tabelas:tabelas.length,linhas:tabelas.reduce((s,i)=>s+i.linhas,0),arquivos:manifesto.itens.length-tabelas.length};
}
