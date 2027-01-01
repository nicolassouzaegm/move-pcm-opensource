// Linhas fictícias, uma por tabela, para testar quem lê e grava o quê no banco isolado. Nada vem da produção.
export const u={gestor:'00000000-0000-4000-8000-000000000001',tecnico:'00000000-0000-4000-8000-000000000002',inativo:'00000000-0000-4000-8000-000000000003',outro:'00000000-0000-4000-8000-000000000004'};
const perfis=[['gestor','admin',true],['tecnico','technician',true],['inativo','admin',false],['outro','technician',true]];
/** Valores exigidos pelas validações de cada tabela. */
const PROPRIOS={
 epi_requests:{item:'Luva'},
 pcm_composition_items:{unit:'Unidade'},pcm_compositions:{service_ref:'plan:e-999'},
 pcm_epi_units:{code:'PER-001'},pcm_epi_balances:{state:'available'},pcm_epi_returns:{condition:'bom',reason:'motivo fictício'},
 attachments:{kind:'photo'},service_types:{kind:'preventive'},visit_item_results:{result:'done'},
 failure_classifications:{original_subsystem:'Outros',subsystem:'Outros'},maintenance_cases:{subsystem:'Outros'},
 maintenance_cycles:{trigger_kind:'new_contract',first_competence:'2026-12-01'},laudo_avisos:{stage:'7',result:'sent'},
 fin_boletos:{valor_centavos:1000,pagador:'{"nome":"Cliente fictício","documento":"11222333000181"}'},
 fin_auvo_titulos:{origem_chave:'pagar:1',titulo_id:1},
 fin_painel_nomes:{lado:'entrada',cliente:true},fin_regras:{modo:'exata',padrao:'exemplo'},fin_sincronizacoes:{fonte:'inter'},
 vendas_licitacoes:{link:'https://pncp.gov.br/x'},
 fin_titulos:{tipo:'pagar',cliente_id:'00000000-0000-4000-8000-000000000004'},fin_baixas:{valor_centavos:1},
 contract_adjustments:{index_name:'IPCA',pct:1,new_cents:1},contract_prices:{monthly_cents:1},
 document_sends:{kind:'os'},plan_day_items:{id:'e-999',note:'x'},tools:{code:'FER-000'},tool_movements:{kind:'entrega',condition:'boa'},tool_reports:{kind:'perda'},tool_teams:{name:'x'},safety_records:{kind:'epi'},billing_marks:{month:'2026-12-01',items:'{v-1}',reference:'x'},fin_a_pagar:{codigo:'',beneficiario:'x',valor_centavos:1},safety_files:{path:'x'},fin_anexos:{path:'x'},review_settings:{unico:true,link:'https://exemplo.invalid/a'},trip_files:{path:'x'},trip_records:{title:'x',content:'{}',total_cents:1},inspection_documents:{draft_id:'11111111-1111-4111-8111-999999999999',client:'x',equipment:'x',content:'{}'},safety_documents:{place:'x',activity:'x',content:'{}'},safety_incidents:{kind:'acidente',place:'x',description:'descrição fictícia'},
};
const valor=c=>c.enum??(/uuid/.test(c.tipo)?u.outro:/^(integer|bigint|smallint|numeric)/.test(c.tipo)?1:c.tipo==='boolean'?true:c.tipo==='date'?'2026-12-01':/timestamp/.test(c.tipo)?'2026-12-01T10:00:00Z':/json|\[\]/.test(c.tipo)?'{}':'x');

export async function colunas(db){
 return (await db.query(`select c.relname tabela,a.attname nome,format_type(a.atttypid,a.atttypmod) tipo,(a.attnotnull and not a.atthasdef and a.attidentity='' and a.attgenerated='') exigida,(a.attidentity='' and a.attgenerated='') alteravel,(select enumlabel from pg_enum where enumtypid=a.atttypid order by enumsortorder limit 1) enum
  from pg_class c join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped where c.relnamespace='public'::regnamespace and c.relkind='r' order by c.relname,a.attnum`)).rows;
}
/** O comando de inserção de uma linha fictícia da tabela. */
export function insercao(tabela,cols){
 const proprios=PROPRIOS[tabela]??{},usar=cols.filter(c=>c.tabela===tabela&&(c.exigida||c.nome in proprios));
 if(!usar.length)return [`insert into public."${tabela}" default values`,[]];
 return [`insert into public."${tabela}" (${usar.map(c=>'"'+c.nome+'"').join()}) values (${usar.map((_,i)=>'$'+(i+1))})`,usar.map(c=>proprios[c.nome]??valor(c))];
}
export async function semear(db,vazias=[]){
 await db.exec('set session_replication_role=replica');
 for(const [n,papel,ativo] of perfis){
  await db.query('insert into auth.users(id) values($1)',[u[n]]);
  await db.query('insert into public.profiles(id,name,role,active) values($1,$2,$3,$4)',[u[n],'Fictício '+n,papel,ativo]);
 }
 const cols=await colunas(db);
 for(const t of new Set(cols.map(c=>c.tabela)))if(t!=='profiles'&&!vazias.includes(t))await db.query(...insercao(t,cols));
 for(const b of ['pcm-attachments','move-proposal-files'])await db.query('insert into storage.objects(bucket_id,name,owner,owner_id) values($1,$2,$3::uuid,$3::text)',[b,u.outro+'/x/arquivo.pdf',u.outro]);
 await db.exec('set session_replication_role=origin');
 return cols;
}
