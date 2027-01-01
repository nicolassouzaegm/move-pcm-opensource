import React,{useState} from 'react'
import {momento,nome,type Acoes} from './comum'
import type {Dados} from './modelo'
import {instanteLocal} from './motor'
import {documento} from './documentos'
const teste=import.meta.env.VITE_PONTO_TESTE==='1'
const camposFicha={nome:'Nome completo',nascimento:'Nascimento',rg:'RG',pis:'PIS',telefone:'Telefone',email:'E-mail',endereco:'Endereço completo',cargo:'Cargo',setor:'Departamento',emergencia:'Contato de emergência'}
export function Configuracoes({dados,db,salvar,anexar,executar,baixar,ficha=false}:Acoes&{ficha?:boolean}){
 const [id,escolher]=useState(dados.eu),p=dados.pessoas.find(x=>x.id===id)!,c=dados.config
 const [evento,selecionar]=useState('08')
 const certificado=(dados as Dados&{certificado?:string}).certificado
 async function vincular(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  const f=new FormData(e.currentTarget)
  await salvar(teste?'perfil':'ficha',{...(!teste&&{ficha:Object.fromEntries(Object.keys(camposFicha).map(k=>[k,String(f.get(k)??'').trim()]))}),perfil:id,cpf:f.get('cpf'),matricula:f.get('matricula'),admissao:f.get('admissao'),pre:null,
    ativo:f.has('ativo'),custo:f.get('custo')?Math.round(Number(f.get('custo'))*100):null})
 }
 async function empresa(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  const f=new FormData(e.currentTarget),arq=f.get('arquivo') as File
  f.delete('arquivo')
  await salvar('config',{...Object.fromEntries(f),certificado:arq.size?await anexar(arq):certificado})
 }
 async function incidente(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  const el=e.currentTarget,f=new FormData(el),motivo=String(f.get('motivo')).trim()
  const quando=(k:string)=>{const [dia,h]=String(f.get(k)).split('T');return instanteLocal(dia,h)}
  if(evento==='relogio')await salvar('relogio',{antes:quando('antes'),depois:quando('depois'),motivo})
  else await salvar('evento',{codigo:evento,motivo})
  const campo=el.elements.namedItem('motivo') as HTMLInputElement
  campo.value=''
 }
 return <>
 <form className="pt-card" onSubmit={e=>void vincular(e).catch(()=>{})}>
 <h2>{teste?'Participantes do piloto':'Vínculos do Meu Ponto'}</h2>
 <p className="pt-sub">{teste?'Utilize dados fictícios no vínculo.':'Técnicos recebem acesso inicial. Para registrar seu próprio ponto como gestor, selecione seu nome, confira a admissão e marque Habilitar Meu Ponto.'} O cadastro e a senha do Move Gestão permanecem iguais.</p>
 {!teste&&<p className="pt-sub">Para assinar o espelho, informe nome completo e CPF. O CPF é opcional para registrar ponto. AFD e AEJ exigem o CPF do funcionário no momento da marcação. Informá-lo depois preserva os registros anteriores sem CPF.</p>}
 <div className="pt-grid">
 <label>Funcionário<select value={id} onChange={e=>escolher(e.target.value)}>{dados.pessoas.map(x=><option key={x.id} value={x.id}>{x.nome} · {x.ativo?'Habilitado':teste?'Fora do piloto':'Desabilitado'}</option>)}</select></label>
 <React.Fragment key={id}>
 {!teste&&Object.entries(camposFicha).map(([k,label])=><label key={k}>{label}<input name={k} required={k==='nome'} type={k==='nascimento'?'date':k==='email'?'email':'text'} maxLength={180} defaultValue={dados.fichas?.[id]?.[k]??(k==='nome'?p.nome:k==='cargo'?p.cargo:'')}/></label>)}
 <label>{teste?'CPF':'CPF (opcional)'}<input required={teste} inputMode="numeric" name="cpf" pattern="[0-9]{11}" maxLength={11} defaultValue={p.cpf??''} placeholder="11 dígitos"/></label>
 <label>Admissão<input type="date" required name="admissao" defaultValue={p.admissao}/></label>
 <label>Matrícula<input name="matricula" maxLength={30} defaultValue={p.matricula}/></label>
 <label>Custo por hora (R$)<input type="number" min="0" max="100000" step=".01" name="custo" defaultValue={p.custo!=null?p.custo/100:''}/></label>
 <label className="pt-check"><input name="ativo" type="checkbox" defaultChecked={p.ativo}/> Habilitar Meu Ponto</label>
 </React.Fragment></div>
 <div className="pt-actions"><button>Salvar vínculo</button></div></form>
 {!ficha&&<>
 <form className="pt-card" onSubmit={e=>void empresa(e).catch(()=>{})}>
 <h2>Move Ponto</h2>
 <div className="pt-grid">
 {([['empresa','Razão social'],['cnpj','CNPJ do estabelecimento'],['endereco','Endereço do estabelecimento'],['caepf','CAEPF'],['cno','CNO'],['desenvolvedor','Desenvolvedor'],['documento','CPF ou CNPJ do desenvolvedor'],['email','E-mail do desenvolvedor'],['inpi','Registro INPI'],['registro','Data do registro']] as const).map(([k,l])=><label key={k}>{l}<input name={k} maxLength={180} type={k==='registro'?'date':k==='email'?'email':'text'} required={k==='empresa'} defaultValue={c[k]??''} placeholder={k==='inpi'?'Pendente':undefined}/></label>)}
 <label>Certificado de registro INPI (PDF)<input type="file" name="arquivo" accept="application/pdf"/></label>
 </div><p className="pt-sub">Nunca envie chave privada, PFX ou senha. {teste?'O preenchimento não libera o modo oficial.':'Mantenha o controle obrigatório de jornada.'}</p>
 <div className="pt-actions"><button>Salvar configuração</button>{certificado&&<button type="button" className="secondary-action" onClick={()=>void baixar(certificado)}>Certificado de registro</button>}
 <button type="button" className="secondary-action" onClick={()=>void executar(()=>documento(db,'atestado',dados,'','',''))}>Minuta de atestado</button></div></form>
 <section className="pt-card">
 <h2>Eventos do registrador</h2>
 <p className="pt-sub">Registre ocorrências verificadas no sistema. O lançamento entra na sequência da ARP e não altera o relógio do servidor.</p>
 <form onSubmit={e=>void incidente(e).catch(()=>{})}>
 <div className="pt-grid">
 <label>Ocorrência<select value={evento} onChange={e=>selecionar(e.target.value)}>
 <option value="08">08 · Indisponibilidade do serviço</option>
 <option value="07">07 · Disponibilidade do serviço</option>
 <option value="02">02 · Retorno de energia</option>
 <option value="relogio">Ajuste do relógio</option>
 </select></label>
 {evento==='relogio'&&<><label>Antes (Brasília)<input type="datetime-local" name="antes" required/></label><label>Depois (Brasília)<input type="datetime-local" name="depois" required/></label></>}
 <label>Motivo da ocorrência<input name="motivo" maxLength={500} required/></label>
 </div><button>{teste?'Registrar ocorrência':'Registrar ocorrência interna'}</button></form>
 <ul className="pt-list">{dados.eventos.slice(-10).reverse().map(a=><li key={a.nsr}><b>NSR {a.nsr} · Tipo {a.tipo}</b><span>{momento(a.instante)} · {nome(dados,a.autor)} {a.dados.motivo}</span></li>)}</ul>
 </section>
 <section className="pt-card"><h2>Auditoria de tratamento</h2>
 <ul className="pt-list">{dados.historico.map((a,i)=><li key={i}><b>{a.tipo} · {nome(dados,a.autor)}</b><span>{momento(a.criado)} {a.perfil?' · '+nome(dados,a.perfil):''} {a.motivo}</span></li>)}</ul></section>
 </>}
 </>
}
