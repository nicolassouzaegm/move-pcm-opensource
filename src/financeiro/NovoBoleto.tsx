import { useState, type FormEvent } from 'react';
import {
  formatarDocumento, limparDocumento, problemaNoBoleto, type Boleto, type DadosBoleto, type Pagador,
} from '../../supabase/functions/financeiro/dominio/boleto.ts';
import { formatarReais, lerDinheiro } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { formatarData, hojeEmBrasilia } from '../../supabase/functions/financeiro/dominio/datas.ts';

const VAZIO: Pagador = { documento: '', nome: '', endereco: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', cep: '' };
const texto = (n: number) => String(n).replace('.', ',');
const rotulo = (p: Pagador) => (p.documento ? `${p.nome} (${formatarDocumento(p.documento)})` : p.nome);

// O histórico só oferece pagadores ausentes do cadastro atual.
function opcoes(boletos: Boleto[], clientes: Pagador[]): Map<string, Pagador> {
  const mapa = new Map(clientes.map(p => [rotulo(p), p]));
  const documentos = new Set(clientes.map(p => p.documento).filter(Boolean));
  for (const { pagador: p } of boletos) {
    if (!documentos.has(p.documento) && !mapa.has(rotulo(p))) mapa.set(rotulo(p), p);
  }
  return mapa;
}

export function NovoBoleto({ base, boletos, clientes, ocupado, emitir, fechar, medicao }: {
  medicao?:{id:string;pagador:Pagador;valor:number;vencimento:string};
  base: DadosBoleto | null; boletos: Boleto[]; clientes: Pagador[]; ocupado: boolean;
  emitir: (id: string, dados: DadosBoleto) => Promise<void>; fechar: () => void;
}) {
  const hoje = hojeEmBrasilia();
  const [pagador, setPagador] = useState<Pagador>(() => {
    if(medicao)return medicao.pagador;
    const anterior = base?.pagador;
    return (anterior?.documento && clientes.find(c => c.documento === anterior.documento)) || anterior || VAZIO;
  });
  // Multa, juros e prazo costumam se repetir: começam iguais aos do último boleto.
  const anterior = base ?? boletos[0];
  const [campos, setCampos] = useState({
    valor: medicao?(medicao.valor/100).toFixed(2).replace('.',','):base ? (base.valor_centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '',
    vencimento: medicao?medicao.vencimento:base && base.vencimento >= hoje ? base.vencimento : '',
    dias: String(anterior?.dias_apos_vencimento ?? 30), multa: texto(anterior?.multa_percentual ?? 0), juros: texto(anterior?.juros_mensal ?? 0),
    mensagem: medicao?'Medição '+medicao.id.slice(0,8):base?.mensagem ?? '',
  });
  const [conferir, setConferir] = useState<{ id: string; dados: DadosBoleto } | null>(null);
  const [problema, setProblema] = useState('');
  const conhecidos = opcoes(boletos, clientes);

  const campo = (nome: keyof typeof campos) => ({ value: campos[nome], onChange: (e: { target: { value: string } }) => setCampos({ ...campos, [nome]: e.target.value }) });
  const doPagador = (nome: keyof Pagador, arrumar = (v: string) => v) => ({
    value: pagador[nome], onChange: (e: { target: { value: string } }) => setPagador({ ...pagador, [nome]: arrumar(e.target.value) }),
  });

  const revisar = (e: FormEvent) => {
    e.preventDefault();
    let valor_centavos = 0;
    try { valor_centavos = lerDinheiro(campos.valor); } catch { return setProblema('Escreva o valor como 1.250,00.'); }
    const dados: DadosBoleto = {
      pagador: Object.fromEntries(Object.entries(pagador).map(([k, v]) => [k, v.trim()])) as Pagador,
      valor_centavos, vencimento: campos.vencimento, dias_apos_vencimento: Number(campos.dias),
      multa_percentual: Number(campos.multa.replace(',', '.')), juros_mensal: Number(campos.juros.replace(',', '.')), mensagem: campos.mensagem.trim(),
    };
    const achado = problemaNoBoleto(dados, hoje);
    setProblema(achado ?? '');
    // Cada conferência é um boleto: corrigir e emitir nunca reaproveita dados antigos.
    if (!achado) setConferir({ id: medicao?.id??crypto.randomUUID(), dados });
  };

  if (conferir) {
    const { id, dados } = conferir;
    const p = dados.pagador;
    const repetido = boletos.find((b) => ['preparado', 'emitindo', 'incerto', 'emitido'].includes(b.estado) && !['CANCELADO', 'EXPIRADO', 'FALHA_EMISSAO'].includes(b.situacao ?? '')
      && b.pagador.documento === p.documento && b.valor_centavos === dados.valor_centavos && b.vencimento === dados.vencimento);
    return (
      <section className="novo-boleto" aria-label="Conferir boleto">
        <h3>Confira antes de emitir</h3>
        <dl>
          <dt>Cliente</dt><dd>{p.nome}, {formatarDocumento(p.documento)}</dd>
          <dt>Endereço</dt><dd>{[p.endereco, p.numero, p.complemento, p.bairro, `${p.cidade}-${p.uf}`, p.cep].filter(Boolean).join(', ')}</dd>
          <dt>Valor</dt><dd><strong>{formatarReais(dados.valor_centavos)}</strong></dd>
          <dt>Vencimento</dt><dd><strong>{formatarData(dados.vencimento)}</strong>, aceita pagamento até {dados.dias_apos_vencimento} dias depois</dd>
          <dt>Atraso</dt><dd>{dados.multa_percentual || dados.juros_mensal ? `Multa de ${texto(dados.multa_percentual)}% e juros de ${texto(dados.juros_mensal)}% ao mês` : 'Sem multa e sem juros'}</dd>
          {dados.mensagem && <><dt>Mensagem</dt><dd>{dados.mensagem}</dd></>}
        </dl>
        {repetido && <p role="alert" className="aviso erro">Já existe o boleto {repetido.numero} para este cliente, com o mesmo valor e vencimento.</p>}
        <div className="botoes">
          <button disabled={ocupado} onClick={() => void emitir(id, dados)}>{ocupado ? 'Emitindo…' : repetido ? 'Emitir outro mesmo assim' : 'Emitir boleto'}</button>
          <button className="leve" disabled={ocupado} onClick={() => setConferir(null)}>Voltar e corrigir</button>
        </div>
      </section>
    );
  }

  return (
    <form className="novo-boleto" aria-label="Novo boleto" onSubmit={revisar}>
      <h3>Novo boleto</h3>
      <div className="campos">
        <label className="largo">Cliente
          <input readOnly={!!medicao} list="fin-clientes" required placeholder="Digite para buscar no cadastro" value={pagador.nome}
            onChange={(e) => setPagador(conhecidos.get(e.target.value) ?? { ...(e.target.value ? pagador : VAZIO), nome: e.target.value })} />
        </label>
        <datalist id="fin-clientes">{[...conhecidos.keys()].map((r) => <option key={r} value={r} />)}</datalist>
        <label>CNPJ ou CPF<input readOnly={!!medicao} required {...doPagador('documento', limparDocumento)} value={formatarDocumento(pagador.documento)} /></label>
        <label>CEP<input required inputMode="numeric" maxLength={9} {...doPagador('cep', (v) => v.replace(/\D/g, ''))} /></label>
        <label className="largo">Rua ou avenida<input required maxLength={100} {...doPagador('endereco')} /></label>
        <label>Número<input maxLength={10} {...doPagador('numero')} /></label>
        <label>Complemento<input maxLength={30} {...doPagador('complemento')} /></label>
        <label>Bairro<input required maxLength={60} {...doPagador('bairro')} /></label>
        <label>Cidade<input required maxLength={60} {...doPagador('cidade')} /></label>
        <label>Estado<input required maxLength={2} placeholder="MG" {...doPagador('uf', (v) => v.toUpperCase())} /></label>
        <label>Valor (R$)<input readOnly={!!medicao} required inputMode="decimal" placeholder="1.250,00" {...campo('valor')} /></label>
        <label>Vencimento<input readOnly={!!medicao} type="date" required min={hoje} {...campo('vencimento')} /></label>
        <label>Aceitar até quantos dias depois<input type="number" required min={0} max={60} {...campo('dias')} /></label>
        <label>Multa por atraso (%)<input required inputMode="decimal" {...campo('multa')} /></label>
        <label>Juros ao mês (%)<input required inputMode="decimal" {...campo('juros')} /></label>
        <label className="inteiro">Mensagem no boleto (opcional)<textarea rows={2} maxLength={390} placeholder="Ex.: Manutenção preventiva de dezembro" {...campo('mensagem')} /></label>
      </div>
      {problema && <p role="alert" className="aviso erro">{problema}</p>}
      <div className="botoes">
        <button>Conferir</button>
        <button type="button" className="leve" onClick={fechar}>Fechar</button>
      </div>
    </form>
  );
}
