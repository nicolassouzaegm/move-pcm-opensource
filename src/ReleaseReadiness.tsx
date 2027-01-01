import React,{useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
const checklist=[
 ['Acesso','Entrar com administrador e técnico; confirmar menus diferentes e bloqueio de OS e gestão no técnico.'],
 ['Cadastros','Conferir clientes, equipamentos, classificação móvel, vínculo e situação de instalação.'],
 ['QR Code','Imprimir etiqueta do equipamento fictício; ler com câmera, autenticar, conferir cliente e abrir atendimento.'],
 ['QR desatualizado','Após transferência de teste, ler etiqueta antiga; confirmar aviso, novo vínculo e reimpressão.'],
 ['Contratos e plano','Conferir o plano e os contratos fictícios; usar equipamento HOMOLOGAÇÃO PCM para testes de nova preventiva, montagem e desmontagem. A semana simulada já contém dados para conferência.'],
 ['Preventiva','Registrar itens realizados e não realizados, justificativas, assinatura, condição final e pendências; conferir competência seguinte.'],
 ['Corretiva','Executar em equipamento fictício, fotografar, assinar, registrar peças e horários; conferir pendência e histórico.'],
 ['Offline','Consultar equipamento online, desligar internet, preencher, fechar/reabrir, finalizar; reconectar e conferir sincronização única.'],
 ['Conflitos','Tentar horários sobrepostos, registro anterior e checklist desatualizado; corrigir rejeição sem perder anexos.'],
 ['Montagem e desmontagem','Testar encerramento e reinício de ciclo em equipamento móvel fictício.'],
 ['Outros serviços','Registrar visita técnica, execução e preventiva avulsa; conferir ausência de baixa no plano contratual.'],
 ['Gestão','Conferir os quatro cartões clicáveis do Dashboard, incluindo preventivas previstas/concluídas por equipamento e filtros realizadas/faltantes, indicadores e ranking.'],
 ['Avisos aos técnicos','Enviar aviso ao técnico de homologação com cliente e data; abrir na tela inicial, selecionar tipo/equipamento, conferir datas preenchidas e concluir. Confirmar que o aviso só baixa após sincronização e não aparece para outros técnicos.'],
 ['Datas','Abrir cada modalidade e conferir início e fim com data do dia e horas em branco; editar a data manualmente e recuperar rascunho.'],
 ['Equipe técnica','Filtrar técnico e período, conferir quantidade, horas, média por tipo e histórico.'],
 ['Relatório PDF','Em Indicadores, escolher cliente, equipamento e período; emitir relatório, conferir valores, explicações e paginação.'],
 ['Ascensão','Registrar em equipamento móvel instalado: sem reinício do ciclo; tempo programado; se permanecer parado, indisponibilidade não programada a partir do término.'],
 ['Livro físico','Testar Sim, Não e Voltar na confirmação final; Não deve criar pendência documental separada; regularizar com justificativa pela gestão.'],
 ['Semana simulada','Em Indicadores, selecionar Base de dados > Semana simulada 14–18/12/2026. Esperar 13 visitas, 17 horas, 5 preventivas e 8 corretivas. Conferir que Operação real exclui esses dados.'],
 ['Disponibilidade e manutenção','No período 14 a 18/12: disponibilidade observada 89,1%, MTBF estimado 114,3 h, MTTR 15,5 h, relação MTBF/(MTBF+MTTR) 88,1% e indisponibilidade 42 h.'],
 ['Chamados e SLA','Conferir 6 chamados, 5 resolvidos, FTFR 60%, reincidência 16,7%, resposta média 53,3 min, SLA de resposta 83,3% e solução 66,7%. Editar apenas um chamado fictício com justificativa.'],
 ['Pareto e evolução','Conferir Elétrico 3, Mecânico 2, Segurança 1; acumulado 100%; ranking por horas de parada, últimos seis meses e filtros por cliente.'],
 ['Isolamento','A conta de homologação deve finalizar somente nos equipamentos fictícios. Usar os cadastros [SIMULAÇÃO]; não utilizar equipamento real para testes.'],
 ['OS','Emitir OS no portal administrativo; conferir checklist, fotos, assinatura e paginação A4.'],
 ['Integração — adiado','Não habilitar nesta fase. Configurar emissor e vínculos apenas quando autorizado pela gestão.'],
 ['Implantação','Confirmar backup/restauração, política de senha e cadastro público desabilitado; registrar aceite e liberar equipe.']
] as const;
export function ReleaseReadiness({db}:{db:SupabaseClient}){
 const [s,S]=useState<any>(null),[error,E]=useState(''),[busy,B]=useState(false);
 async function refresh(){B(true);E('');try{const [snap,settings]=await Promise.all([db.rpc('pcm_management_snapshot'),db.from('auvo_delivery_settings').select('enabled,creator_auvo_id').eq('singleton',true).single()]);if(snap.error)throw snap.error;if(settings.error)throw settings.error;const d=snap.data;const users=await db.from('profiles').select('id,name,auvo_id,role,active').eq('active',true).eq('role','technician');if(users.error)throw users.error;const tech=(users.data??[]).filter(x=>!['0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002'].includes(x.id));const equipment=(d.equipment??[]).filter((e:any)=>e.active&&!String(e.auvo_id).startsWith('PCM-TEST-'));const ids=new Set(equipment.map((e:any)=>e.id));const today=new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});const contracts=(d.contracts??[]).filter((c:any)=>ids.has(c.equipment_id)&&c.active&&c.starts_on<=today&&(!c.ends_on||c.ends_on>=today));S({equipment:equipment.length,unknown:equipment.filter((e:any)=>e.installation_status==='unknown').length,contracts:contracts.length,tech:tech.length,mapped:tech.filter(t=>t.auvo_id).length,creator:!!settings.data?.creator_auvo_id,enabled:!!settings.data?.enabled})}catch(e){E(String((e as {message?:string}).message??e))}finally{B(false)}}
 useEffect(()=>{void refresh()},[db]);
 return <div className="pcm-management"><section className="panel"><h3>Preparação para implantação</h3><p>Indicadores de prontidão, não autorização de produção. A homologação física, os cadastros reais, a configuração externa e o aceite da gestão continuam necessários.</p><button disabled={busy} onClick={()=>void refresh()}>Atualizar diagnóstico</button>{error&&<p role="alert">{error}</p>}{s&&<div className="cards">{[['Equipamentos reais',s.equipment],['Instalação não confirmada',s.unknown],['Contratos vigentes',s.contracts],['Técnicos reais ativos',s.tech],['Técnicos vinculados ao sistema integrado',s.mapped],['Emissor integrado',s.creator?'Configurado':'Pendente'],['Envio integrado',s.enabled?'Habilitado':'Desabilitado']].map(([label,value])=><section key={label} className="panel pcm-kpi"><small>{label}</small><strong>{value}</strong></section>)}</div>}</section><section className="panel"><h3>Roteiro consolidado de homologação</h3><p>Use equipamento fictício nos testes técnicos. O teste de integração real exige atendimento verdadeiro autorizado. Não apague dados reais para testar.</p>{checklist.map(([name,description],i)=><div key={name} className="panel"><strong>{i+1}. {name}</strong><p>{description}</p></div>)}</section></div>
}
