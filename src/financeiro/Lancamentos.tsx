import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Contexto } from './Sistema.tsx';
import { Coluna } from './Coluna.tsx';
import { ordenar, type Colunas, type Ordem } from './ordem.ts';
import type { Envio, EstadoEnvio } from '../../supabase/functions/financeiro/dominio/tipos.ts';
import { formatarReais } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { formatarData } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { descricaoParaAuvo } from '../../supabase/functions/financeiro/dominio/descricao.ts';

const ESTADOS: Record<EstadoEnvio, string> = {
  na_fila: 'Na fila', enviando: 'Enviando', confirmado: 'Confirmado', incerto: 'Incerto', recusado: 'Não lançado', cancelado: 'Cancelado',
};

type ColunaEnvio = 'data' | 'descricao' | 'valor' | 'resultado';

export function Lancamentos({ ctx }: { ctx: Contexto }) {
  const [ordem, setOrdem] = useState<Ordem<ColunaEnvio> | null>(null);
  const { api, dados, fazer, ocupado, erroCarga } = ctx;
  const movimentacao = new Map(dados.movimentacoes.map((m) => [m.id, m]));
  const noPeriodo = dados.envios.filter((e) => movimentacao.has(e.movimentacao_id));
  const conta = (estado: EstadoEnvio) => noPeriodo.filter((e) => e.estado === estado).length;
  // A fila é contada inteira, mesmo fora do período: ela será enviada de qualquer jeito.
  const naFila = dados.envios.filter((e) => e.estado === 'na_fila').length;

  // Com a tela aberta, a fila anda logo. Fechada, o servidor continua a cada 5 minutos.
  const andando = useRef(false);
  useEffect(() => {
    if (!naFila || !dados.envioLiberado || andando.current || ocupado || erroCarga) return;
    andando.current = true;
    void fazer(() => api.processar()).then((ok) => { if (ok) andando.current = false; });
  }, [naFila, dados.envioLiberado, ocupado, erroCarga, api, fazer]);

  const colunas: Colunas<Envio, ColunaEnvio> = {
    data: (e) => movimentacao.get(e.movimentacao_id)!.data,
    descricao: (e) => descricaoParaAuvo(movimentacao.get(e.movimentacao_id)!.descricao),
    valor: (e) => movimentacao.get(e.movimentacao_id)!.valor_centavos,
    resultado: (e) => ESTADOS[e.estado],
  };
  const incertosPrimeiro = [...noPeriodo].sort((a, b) => Number(b.estado === 'incerto') - Number(a.estado === 'incerto') || b.criado_em.localeCompare(a.criado_em));

  return (
    <>
      <div className="barra">
        <span><strong>{conta('confirmado')}</strong> confirmados</span>
        <span><strong>{conta('incerto')}</strong> incertos</span>
        <span><strong>{naFila}</strong> na fila</span>
        {naFila > 0 && <button className="leve" onClick={() => void fazer(() => api.cancelarFila(), 'O que ainda não tinha saído foi cancelado.')}>Parar a fila</button>}
      </div>
      {noPeriodo.length === 0 ? <p className="vazio">Nenhum lançamento feito por aqui neste período.</p> : (
        <table className="lancamentos">
          <thead>
            <tr>
              <Coluna id="data" nome="Data" desc ordem={ordem} mudar={setOrdem} />
              <Coluna id="descricao" nome="Descrição" ordem={ordem} mudar={setOrdem} />
              <Coluna id="valor" nome="Valor" numero ordem={ordem} mudar={setOrdem} />
              <Coluna id="resultado" nome="Resultado" ordem={ordem} mudar={setOrdem} />
            </tr>
          </thead>
          <tbody>
            {ordenar(incertosPrimeiro, colunas, ordem).map((e) => {
              const m = movimentacao.get(e.movimentacao_id)!;
              return (
                <tr key={e.id}>
                  <td>{formatarData(m.data)}</td>
                  <td>{descricaoParaAuvo(m.descricao)}</td>
                  <td className="numero">{formatarReais(m.valor_centavos)}</td>
                  <td>
                    <span className={`selo ${e.estado}`}>{ESTADOS[e.estado]}{e.auvo_codigo && ` #${e.auvo_codigo}`}</span>
                    {e.erro && <span className="fraco bloco">{e.erro}</span>}
                    {e.estado === 'incerto' && <Resolver envio={e} ctx={ctx} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}

function Resolver({ envio, ctx }: { envio: Envio; ctx: Contexto }) {
  const [aberto, setAberto] = useState(false);
  if (!aberto) return <button className="leve pequeno" onClick={() => setAberto(true)}>Resolver</button>;
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const codigo = String(f.get('codigo')).trim();
    void ctx.fazer(() => ctx.api.resolverIncerto(envio.id, codigo ? Number(codigo) : null, String(f.get('nota'))),
      codigo ? 'Conta ligada.' : 'Liberada para um novo lançamento.');
  };
  return (
    <form className="resolver" onSubmit={enviar}>
      <p>Clique em Atualizar extratos e procure a conta no Auvo antes de responder.</p>
      <label>Código no Auvo (deixe vazio se a conta não existe)<input name="codigo" inputMode="numeric" pattern="[0-9]*" /></label>
      <label>Como você conferiu<input name="nota" required minLength={5} maxLength={200} /></label>
      <button disabled={ctx.ocupado}>Salvar</button>
      <button type="button" className="leve" onClick={() => setAberto(false)}>Voltar</button>
    </form>
  );
}
