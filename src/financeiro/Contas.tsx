import {useNoHistorico} from '../voltar';
import {Filtros,filtrosAtivos} from '../ui/Filtros';
import {ArquivosNF,type Documentos} from './NotaMedicao';
import {conferirCodigo} from './linha';
import { Fragment, useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatarData, hojeEmBrasilia } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { formatarReais, lerDinheiro } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { baixavel, colunasDoCusto, conferirBaixa, csv, CUSTOS, custoDoTitulo, filtrar, FORMAS, nomeDoCusto, posicaoPorPessoa, quitar, SITUACOES, totais, type Filtro, type Tipo, type TipoCusto, type Titulo } from './contas.ts';
import type { Anexo, ApiContas, BaixaTitulo, BaseContas } from './api.ts';
import { Aviso } from '../Aviso.tsx';

type Gravar = (acao: () => Promise<unknown>, feito: string) => Promise<boolean>;
const mensagem = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir.');
/** O banco pede confirmação para o que parece repetido; a pessoa decide. */
async function confirmandoRepetido<T>(enviar: (confirmar: boolean) => Promise<T>): Promise<T> {
  try { return await enviar(false); } catch (e) {
    if (!/Confirme se é outro/.test(mensagem(e)) || !window.confirm(`${mensagem(e)}.\n\nGravar mesmo assim?`)) throw e;
    return enviar(true);
  }
}

