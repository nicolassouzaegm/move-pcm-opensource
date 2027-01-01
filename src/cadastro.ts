/** O que, no cadastro de um cliente ativo, atrapalha cobrar ou conciliar. Só aponta: nunca une nem altera. */
import { documentoValido, limparDocumento, separarEndereco } from '../supabase/functions/financeiro/dominio/boleto.ts';
import { normalizar } from '../supabase/functions/financeiro/dominio/descricao.ts';

export type Cadastro = { id: string; name: string; tax_document: string | null; address: string | null; postal_code?: string | null; active: boolean };

export function problemasDoCadastro(clientes: Cadastro[]): Map<string, string[]> {
  const ativos = clientes.filter((c) => c.active);
  const contar = (chave: (c: Cadastro) => string) => {
    const m = new Map<string, number>();
    for (const c of ativos) { const k = chave(c); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
    return (c: Cadastro) => (m.get(chave(c)) ?? 0) > 1;
  };
  const documento = (c: Cadastro) => limparDocumento(c.tax_document ?? '');
  const mesmoDocumento = contar(documento), mesmoNome = contar((c) => normalizar(c.name));
  return new Map(ativos.flatMap((c) => {
    const p: string[] = [];
    if (!documento(c)) p.push('Sem CNPJ/CPF');
    else if (!documentoValido(documento(c))) p.push('CNPJ/CPF inválido');
    else if (mesmoDocumento(c)) p.push('CNPJ/CPF repetido em outro cadastro');
    if (mesmoNome(c)) p.push('Nome repetido em outro cadastro');
    if (!separarEndereco(c.address ?? '').cep && limparDocumento(c.postal_code ?? '').length !== 8) p.push('Sem CEP');
    return p.length ? [[c.id, p] as const] : [];
  }));
}
