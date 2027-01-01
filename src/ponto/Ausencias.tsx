import {Fragment,useState,type FormEvent} from 'react';
import {diaCivil} from '../domain/calendario.mjs';
import type {Dados} from './modelo.ts';
import {avisosFerias,ciclosFerias,deFerias,deSaude,tiposDeAusencia} from './periodosFerias.ts';

type Props={dados:Dados,salvar:(tipo:string,payload:object)=>Promise<void>,ferias:boolean,
  anexar:(f:File)=>Promise<string>,baixar:(arquivo:string)=>Promise<void>};
const br=(data:string)=>data.split('-').reverse().join('/');
const personalizado='Outro afastamento';
const teste=import.meta.env.VITE_PONTO_TESTE==='1';

export function Ausencias(props:Props){
  if(!props.dados.gestor)return null;
  return <Cadastro key={String(props.ferias)} {...props}/>;
}

function Cadastro({dados,salvar,ferias,anexar,baixar}:Props){
  const [perfil,selecionar]=useState(''),[inicio,de]=useState(''),[fim,ate]=useState('');
  const [categoria,trocar]=useState(ferias?'Férias':'Licença'),[outra,definir]=useState('');
  const [abonar,ajustar]=useState(true),[restrito,restringir]=useState(false),[ocupado,aguardar]=useState(false);
  const [cancelando,cancelar]=useState(''),[erro,falha]=useState('');
  const pessoa=dados.pessoas.find(p=>p.id===perfil);
  const hoje=diaCivil(dados.agora);
  const ciclos=pessoa&&ferias?ciclosFerias(pessoa.admissao,hoje):[];
  const periodos=dados.ausencias.filter(a=>deFerias(a.tipo)===ferias);
  const ativos=periodos.filter(a=>!perfil||a.perfil===perfil)
    .sort((a,b)=>b.inicio.localeCompare(a.inicio));
  const tipos=[...new Set([...tiposDeAusencia,...dados.ausencias.filter(a=>!('medico' in a&&a.medico)).map(a=>a.tipo)
    .filter(t=>!deFerias(t)&&t!=='Afastamento'&&t!==personalizado)])];
  const tipo=categoria===personalizado?outra.trim():categoria;
  const medico=restrito||deSaude(tipo);
  const sobreposta=dados.ausencias.some(a=>a.perfil===perfil&&inicio&&fim&&a.inicio<=fim&&a.fim>=inicio);
  const avisos=ferias&&perfil?avisosFerias(dados,perfil,inicio,fim):[];
  async function cadastrar(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(ocupado||!pessoa?.ativo||sobreposta)return;
    const form=e.currentTarget,f=new FormData(form),arquivo=f.get('arquivo');
    const motivo=String(f.get('motivo')??'').trim(),obs=String(f.get('obs')??'').trim();
    if(!tipo||!motivo||(!ferias&&deFerias(tipo)))return falha('Confira o tipo e informe o motivo. Use a tela de férias para o descanso anual.');
    if(medico&&!dados.medico)return falha('Somente pessoas autorizadas podem cadastrar informações médicas.');
    if(arquivo instanceof File&&arquivo.name&&(!arquivo.size||arquivo.size>5242880||!['image/jpeg','image/png','application/pdf'].includes(arquivo.type)))
      return falha('Use um arquivo não vazio em PDF, JPG ou PNG de até 5 MB.');
    aguardar(true);falha('');
    try{
      const caminho=arquivo instanceof File&&arquivo.size?await anexar(arquivo):undefined;
      await salvar('ausencia',{perfil,inicio,fim,motivo,obs,tipo,abonar,arquivo:caminho,medico});
      form.reset();de('');ate('');definir('');restringir(false);ajustar(true);trocar(ferias?'Férias':'Licença');
    }catch{falha('Não foi possível salvar o período. Confira os dados antes de tentar novamente.')}
    finally{aguardar(false)}
  }
  async function desativar(e:FormEvent<HTMLFormElement>,referencia:string){
    e.preventDefault();
    if(ocupado)return;
    const motivo=String(new FormData(e.currentTarget).get('motivo')??'').trim();
    if(!motivo)return falha('Informe o motivo do cancelamento.');
    aguardar(true);falha('');
    try{await salvar('cancelar',{referencia,motivo});cancelar('')}
    catch{falha('Não foi possível confirmar o cancelamento.')}
    finally{aguardar(false)}
  }
  return <>
    <section className="pt-card">
      <h3>{ferias?'Programar férias':'Cadastrar afastamento'}</h3>
      <form onSubmit={cadastrar}>
        <div className="pt-grid">
          <label>Funcionário<select required value={perfil} onChange={e=>{selecionar(e.target.value);cancelar('');falha('');de('');ate('')}}>
            <option value="">Selecione para cadastrar</option>
            {dados.pessoas.filter(p=>p.ativo||periodos.some(a=>a.perfil===p.id)).map(p=>
              <option key={p.id} value={p.id}>{p.nome}{p.ativo?'':' · inativo'}</option>)}
          </select></label>
          {!ferias&&<label>Tipo de afastamento<select value={categoria} onChange={e=>{
            trocar(e.target.value);restringir(false);ajustar(e.target.value!=='Falta injustificada');
          }}>
            {tipos.map(t=><option disabled={!dados.medico&&deSaude(t)} key={t}>{t}</option>)}
            <option>{personalizado}</option>
          </select></label>}
          {categoria===personalizado&&<label>Nome do afastamento<input required maxLength={80} value={outra} onChange={e=>definir(e.target.value)}/></label>}
          <label>Data inicial<input required type="date" value={inicio} min={pessoa?.admissao||undefined} onChange={e=>de(e.target.value)}/></label>
          <label>Data final<input required type="date" value={fim} min={inicio||undefined} onChange={e=>ate(e.target.value)}/></label>
          {!ferias&&<label>Efeito na jornada<select value={abonar?'abonar':'manter'} onChange={e=>ajustar(e.target.value==='abonar')}>
            <option value="abonar">Dispensar jornada</option><option value="manter">Manter jornada para apurar faltas</option>
          </select></label>}
          <Fragment key={perfil+':'+categoria+':'+medico}>
          <label>Motivo<input required name="motivo" maxLength={240}/></label>
          <label>Observações<textarea name="obs" maxLength={1500}/></label>
          <label>Documento opcional<input type="file" accept="application/pdf,image/jpeg,image/png" name="arquivo"/></label>
          </Fragment>
          {!ferias&&dados.medico&&<label>Sigilo<select value={medico?'medico':'dp'} disabled={deSaude(tipo)} onChange={e=>restringir(e.target.value==='medico')}>
            <option value="dp">Departamento Pessoal</option><option value="medico">Restrito por saúde</option>
          </select></label>}
        </div>
        <p className="pt-sub">{teste?'Use dados e arquivos fictícios de até 5 MB em PDF, JPG ou PNG.':medico?'Anexos médicos apenas para simulação. Envie somente arquivos fictícios em PDF, JPG ou PNG de até 5 MB.':'Use arquivos de até 5 MB em PDF, JPG ou PNG.'} {medico?'Acesso restrito à saúde.':'Não inclua dados médicos neste registro.'}</p>
        {sobreposta&&<p className="pt-warn" role="alert">O funcionário já tem uma ausência neste período. Confira o histórico antes de alterar.</p>}
        {avisos.map(texto=><p key={texto} className="pt-warn">{texto}</p>)}
        <div className="pt-actions"><button disabled={ocupado||!pessoa?.ativo||sobreposta||medico&&!dados.medico}>{ferias?'Salvar férias':'Salvar afastamento'}</button></div>
      </form>
      {erro&&<p className="pt-warn" role="alert">{erro}</p>}
    </section>
    {ferias&&<section className="pt-card">
      <h3>Períodos aquisitivos e concessivos</h3>
      {!pessoa?<p>Selecione o funcionário para conferir os prazos.</p>:!ciclos.length?<p>Confira se a data de admissão está cadastrada e já ocorreu.</p>:<>
        <p className="pt-sub">Projeção a partir de {br(pessoa.admissao)}. Confirme o histórico de concessões, as faltas e as interrupções antes de definir o saldo.</p>
        <div className="pt-table"><table><thead><tr><th>Aquisição</th><th>Concessão</th><th>Conferência</th></tr></thead>
          <tbody>{ciclos.map(c=><tr key={c.inicio}><td>{br(c.inicio)} a {br(c.fim)}</td><td>{br(c.conceder)} a {br(c.limite)}</td>
            <td className={c.estado.includes('60 dias')?'pt-warn':''}>{c.estado}</td></tr>)}</tbody>
        </table></div>
      </>}
    </section>}
    <section className="pt-card">
      <h3>{ferias?'Férias cadastradas':'Afastamentos cadastrados'}</h3>
      {!ativos.length&&<p role="status">Nenhum período cadastrado para esta seleção.</p>}
      <ul className="pt-list">{ativos.map(a=><li key={a.id}>
        <strong>{dados.pessoas.find(p=>p.id===a.perfil)?.nome??'Funcionário'} · {a.tipo}</strong>
        <p>{br(a.inicio)} a {br(a.fim)} · {a.abonar?'Jornada dispensada':'Jornada mantida'}</p>
        <p>{a.motivo}{a.obs&&' · '+a.obs}</p>
        <p className="pt-sub">Registrado em {br(diaCivil(a.criado))}</p>
        <div className="pt-actions">
          {a.arquivo&&<button className="secondary-action" type="button" onClick={()=>void baixar(a.arquivo!).catch(()=>falha('Não foi possível abrir o documento.'))}>Ver documento</button>}
          {(a.motivo!=='Restrito'||dados.medico)&&<button type="button" className="secondary-action" onClick={()=>cancelar(cancelando===a.id?'':a.id)}>Cancelar período</button>}
        </div>
        {cancelando===a.id&&<form onSubmit={e=>void desativar(e,a.id)}><label>Motivo do cancelamento<input name="motivo" maxLength={240} required/></label>
          <div className="pt-actions"><button disabled={ocupado}>Confirmar cancelamento</button><button type="button" className="secondary-action" onClick={()=>cancelar('')}>Voltar</button></div></form>}
      </li>)}</ul>
      <p className="pt-sub">Cancelamentos permanecem no histórico de auditoria.</p>
    </section>
  </>;
}
