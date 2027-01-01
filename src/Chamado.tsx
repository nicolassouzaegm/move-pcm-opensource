import {useState} from 'react';
import {NIVEIS,cadastroReal,sugerirCliente,sugerirEquipamento,textoDoChamado,urgencia,type Cadastro,type Nivel} from './domain/chamado.mjs';

type Escolha={cliente?:string;equipamento?:string;nivel?:Nivel;texto?:string};
const rotulo=(e:any)=>[e.name,e.asset_code].filter(Boolean).join(' · ');

/** Lê uma mensagem colada e sugere o encaixe. Só o que o gestor confirmar entra no plano. */
export function Chamado({cadastro,dia,encaixar}:{cadastro:Cadastro;dia:string;encaixar:(texto:string)=>Promise<boolean>}){
 const [mensagem,setMensagem]=useState(''),[escolha,setEscolha]=useState<Escolha>({});
 const real=cadastroReal(cadastro),lida=mensagem.trim()!=='';
 const sugerido=sugerirCliente(mensagem,real),clienteId=escolha.cliente??sugerido.clienteId??'';
 const equipamentoId=escolha.equipamento??(clienteId?sugerirEquipamento(mensagem,real.equipamentos,clienteId):null)??'';
 const u=urgencia(mensagem),nivel=escolha.nivel??u.nivel;
 const cliente=real.clientes.find(c=>c.id===clienteId),equipamento=real.equipamentos.find(e=>e.id===equipamentoId);
 const texto=escolha.texto??textoDoChamado({nivel,cliente:cliente?.name??'',equipamento:equipamento?rotulo(equipamento):'',mensagem});
 const mudar=(e:Escolha)=>setEscolha({...escolha,texto:undefined,...e});
 const ordem=[...real.clientes].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 return <details className="cal-dia chamado">
  <summary>Chamado recebido: ler uma mensagem</summary>
  <textarea aria-label="Mensagem recebida" placeholder="Cole aqui a mensagem do cliente" rows={3} maxLength={2000} value={mensagem} onChange={e=>{setMensagem(e.target.value);setEscolha({})}}/>
  {lida&&<>
   {nivel==='emergencia'&&<p role="alert"><strong>Possível risco a pessoas: ligue para o cliente agora.</strong> O PCM não avisa ninguém sozinho.</p>}
   <div className="chamado-campos">
    <label>Cliente<select aria-label="Cliente do chamado" value={clienteId} onChange={e=>mudar({cliente:e.target.value,equipamento:undefined})}><option value="">Não identificado</option>{ordem.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Equipamento<select aria-label="Equipamento do chamado" value={equipamentoId} disabled={!clienteId} onChange={e=>mudar({equipamento:e.target.value})}><option value="">Não identificado</option>{real.equipamentos.filter(e=>e.client_id===clienteId).map(e=><option key={e.id} value={e.id}>{rotulo(e)}</option>)}</select></label>
    <label>Urgência<select aria-label="Urgência do chamado" value={nivel} onChange={e=>mudar({nivel:e.target.value as Nivel})}>{Object.entries(NIVEIS).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
   </div>
   <p className="muted">{u.termo?'Urgência sugerida pela expressão “'+u.termo+'”.':'Nenhuma palavra de risco ou de parada foi reconhecida; confira a mensagem.'}{!clienteId&&sugerido.candidatos.length>1&&' Há '+sugerido.candidatos.length+' clientes possíveis: escolha.'}{!clienteId&&!sugerido.candidatos.length&&' O cliente não foi reconhecido: escolha.'}</p>
   <label>Texto do encaixe<input maxLength={200} value={texto} onChange={e=>setEscolha({...escolha,texto:e.target.value})}/></label>
   <button type="button" disabled={!texto.trim()} onClick={async()=>{if(await encaixar(texto.trim())){setMensagem('');setEscolha({})}}}>Encaixar no plano de {dia.split('-').reverse().join('/')}</button>
  </>}
 </details>;
}