/** Livro de contas. A tela só lê; toda gravação passa pelas funções do banco. Nada é pago, emitido nem enviado. */
export function Contas({ api, tipo, notas = false }: { notas?: boolean; api: ApiContas; tipo: Tipo }) {
  const [base, setBase] = useState<BaseContas | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState<{ texto: string; erro: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [filtro, setFiltro] = useNoHistorico<Filtro>('contas-' + tipo + (notas ? '-notas' : ''), { busca: '', situacao: notas ? 'todos' : 'abertos', de: '', ate: '' });
  const [aberto, setAberto] = useState<number | null>(null);
  const [novo, setNovo] = useState(false);
  const [marcados, setMarcados] = useState<number[]>([]);
  const carregar = useCallback(() => api.carregar().then((b) => { setBase(b); setErro(''); return true; }, (e) => { setErro(mensagem(e)); return false; }), [api]);
  useEffect(() => { void carregar(); }, [carregar]);
  const gravar: Gravar = async (acao, feito) => {
    setOcupado(true); setAviso(null);
    let falha = '';
    try { await acao(); } catch (e) { falha = mensagem(e); }
    const leu = await carregar();
    setOcupado(false);
    setAviso(falha ? { texto: falha, erro: true } : { texto: leu ? feito : `${feito} A tela não foi atualizada; não repita a operação.`, erro: false });
    return !falha;
  };

  if (!base) return erro ? <Aviso erro texto={`Não foi possível carregar as contas. ${erro}`}><button type="button" className="leve" onClick={() => void carregar()}>Tentar de novo</button></Aviso> : <p role="status">Carregando…</p>;
  const situacoes = tipo === 'receber'
    ? { ...SITUACOES, pago: 'Recebido', pago_em_parte: 'Recebido em parte' }
    : SITUACOES;
  const lista = filtrar(base.titulos, tipo, filtro);
  const t = totais(lista);
  const posicao = posicaoPorPessoa(lista);
  // Só vale o que está na tela: mudar o filtro nunca baixa um título escondido.
  const marcaveis = notas ? [] : lista.filter(baixavel);
  const juntos = marcaveis.filter((x) => marcados.includes(x.id));
  const mudar = (x: Partial<Filtro>) => { setFiltro({ ...filtro, ...x }); setMarcados([]); };
  const exportar = () => {
    const url = URL.createObjectURL(new Blob([csv(lista, new Map(base.categorias.map((c) => [c.id, c.nome])), base.centros)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `contas-a-${tipo}-${hojeEmBrasilia()}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <>
      {aviso && <Aviso texto={aviso.texto} erro={aviso.erro} />}
      {erro && <Aviso erro texto={`Os dados podem estar desatualizados. ${erro}`} />}
      <h3>{notas ? 'Notas fiscais de títulos a receber' : tipo === 'receber' ? 'Contas a receber' : 'Títulos a pagar'}</h3>
      {notas && <p>Abra o título para anexar ou consultar documentos da cobrança. Use o PDF ou foto da nota já emitida. Os anexos incluem também outros comprovantes do título.</p>}
      <div className="barra">
        <Filtros ativos={filtrosAtivos(filtro.busca,filtro.situacao!==(notas?'todos':'abertos'),filtro.de,filtro.ate)} limpar={()=>mudar({busca:'',situacao:notas?'todos':'abertos',de:'',ate:''})}>
        <label>Buscar<input type="search" value={filtro.busca} onChange={(e) => mudar({ busca: e.target.value })} /></label>
        <label>Situação<select value={filtro.situacao} onChange={(e) => mudar({ situacao: e.target.value as Filtro['situacao'] })}>
          <option value="abertos">{tipo === 'receber' ? 'A receber' : 'Não pagas'}</option><option value="atrasados">Atrasadas</option><option value="todos">Todas</option>
          {Object.entries(situacoes).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
        </select></label>
        <label>Vence de<input type="date" value={filtro.de} onChange={(e) => mudar({ de: e.target.value })} /></label>
        <label>Até<input type="date" value={filtro.ate} onChange={(e) => mudar({ ate: e.target.value })} /></label>
        </Filtros>
        <button type="button" className="leve" disabled={!lista.length} onClick={exportar}>Baixar CSV</button>
        {!notas && !novo && <button type="button" onClick={() => setNovo(true)}>Novo título</button>}
      </div>
      {novo && <Formulario api={api} tipo={tipo} base={base} ocupado={ocupado} gravar={gravar} fechar={() => setNovo(false)} />}
      <p role="status" className="totais">
        {t.quantidade === 1 ? '1 título' : `${t.quantidade} títulos`} · Valor {formatarReais(t.valor)} · {tipo === 'pagar' ? 'Pago' : 'Recebido'} {formatarReais(t.baixado)} · Saldo <strong>{formatarReais(t.saldo)}</strong>
        {t.atrasado > 0 && <> · <span className="erro">Atrasado {formatarReais(t.atrasado)}</span></>}
      </p>
      {posicao.length > 0 && (
        <details className="posicao">
          <summary>Posição por {tipo === 'pagar' ? 'fornecedor' : 'cliente'} ({posicao.length})</summary>
          <ul>
            {posicao.map((p) => (
              <li key={p.id}>
                <strong>{p.pessoa}</strong><span>Saldo {formatarReais(p.saldo)}</span>
                {([['até 7 dias', p.ate7], ['de 8 a 30 dias', p.ate30], ['há mais de 30 dias', p.mais30]] as const).map(([n, v]) => v > 0 && <span key={n} className="erro">Atrasado {n}: {formatarReais(v)}</span>)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {marcaveis.length > 1 && (
        <p className="marcar"><label className="linha"><input type="checkbox" checked={juntos.length === marcaveis.length} onChange={(e) => setMarcados(e.target.checked ? marcaveis.map((x) => x.id) : [])} /> Marcar todos com saldo</label></p>
      )}
      {juntos.length > 0 && <BaixaJunta key={juntos.map((x) => `${x.id}.${x.versao}`).join()} titulos={juntos} tipo={tipo} ocupado={ocupado} limpar={() => setMarcados([])}
        baixar={async (data, obs) => { if (await gravar(() => api.baixar(quitar(juntos), data, obs), 'Baixas registradas.')) setMarcados([]); }} />}
      {lista.length === 0 ? <p className="vazio">{base.titulos.some((x) => x.tipo === tipo) ? 'Nada neste filtro.' : `Nenhuma conta a ${tipo} lançada ainda.`}</p> : (
        <table className="titulos">
          <thead><tr><th>Vencimento</th><th>{tipo === 'pagar' ? 'Fornecedor' : 'Cliente'} e descrição</th><th>Situação</th><th className="numero">Valor</th><th className="numero">Saldo</th><th /></tr></thead>
          <tbody>
            {lista.map((x) => (
              <Fragment key={x.id}>
                <tr>
                  <td>{baixavel(x) && <input type="checkbox" className="marca" aria-label={`Marcar ${x.pessoa}, ${x.descricao}`} checked={marcados.includes(x.id)}
                    onChange={(e) => setMarcados(e.target.checked ? [...marcados, x.id] : marcados.filter((i) => i !== x.id))} />}{formatarData(x.vencimento)}</td>
                  <td><strong>{x.pessoa}</strong><span className="fraco bloco">{x.descricao}</span></td>
                  <td><span className={`selo s-${x.situacao}`}>{situacoes[x.situacao]}</span>{x.dias_atraso > 0 && <span className="erro atraso">{x.dias_atraso === 1 ? '1 dia' : `${x.dias_atraso} dias`} de atraso</span>}</td>
                  <td className="numero">{formatarReais(x.valor_centavos)}</td>
                  <td className="numero"><span className="so-celular">Saldo </span>{formatarReais(x.saldo_centavos)}</td>
                  <td><button type="button" className="leve pequeno" aria-expanded={aberto === x.id} aria-label={`${aberto === x.id ? 'Fechar' : 'Abrir'} ${x.pessoa}, ${x.descricao}`} onClick={() => setAberto(aberto === x.id ? null : x.id)}>{aberto === x.id ? 'Fechar' : 'Abrir'}</button></td>
                </tr>
                {aberto === x.id && <tr className="detalhe"><td colSpan={6}> {notas ? (base.anexos ? <Anexos api={api} titulo={x} anexos={base.anexos.filter(a => a.titulo_id === x.id)} ocupado={ocupado} gravar={gravar} /> : <p role="alert">Anexos indisponíveis.</p>) : <Detalhe key={x.versao} api={api} titulo={x} base={base} ocupado={ocupado} gravar={gravar} />}</td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function Detalhe({ api, titulo: t, base, ocupado, gravar }: { api: ApiContas; titulo: Titulo; base: BaseContas; ocupado: boolean; gravar: Gravar }) {
  const hoje = hojeEmBrasilia();
  const [editando, setEditando] = useState(false);
  const baixas = base.baixas.filter((b) => b.titulo_id === t.id);
  const categoria = base.categorias.find((c) => c.id === t.categoria_id)?.nome;
  const motivo = (pergunta: string) => window.prompt(pergunta)?.trim();
  if (editando) return <Formulario api={api} tipo={t.tipo} base={base} titulo={t} ocupado={ocupado} gravar={gravar} fechar={() => setEditando(false)} />;
  return (
    <div className="resolver">
      <p className="fraco">
        Competência {t.competencia.slice(0, 7).split('-').reverse().join('/')} · {categoria ?? 'Sem categoria'} · Forma: {FORMAS[t.forma] ?? t.forma}
        {nomeDoCusto(t, base.centros) && ` · ${nomeDoCusto(t, base.centros)}`}{t.observacao && ` · ${t.observacao}`}{t.cancelado_motivo && ` · Cancelado: ${t.cancelado_motivo}`}
      </p>
      {baixas.length > 0 && (
        <ul className="lista">
          {baixas.map((b) => (
            <li key={b.id}>
              <span>{formatarData(b.data)}: {formatarReais(b.valor_centavos)}
                {([['juros', b.juros_centavos], ['multa', b.multa_centavos], ['desconto', b.desconto_centavos], ['retenção', b.retencao_centavos]] as const).map(([n, v]) => v > 0 && `, ${n} ${formatarReais(v)}`)}
                {b.estornado_motivo && <em className="fraco"> (estornada: {b.estornado_motivo})</em>}
              </span>
              {!b.estornado_motivo && <button type="button" className="leve pequeno" disabled={ocupado} onClick={() => { const m = motivo('Motivo do estorno:'); if (m) void gravar(() => api.estornar(b.id, m), 'Baixa estornada.'); }}>Estornar</button>}
            </li>
          ))}
        </ul>
      )}
      {t.situacao !== 'cancelado' && t.saldo_centavos > 0 && <Baixa titulo={t} hoje={hoje} ocupado={ocupado} baixar={(i, data, obs) => gravar(() => api.baixar([i], data, obs), 'Baixa registrada.')} />}
      {base.anexos && <Anexos api={api} titulo={t} anexos={base.anexos.filter((a) => a.titulo_id === t.id)} ocupado={ocupado} gravar={gravar} />}
      {t.situacao !== 'cancelado' && <p><button type="button" className="leve" disabled={ocupado} onClick={() => setEditando(true)}>Editar título</button></p>}
      {t.situacao !== 'cancelado' && !baixas.some((b) => !b.estornado_motivo) && (
        <p><button type="button" className="leve" disabled={ocupado} onClick={() => { const m = motivo('Motivo do cancelamento:'); if (m) void gravar(() => api.cancelar(t.id, t.versao, m), 'Título cancelado.'); }}>Cancelar título</button></p>
      )}
    </div>
  );
}

/** O link aparece depois do toque, para o navegador do celular não bloquear a janela. */
function Anexos({ api, titulo: t, anexos, ocupado, gravar }: { api: ApiContas; titulo: Titulo; anexos: Anexo[]; ocupado: boolean; gravar: Gravar }) {
  const [documentos,mostrar]=useState<Documentos|null>(null);
  useEffect(()=>{let ativo=true;mostrar(null);
    if(t.tipo==='receber')api.notaMedicao?.(t.id).then(doc=>{if(ativo)mostrar(doc)},()=>{if(ativo)setErro(true)});
    return ()=>{ativo=false};
  },[api,t.id,t.tipo]);
  const [urls, setUrls] = useState<Record<number, string>>({});
  const [erro, setErro] = useState(false);
  const preparar = async (a: Anexo) => {
    setErro(false);
    try { const url = await api.abrirAnexo(a.path); setUrls((u) => ({ ...u, [a.id]: url })); } catch { setErro(true); }
  };
  return (
    <div className="anexos">{documentos&&<ArquivosNF doc={documentos}/>}
      {anexos.map((a, i) => {
        const nome = `${a.path.endsWith('.pdf') ? 'PDF' : 'foto'}${anexos.length > 1 ? ` ${i + 1}` : ''}`;
        return urls[a.id] ? <a key={a.id} href={urls[a.id]} target="_blank" rel="noreferrer">Abrir {nome}</a>
          : <button key={a.id} type="button" className="leve" onClick={() => void preparar(a)}>Ver {nome}</button>;
      })}
      {t.situacao !== 'cancelado' && <label>Anexar PDF ou foto<input type="file" accept="application/pdf,image/*" disabled={ocupado} onChange={(e) => {
        const arquivo = e.target.files?.[0];
        e.target.value = '';
        if (arquivo) void gravar(() => api.anexar(t.id, arquivo), 'Anexo guardado.');
      }} /></label>}
      {erro && <p className="erro" role="alert">Não foi possível abrir o anexo. Confira a conexão.</p>}
    </div>
  );
}

function Baixa({ titulo: t, hoje, ocupado, baixar }: { titulo: Titulo; hoje: string; ocupado: boolean; baixar: (i: BaixaTitulo, data: string, obs: string) => Promise<boolean> }) {
  const [x, setX] = useState({ valor: (t.saldo_centavos / 100).toFixed(2).replace('.', ','), juros: '', multa: '', desconto: '', retencao: '' });
  const [data, setData] = useState(hoje), [obs, setObs] = useState('');
  const conta = conferirBaixa(x, t.saldo_centavos);
  const campo = (k: keyof typeof x, nome: string) => <label>{nome}<input inputMode="decimal" value={x[k]} onChange={(e) => setX({ ...x, [k]: e.target.value })} /></label>;
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if ('erro' in conta) return;
    const { resta: _, ...valores } = conta;
    void baixar({ titulo_id: t.id, versao: t.versao, ...valores }, data, obs);
  };
  return (
    <form onSubmit={enviar} aria-label="Dar baixa">
      <div className="campos">
        <label>Data<input type="date" required max={hoje} value={data} onChange={(e) => setData(e.target.value)} /></label>
        {campo('valor', t.tipo === 'pagar' ? 'Valor pago' : 'Valor recebido')}{campo('juros', 'Juros')}{campo('multa', 'Multa')}{campo('desconto', 'Desconto')}{campo('retencao', 'Retenção')}
        <label className="inteiro">Observação da baixa<input maxLength={300} value={obs} onChange={(e) => setObs(e.target.value)} /></label>
      </div>
      <p className={'erro' in conta ? 'erro' : 'fraco'} role="status">{'erro' in conta ? conta.erro : conta.resta ? `Depois da baixa ficam ${formatarReais(conta.resta)} de saldo.` : 'Quita o título.'}</p>
      <p><button type="submit" disabled={ocupado || 'erro' in conta || !data}>Dar baixa</button> <span className="fraco">Só registra: não paga nem recebe nada no banco.</span></p>
    </form>
  );
}

/** Novo título ou, com “titulo”, a edição dele. */
function Formulario({ api, tipo, base, titulo: t, ocupado, gravar, fechar }: { api: ApiContas; tipo: Tipo; base: BaseContas; titulo?: Titulo; ocupado: boolean; gravar: Gravar; fechar: () => void }) {
  const hoje = hojeEmBrasilia();
  const [codigo, setCodigo] = useState(t?.codigo_barras??'');
  const [x, setX] = useState(() => t ? {
    pessoa: (t.cliente_id ?? t.fornecedor_id)!, descricao: t.descricao, categoria: t.categoria_id ?? '', valor: (t.valor_centavos / 100).toFixed(2).replace('.', ','),
    emissao: t.emissao, competencia: t.competencia.slice(0, 7), vencimento: t.vencimento, forma: t.forma, observacao: t.observacao, previsto: t.previsto,
  } : { pessoa: '', descricao: '', categoria: '', valor: '', emissao: hoje, competencia: hoje.slice(0, 7), vencimento: '', forma: '', observacao: '', previsto: false });
  const [custo, setCusto] = useState(() => (t ? custoDoTitulo(t) : { tipo: '' as const, id: '' }));
  const itens = custo.tipo ? base.centros[custo.tipo] : [];
  // O banco não deixa trocar a pessoa de título com baixa, nem marcá-lo como previsto.
  const comBaixa = !!t && base.baixas.some((b) => b.titulo_id === t.id && !b.estornado_motivo);
  const [fornecedor, setFornecedor] = useState<{ nome: string; documento: string } | null>(null);
  const [erro, setErro] = useState('');
  const mudar = (y: Partial<typeof x>) => setX({ ...x, ...y });
  // O título pode ser de um cliente (também a pagar) ou de quem foi desativado: a pessoa atual continua na lista.
  const campoPessoa = t ? (t.cliente_id ? 'cliente_id' : 'fornecedor_id') : tipo === 'receber' ? 'cliente_id' : 'fornecedor_id';
  const ativos = campoPessoa === 'cliente_id' ? base.clientes : base.fornecedores;
  const pessoas = !t || ativos.some((p) => p.id === (t.cliente_id ?? t.fornecedor_id)) ? ativos : [{ id: (t.cliente_id ?? t.fornecedor_id)!, nome: t.pessoa }, ...ativos];
  const criarFornecedor = async () => {
    if (!fornecedor?.nome.trim()) { setErro('Informe o nome do fornecedor.'); return; }
    setErro('');
    let id = '';
    if (await gravar(async () => { id = await confirmandoRepetido((c) => api.guardarFornecedor({ ...fornecedor, confirmar_repetido: c })); }, 'Fornecedor cadastrado.')) { mudar({ pessoa: id }); setFornecedor(null); }
  };
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    let centavos = 0;
    try { centavos = lerDinheiro(x.valor); } catch { /* a mensagem vem abaixo */ }
    if (centavos <= 0) { setErro('Informe o valor como 1.234,56.'); return; }
    setErro('');
    let codigo_barras='';
    try {if(codigo===t?.codigo_barras)codigo_barras=codigo;else if(codigo.trim())codigo_barras=conferirCodigo(codigo,hoje).codigo}
    catch(err){setErro((err as Error).message);return}
    const dados = {
      // Campos que a tela não mostra vão junto, para a edição não apagá-los.
      codigo_barras,
      ...colunasDoCusto(custo.tipo, custo.id),
      tipo, [campoPessoa]: x.pessoa, descricao: x.descricao, categoria_id: x.categoria || null, valor_centavos: centavos,
      emissao: x.emissao, competencia: `${x.competencia}-01`, vencimento: x.vencimento, forma: x.forma, observacao: x.observacao, previsto: x.previsto,
    };
    const acao = t ? () => api.alterar(t.id, t.versao, dados) : () => confirmandoRepetido((c) => api.criar({ ...dados, confirmar_repetido: c }));
    if (await gravar(acao, t ? 'Título alterado.' : 'Título gravado.')) fechar();
  };
  return (
    <form className="novo-boleto" aria-label={t ? 'Editar título' : 'Novo título'} onSubmit={(e) => void enviar(e)}>
      <h3>{t ? 'Editar' : 'Novo'} título a {tipo}</h3>
      <div className="campos">
        <label className="largo">{campoPessoa === 'cliente_id' ? 'Cliente' : 'Fornecedor'}<select required disabled={comBaixa} value={x.pessoa} onChange={(e) => mudar({ pessoa: e.target.value })}>
          <option value="">Escolha</option>{pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select></label>
        {campoPessoa === 'fornecedor_id' && !comBaixa && !fornecedor && <button type="button" className="leve" onClick={() => setFornecedor({ nome: '', documento: '' })}>Novo fornecedor</button>}
        {fornecedor && <>
          <label className="largo">Nome do fornecedor<input maxLength={160} value={fornecedor.nome} onChange={(e) => setFornecedor({ ...fornecedor, nome: e.target.value })} /></label>
          <label>CPF ou CNPJ (opcional)<input maxLength={18} value={fornecedor.documento} onChange={(e) => setFornecedor({ ...fornecedor, documento: e.target.value })} /></label>
          <button type="button" disabled={ocupado} onClick={() => void criarFornecedor()}>Cadastrar fornecedor</button>
        </>}
        {tipo==='pagar'&&<label className="largo">Boleto · linha digitável ou código de barras<input value={codigo} disabled={comBaixa} onChange={e=>setCodigo(e.target.value)}/></label>}
        <label className="largo">Descrição<input required maxLength={200} value={x.descricao} onChange={(e) => mudar({ descricao: e.target.value })} /></label>
        <label>Valor (R$)<input required inputMode="decimal" value={x.valor} onChange={(e) => mudar({ valor: e.target.value })} /></label>
        <label>Vencimento<input type="date" required value={x.vencimento} onChange={(e) => mudar({ vencimento: e.target.value })} /></label>
        <label>Emissão<input type="date" required value={x.emissao} onChange={(e) => mudar({ emissao: e.target.value })} /></label>
        <label>Competência<input type="month" required value={x.competencia} onChange={(e) => mudar({ competencia: e.target.value })} /></label>
        <label className="largo">Categoria<select value={x.categoria} onChange={(e) => mudar({ categoria: e.target.value })}>
          <option value="">Sem categoria</option>{base.categorias.filter((c) => c.ativa).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select></label>
        <label>Forma<select value={x.forma} onChange={(e) => mudar({ forma: e.target.value })}>{Object.entries(FORMAS).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        <label>Centro de custo<select value={custo.tipo} onChange={(e) => setCusto({ tipo: e.target.value as TipoCusto | '', id: '' })}>
          <option value="">Nenhum</option>{Object.entries(CUSTOS).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
        </select></label>
        {custo.tipo && <label className="largo">Qual {CUSTOS[custo.tipo].toLowerCase()}<select required value={custo.id} onChange={(e) => setCusto({ ...custo, id: e.target.value })}>
          <option value="">Escolha</option>
          {custo.id && !itens.some((i) => i.id === custo.id) && <option value={custo.id}>Atual (não encontrado)</option>}
          {itens.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
        </select></label>}
        <label className="inteiro">Observação<input maxLength={600} value={x.observacao} onChange={(e) => mudar({ observacao: e.target.value })} /></label>
        <label className="linha inteiro"><input type="checkbox" disabled={comBaixa} checked={x.previsto} onChange={(e) => mudar({ previsto: e.target.checked })} /> Previsto: ainda não é dívida confirmada</label>
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <p><button type="submit" disabled={ocupado}>{t ? 'Gravar alterações' : 'Gravar título'}</button> <button type="button" className="leve" onClick={fechar}>Cancelar</button></p>
    </form>
  );
}

function BaixaJunta({ titulos, tipo, ocupado, limpar, baixar }: { titulos: Titulo[]; tipo: Tipo; ocupado: boolean; limpar: () => void; baixar: (data: string, obs: string) => Promise<void> }) {
  const hoje = hojeEmBrasilia();
  const [data, setData] = useState(hoje), [obs, setObs] = useState('');
  const soma = formatarReais(totais(titulos).saldo);
  const quantos = titulos.length === 1 ? '1 título' : `${titulos.length} títulos`;
  return (
    <form className="novo-boleto" aria-label="Baixar marcados" onSubmit={(e) => { e.preventDefault(); if (window.confirm(`Dar baixa em ${quantos}, total ${soma}?`)) void baixar(data, obs); }}>
      <h3>{quantos} · {soma}</h3>
      <div className="campos">
        <label>Data<input type="date" required max={hoje} value={data} onChange={(e) => setData(e.target.value)} /></label>
        <label className="largo">Observação da baixa<input maxLength={300} value={obs} onChange={(e) => setObs(e.target.value)} /></label>
      </div>
      <p className="fraco">Quita o saldo de cada título {tipo === 'pagar' ? 'pago' : 'recebido'}. Com juros, desconto ou valor parcial, baixe um por um.</p>
      <p><button type="submit" disabled={ocupado || !data}>Baixar marcados</button> <button type="button" className="leve" onClick={limpar}>Desmarcar</button></p>
    </form>
  );
}
