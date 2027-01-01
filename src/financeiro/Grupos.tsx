import { Fragment, useState } from 'react';
import type { Contexto } from './Sistema.tsx';
import { Coluna } from './Coluna.tsx';
import { ordenar, type Colunas, type Ordem } from './ordem.ts';
import type { Movimentacao } from '../../supabase/functions/financeiro/dominio/tipos.ts';
import { agruparPorFornecedor, type Grupo } from '../../supabase/functions/financeiro/dominio/aprendizado.ts';
import { formatarReais } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { formatarData } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { descricaoParaAuvo } from '../../supabase/functions/financeiro/dominio/descricao.ts';
import { ordenarCategorias } from './Extrato.tsx';

type ColunaGrupo = 'fornecedor' | 'data' | 'despesas' | 'valor' | 'sugestao';
const total = (g: Grupo) => -g.itens.reduce((s, m) => s + m.valor_centavos, 0);
const ultimaData = (g: Grupo) => g.itens.reduce((d, m) => (m.data > d ? m.data : d), '');

/** Despesas sem categoria, juntas por fornecedor: uma escolha vale para todas do grupo. */
export function Grupos({ ctx }: { ctx: Contexto }) {
  const { api, dados, situacoes, memoria, ocupado, fazer } = ctx;
  const [ordem, setOrdem] = useState<Ordem<ColunaGrupo> | null>(null);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const semCategoria = dados.movimentacoes.filter((m) => situacoes.get(m.id)?.tipo === 'sem_categoria');
  if (!semCategoria.length) return null;
  const grupos = agruparPorFornecedor(semCategoria, memoria);
  const sugeridos = grupos.filter((g) => g.palpite);
  const quantas = (gs: Grupo[]) => gs.reduce((n, g) => n + g.itens.length, 0);
  const categorias = ordenarCategorias(dados.categorias);
  const nome = (id: string) => dados.categorias.find((c) => c.id === id)?.nome ?? '';
  const colunas: Colunas<Grupo, ColunaGrupo> = {
    fornecedor: (g) => g.nome, data: ultimaData, despesas: (g) => g.itens.length, valor: total,
    sugestao: (g) => (g.palpite ? nome(g.palpite.categoria_id) : null),
  };
  const abrir = (chave: string) => setAbertos((atual) => {
    const novos = new Set(atual);
    if (!novos.delete(chave)) novos.add(chave);
    return novos;
  });
  const classificar = (itens: Movimentacao[], categoria: string) => fazer(
    () => api.classificar(itens.map((m) => m.id), categoria),
    itens.length > 1 ? `${itens.length} despesas em ${nome(categoria)}.` : `Despesa em ${nome(categoria)}.`,
  );
  const aceitarTodas = () => fazer(async () => {
    for (const g of sugeridos) await api.classificar(g.itens.map((m) => m.id), g.palpite!.categoria_id);
  }, `${quantas(sugeridos)} despesas categorizadas.`);
  const escolher = (itens: Movimentacao[], rotulo: string, texto: string) => (
    <select aria-label={rotulo} value="" disabled={ocupado} onChange={(e) => void classificar(itens, e.target.value)}>
      <option value="" disabled>{texto}</option>
      {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
    </select>
  );

  return (
    <section className="grupos">
      <div className="barra">
        <h3>{semCategoria.length} sem categoria, {grupos.length} {grupos.length === 1 ? 'fornecedor' : 'fornecedores'}</h3>
        {sugeridos.length > 1 && <button className="leve" disabled={ocupado} onClick={() => void aceitarTodas()}>Aceitar as {quantas(sugeridos)} sugestões</button>}
      </div>
      <table className="fornecedores">
        <thead>
          <tr>
            <Coluna id="data" nome="Data" desc ordem={ordem} mudar={setOrdem} />
            <Coluna id="fornecedor" nome="Descrição" ordem={ordem} mudar={setOrdem} />
            <Coluna id="despesas" nome="Despesas" desc numero ordem={ordem} mudar={setOrdem} />
            <Coluna id="valor" nome="Valor" desc numero ordem={ordem} mudar={setOrdem} />
            <Coluna id="sugestao" nome="Sugestão" ordem={ordem} mudar={setOrdem} />
            <th>Categoria</th>
          </tr>
        </thead>
        <tbody>
          {ordenar(grupos, colunas, ordem).map((g) => (
            <Fragment key={g.chave}>
              <tr>
                <td title={g.itens.length > 1 ? 'Data da mais recente' : undefined}>{formatarData(ultimaData(g))}</td>
                <td>{g.nome}</td>
                <td className="numero">{g.itens.length === 1 ? 1 : (
                  <button className="leve pequeno" aria-expanded={abertos.has(g.chave)} aria-label={`Ver uma por uma as ${g.itens.length} despesas de ${g.nome}`} title="Ver uma por uma" onClick={() => abrir(g.chave)}>
                    {g.itens.length} {abertos.has(g.chave) ? '▾' : '▸'}
                  </button>
                )}</td>
                <td className="numero">{formatarReais(total(g))}</td>
                <td>{g.palpite && (
                  <>
                    <button className="pequeno" title="Aceitar a sugestão" disabled={ocupado} onClick={() => void classificar(g.itens, g.palpite!.categoria_id)}>{nome(g.palpite.categoria_id)}</button>
                    <span className="fraco origem">{g.palpite.total ? `${g.palpite.vezes} de ${g.palpite.total} recentes` : 'pelo nome'}</span>
                  </>
                )}</td>
                <td>{escolher(g.itens, `Categoria de ${g.nome}`, g.palpite ? 'Outra…' : 'Escolher…')}</td>
              </tr>
              {abertos.has(g.chave) && g.itens.length > 1 && g.itens.map((m) => (
                <tr key={m.id} className="uma">
                  <td>{formatarData(m.data)}</td>
                  <td title={m.descricao}>{descricaoParaAuvo(m.descricao)}</td>
                  <td></td>
                  <td className="numero">{formatarReais(-m.valor_centavos)}</td>
                  <td></td>
                  <td>{escolher([m], `Categoria só desta despesa de ${formatarData(m.data)}`, 'Só esta…')}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </section>
  );
}
