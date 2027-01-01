import React,{useState} from 'react'
import {civil,data,hora,momento,nome,type Acoes} from './comum'
import type {Pedido} from './modelo'
const teste=import.meta.env.VITE_PONTO_TESTE==='1'
const nomes={incluir:'Incluir horário esquecido',substituir:'Corrigir horário',desconsiderar:'Desconsiderar marcação',intervalo:'Informar intervalo efetivo',justificar:'Justificar ausência',atestado:'Enviar atestado'}
export function Pedidos({dados,salvar,anexar,baixar,gestao,perfil,inicio,fim}:Acoes&{gestao:boolean,perfil:string,inicio:string,fim:string}){
 const [pessoa,P]=useState(perfil||dados.eu),[dia,D]=useState(civil(dados.agora)),[acao,A]=useState<Pedido['acao']>('incluir')
 const alvo=gestao?pessoa:dados.eu,ref=acao==='substituir'||acao==='desconsiderar'
 const lista=dados.pedidos.filter(p=>(gestao?(!perfil||p.perfil===perfil):p.perfil===alvo)&&p.data>=inicio&&p.data<=fim)
 async function enviar(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  const form=e.currentTarget,f=new FormData(form),file=f.get('anexo') as File
  const arquivo=file?.size?await anexar(file):undefined
  await salvar('pedido',{perfil:alvo,data:dia,hora:f.get('hora')||'00:00',acao,nsr:ref?Number(f.get('nsr')):undefined,
    motivo:f.get('motivo'),justificativa:f.get('justificativa'),retorno:f.get('retorno')??undefined,arquivo})
  form.reset()
 }
 return <>
 <form className="pt-card" onSubmit={e=>void enviar(e).catch(()=>{})}>
 <h2>{gestao?'Iniciar tratamento':'Correção ou justificativa'}</h2>
 <div className="pt-grid">
 {gestao&&<label>Funcionário<select required value={alvo} onChange={e=>P(e.target.value)}><option value="">Selecione</option>{dados.pessoas.filter(p=>p.ativo).map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>}
 <label>Solicitação<select value={acao} onChange={e=>A(e.target.value as Pedido['acao'])}>{Object.entries(nomes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Dia<input type="date" required value={dia} onChange={e=>D(e.target.value)}/></label>
 {ref&&<label>Original<select name="nsr" required><option value="">Escolher marcação</option>{dados.marcas.filter(m=>m.perfil===alvo&&civil(m.instante)===dia).map(m=><option key={m.nsr} value={m.nsr}>NSR {m.nsr} · {hora(m.instante)}</option>)}</select></label>}
 {['incluir','substituir','intervalo'].includes(acao)&&<label>{acao==='intervalo'?'Saída para pausa':'Horário solicitado'}<input name="hora" type="time" required/></label>}
 {acao==='intervalo'&&<label>Retorno<input name="retorno" type="time" required/></label>}
 <React.Fragment key={alvo+acao}><label>Motivo<input name="motivo" required maxLength={150}/></label>
 <label>Justificativa<textarea name="justificativa" required maxLength={1000}/></label>
 <label>Anexo (até 5 MB)<input name="anexo" required={acao==='atestado'} type="file" accept="application/pdf,image/png,image/jpeg"/></label></React.Fragment>
 </div>
 <p className="pt-sub">{acao==='atestado'?'Acesso restrito à equipe de saúde autorizada.':teste?'Para dados de saúde, selecione Enviar atestado. Use somente dados fictícios.':'Não inclua dados de saúde. O envio de atestado é apenas para simulação.'}</p>
 <button>{gestao?'Enviar para conferência':'Solicitar'}</button>
 </form>
 <section className="pt-card"><h2>Solicitações do período</h2>
 {!lista.length&&<p className="pt-sub">Nenhuma solicitação no período selecionado.</p>}
 {lista.map(p=><article key={p.id} className="pt-row">
 <b>{nome(dados,p.perfil)} · {nomes[p.acao]}</b><p>{data(p.data)} · {p.hora}{p.retorno?' – '+p.retorno:''} {p.nsr?' · NSR '+p.nsr:''} · {p.status}</p>
 <p>{p.motivo} {p.justificativa}</p>
 {p.arquivo&&<button className="secondary-action" onClick={()=>void baixar(p.arquivo!)}>Baixar anexo</button>}
 {p.decidido&&<p className="pt-sub">{momento(p.decidido)} · {nome(dados,p.responsavel!)} · {p.parecer}</p>}
 {gestao&&p.status==='pendente'&&(p.acao==='atestado'&&!dados.medico?<p className="pt-warn">Requer permissão para dados médicos.</p>:<form className="pt-actions" onSubmit={e=>{
  e.preventDefault();const parecer=new FormData(e.currentTarget).get('parecer'),status=((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement).value
  void salvar('decisao',{referencia:p.id,parecer,status}).catch(()=>{})
 }}><label>Parecer obrigatório<input name="parecer" required maxLength={500}/></label><button value="aprovado">Aprovar</button><button value="rejeitado" className="secondary-action">Rejeitar</button></form>)}
 </article>)}</section></>
}
