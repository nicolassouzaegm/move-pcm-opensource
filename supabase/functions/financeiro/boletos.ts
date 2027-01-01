import { InterErro } from './inter.ts';
import { Cobranca } from './cobranca.ts';
import { problemaNoBoleto, type Boleto } from './dominio/boleto.ts';
import { hojeEmBrasilia } from './dominio/datas.ts';

type Rpc = <T>(nome: string, dados?: Record<string, unknown>) => Promise<T>;
type Entrar = (uso: 'consultar' | 'emitir') => Promise<Cobranca>;

const POR_VEZ = 40;
// Um boleto recém-pedido pode demorar a aparecer na lista do Inter.
const MINUTOS_PARA_DESISTIR = 30;

/** Liga o banco ao Inter. Recebe os dois de fora para poder ser testado sem nenhum deles. */
export function servicoBoletos({ rpc, ler, entrar, esperar }: {
  rpc: Rpc; ler: (id: string) => Promise<Boleto | null>; entrar: Entrar; esperar: (ms: number) => Promise<unknown>;
}) {
  const guardarSituacao = async (inter: Cobranca, id: string, codigo: string) => {
    const s = await inter.consultar(codigo);
    await rpc('fin_srv_situacao_boleto', { p_id: id, p_dados: s });
    return s.situacao;
  };
  /** O Inter registra e cancela depois de responder: acompanha por alguns segundos. */
  const acompanhar = async (inter: Cobranca, id: string, codigo: string, pronto: (situacao: string | null) => boolean) => {
    for (let vez = 0; vez < 4; vez++) {
      await esperar(1500);
      // Falhar aqui não muda o que já foi feito; a próxima atualização consulta de novo.
      if (pronto(await guardarSituacao(inter, id, codigo).catch(() => null))) return;
    }
  };
  const emitido = async (id: string) => {
    const b = await ler(id);
    if (!b?.codigo_inter) throw new InterErro('Este boleto ainda não foi emitido.');
    return { ...b, codigo_inter: b.codigo_inter };
  };

  return {
    /** Confere se o Inter aceita consultar e emitir, sem emitir nada. */
    async testar() {
      await entrar('emitir');
      return {};
    },

    async emitir(id: string) {
      // Entra antes de reservar: se o acesso falhar, nada saiu e o boleto pode ser emitido depois.
      const inter = await entrar('emitir');
      const [b] = await rpc<Boleto[]>('fin_srv_reservar_boleto', { p_id: id });
      if (!b) throw new InterErro('Este boleto já foi enviado ao Inter.');
      const problema = problemaNoBoleto(b, hojeEmBrasilia());
      const r = problema ? { estado: 'recusado' as const, codigo: null, erro: problema } : await inter.emitir(b);
      await rpc('fin_srv_concluir_boleto', { p_id: id, p_estado: r.estado, p_codigo: r.codigo, p_erro: r.erro });
      if (r.codigo) await acompanhar(inter, id, r.codigo, (s) => s !== null && s !== 'EM_PROCESSAMENTO');
      return { estado: r.estado, erro_inter: r.erro };
    },

    async pdf(id: string) {
      const b = await emitido(id);
      return { pdf: await (await entrar('consultar')).pdf(b.codigo_inter) };
    },

    async cancelar(id: string) {
      const b = await emitido(id);
      if (!b.cancelar_motivo) throw new InterErro('Informe o motivo do cancelamento.');
      const inter = await entrar('emitir');
      const recusa = await inter.cancelar(b.codigo_inter, b.cancelar_motivo);
      if (recusa) {
        await rpc('fin_srv_cancelamento_recusado', { p_id: id, p_erro: recusa });
        throw new InterErro(recusa);
      }
      await acompanhar(inter, id, b.codigo_inter, (s) => s === 'CANCELADO');
      return {};
    },

    /** Atualiza os boletos em aberto e descobre o que houve com os incertos. Um boleto com falha não impede os outros. */
    async atualizar() {
      const boletos = await rpc<Boleto[]>('fin_srv_boletos_a_consultar', { p_limite: POR_VEZ });
      if (!boletos.length) return { consultados: 0, falhas: 0 };
      const inter = await entrar('consultar');
      let falhas = 0;
      for (const b of boletos) {
        try {
          let codigo = b.codigo_inter;
          if (!codigo) {
            const inicio = new Date(b.iniciado_em ?? b.criado_em);
            codigo = await inter.procurar(b.numero, hojeEmBrasilia(inicio));
            if (codigo) await rpc('fin_srv_concluir_boleto', { p_id: b.id, p_estado: 'emitido', p_codigo: codigo, p_erro: null });
            else if (Date.now() - inicio.getTime() > MINUTOS_PARA_DESISTIR * 60_000) {
              await rpc('fin_srv_concluir_boleto', { p_id: b.id, p_estado: 'recusado', p_codigo: null, p_erro: 'Conferido no Inter: o boleto não foi criado.' });
            }
          }
          if (codigo) await guardarSituacao(inter, b.id, codigo);
        } catch (e) {
          falhas++;
          console.error('boletos:', e instanceof InterErro ? e.message : 'consulta indisponível');
        }
      }
      return { consultados: boletos.length - falhas, falhas };
    },
  };
}
