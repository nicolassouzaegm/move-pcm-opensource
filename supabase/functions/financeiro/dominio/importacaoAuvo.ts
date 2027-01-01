/** Monta, a partir das listas do Auvo, os lançamentos que vão para o livro de contas. Só leitura; sem rede. */
import { valorDeApi } from './dinheiro.ts';
import { lerData, somarDias } from './datas.ts';

export type Registro = Record<string, any>;
export type FontesAuvo = { pagar: Registro[]; receber: Registro[]; faturas: Registro[]; formas: Registro[]; categorias: Registro[]; contas: Registro[]; fornecedores: Registro[] };
export type ItemImportado = {
  chave: string; tipo: 'pagar' | 'receber'; auvo_cliente: string; fornecedor_nome: string; fornecedor_documento: string;
  descricao: string; categoria_auvo: string; valor_centavos: number; emissao: string; competencia: string; vencimento: string;
  forma: string; observacao: string; quitado: boolean; pago_centavos: number; data_pagamento: string | null; dado: Registro; detalhe: Registro;
};
export type Ignorado = { chave: string; motivo: string };

export const DIAS_DA_JANELA = 60;
// 0 aguardando, 1 em atraso, 2 paga, 4 paga em parte.
const SITUACOES = new Set([0, 1, 2, 4]);
const data = (v: unknown) => (v ? lerData(String(v)) : null);
const texto = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);

function forma(nome: string) {
  const n = nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (!n) return '';
  return ['boleto', 'pix', 'transferencia', 'cartao', 'dinheiro', 'debito'].find((f) => n.includes(f)) ?? 'outra';
}

/** Entra o que venceu, foi pago ou tem competência nos últimos 60 dias, tudo o que é futuro, o que está em aberto e o que já foi importado. */
export function montarImportacao(f: FontesAuvo, hoje: string, jaImportados: Set<string> = new Set()) {
  const corte = somarDias(hoje, -DIAS_DA_JANELA);
  const por = (lista: Registro[]) => new Map(lista.map((x) => [String(x.id), x]));
  const formas = por(f.formas), categorias = por(f.categorias), contas = por(f.contas), fornecedores = por(f.fornecedores);
  // Parcela e fatura de cada conta a receber.
  const faturaDe = new Map<string, Registro>();
  for (const n of f.faturas) {
    for (const p of n.payment?.installments ?? []) {
      faturaDe.set(String(p.receivableId), {
        numero: n.publicId, projeto: n.projectCode, assunto: n.subject, situacao: n.invoiceStatus, link: n.publicLink, tarefa: n.taskId ?? null,
        emissao: n.issueDate, orcamento: n.quotationCode ?? null, parcela: p.number, parcelas: n.payment.installmentsCount,
        servicos: (n.services ?? []).map((s: Registro) => s.name), documentos: p.documents ?? [],
      });
    }
  }
  const itens: ItemImportado[] = [], ignorados: Ignorado[] = [];
  let encontrados = 0;
  for (const [tipo, lista] of [['pagar', f.pagar], ['receber', f.receber]] as const) {
    for (const r of lista) {
      encontrados++;
      const chave = `${tipo}:${Number(r.publicId)}`;
      try {
        const vencimento = data(r.dueDate), pagamento = data(r.paidDate), competencia = data(r.competencyDate);
        const situacao = Number(r.status?.id);
        const dentro = [vencimento, pagamento, competencia].some((d) => d && d >= corte) || situacao !== 2 || jaImportados.has(chave);
        if (!dentro) continue;
        if (!SITUACOES.has(situacao)) { ignorados.push({ chave, motivo: `Situação do Auvo não reconhecida: ${r.status?.description ?? situacao}` }); continue; }
        const valor = valorDeApi(r.totalValue ?? r.value);
        const pago = pagamento && r.paidValue != null ? valorDeApi(r.paidValue) : 0;
        if (!vencimento || valor <= 0 || pago < 0) { ignorados.push({ chave, motivo: 'Sem vencimento ou com valor inválido' }); continue; }
        const fatura = faturaDe.get(String(r.publicId));
        const fornecedor = fornecedores.get(String(r.supplierId));
        const meio = String(formas.get(String(r.paymentMethodId))?.description ?? '');
        const emissao = data(fatura?.emissao) ?? competencia ?? vencimento;
        const cliente = tipo === 'receber' || r.creditorType === 'customer';
        itens.push({
          chave, tipo,
          auvo_cliente: cliente ? String(r.customerId ?? '') : '',
          fornecedor_nome: cliente ? '' : texto(fornecedor?.name ?? r.creditorName, 160),
          fornecedor_documento: cliente ? '' : String(fornecedor?.cpfCnpj ?? ''),
          descricao: texto(r.description, 200) || `Lançamento ${r.publicId} do Auvo`,
          categoria_auvo: String(r.financialCategoryId ?? ''),
          valor_centavos: valor, emissao, competencia: competencia ?? emissao, vencimento,
          forma: forma(meio), observacao: texto(r.observations, 600),
          quitado: situacao === 2, pago_centavos: pago, data_pagamento: pago ? pagamento : null,
          dado: r,
          detalhe: {
            fatura: fatura ?? null, formaPagamento: meio || null,
            contaBancaria: contas.get(String(r.bankAccountId))?.name ?? null,
            categoria: categorias.get(String(r.financialCategoryId))?.description ?? null,
            centroCusto: r.costCenterDescription ?? null, recorrente: !!r.isRecurrent,
            boleto: r.boleto ?? null, pix: r.pix ?? null, notaFiscal: r.documentStatus?.description ?? null,
          },
        });
      } catch {
        ignorados.push({ chave, motivo: 'Data ou valor em formato não reconhecido' });
      }
    }
  }
  return { itens, ignorados, encontrados, corte };
}
