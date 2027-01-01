import { useState, type FormEvent } from 'react';
import type { Contexto } from './Sistema.tsx';
import { Coluna } from './Coluna.tsx';
import { ordenar, type Colunas, type Ordem } from './ordem.ts';
import type { Categoria, Regra } from '../../supabase/functions/financeiro/dominio/tipos.ts';
import { formatarReais, lerDinheiro } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { validarPadrao } from '../../supabase/functions/financeiro/dominio/regras.ts';
import { ordenarCategorias } from './Extrato.tsx';

type ColunaCategoria = 'nome' | 'orientacao' | 'auvo';
type ColunaRegra = 'modo' | 'padrao' | 'valor' | 'categoria';
const noAuvo = (c: Categoria) => (!c.lancavel ? 'Não vai' : c.auvo_id ? 'Ligada' : 'Não encontrada');
const quando = (r: Regra) => (r.modo === 'exata' ? 'É igual a' : 'Contém');

export function Categorias({ ctx }: { ctx: Contexto }) {
  const { api, dados, fazer, ocupado } = ctx;
  const [editando, setEditando] = useState<Categoria | 'nova' | null>(null);
  const categorias = ordenarCategorias([...dados.categorias]);
  const [ordemC, setOrdemC] = useState<Ordem<ColunaCategoria> | null>(null);
  const [ordemR, setOrdemR] = useState<Ordem<ColunaRegra> | null>(null);
  const nome = (id: string) => dados.categorias.find((c) => c.id === id)?.nome ?? '';

  const criarRegra = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const ok = await fazer(async () => {
      const modo = String(f.get('modo')) as Regra['modo'];
      const valor = String(f.get('valor')).trim();
      const centavos = valor ? lerDinheiro(valor) : null;
      if (centavos !== null && centavos <= 0) throw new Error('Informe o valor sem o sinal de menos.');
      await api.criarRegra({ modo, padrao: validarPadrao(modo, String(f.get('padrao'))), valor_centavos: centavos, categoria_id: String(f.get('categoria')) });
    }, 'Regra criada. Vale para as próximas importações.');
    if (ok) form.reset();
  };

  const colunasC: Colunas<Categoria, ColunaCategoria> = { nome: (c) => c.nome, orientacao: (c) => c.orientacao, auvo: noAuvo };
  const colunasR: Colunas<Regra, ColunaRegra> = { modo: quando, padrao: (r) => r.padrao, valor: (r) => r.valor_centavos, categoria: (r) => nome(r.categoria_id) };

  return (
    <div className="colunas">
      <section>
        <h3>Categorias</h3>
        <p className="fraco">O nome precisa ser igual ao do Auvo. A orientação é só para uso interno.</p>
        <table className="cadastro">
          <thead>
            <tr>
              <Coluna id="nome" nome="Categoria" ordem={ordemC} mudar={setOrdemC} />
              <Coluna id="orientacao" nome="Orientação" ordem={ordemC} mudar={setOrdemC} />
              <Coluna id="auvo" nome="No Auvo" ordem={ordemC} mudar={setOrdemC} />
              <th></th>
            </tr>
          </thead>
          <tbody>
            {ordenar(categorias, colunasC, ordemC).map((c) => (
              <tr key={c.id}>
                <td>{c.nome}</td>
                <td className="cortado fraco" title={c.orientacao}>{c.orientacao}</td>
                <td className={c.lancavel && !c.auvo_id ? 'erro' : 'fraco'}>{noAuvo(c)}</td>
                <td><button className="leve pequeno" aria-label={`Editar ${c.nome}`} onClick={() => setEditando(c)}>Editar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {editando ? <Editar key={editando === 'nova' ? 'nova' : editando.id} ctx={ctx} atual={editando === 'nova' ? null : editando} fechar={() => setEditando(null)} />
          : <button className="leve" onClick={() => setEditando('nova')}>Nova categoria</button>}
      </section>
      <section>
        <h3>Regras automáticas</h3>
        <p className="fraco">Com valor exato, a regra vence as que olham só a descrição.</p>
        {dados.regras.length === 0 ? <p className="fraco">Nenhuma regra ainda.</p> : (
          <table className="cadastro">
            <thead>
              <tr>
                <Coluna id="modo" nome="Quando" ordem={ordemR} mudar={setOrdemR} />
                <Coluna id="padrao" nome="Texto" ordem={ordemR} mudar={setOrdemR} />
                <Coluna id="valor" nome="Valor" numero desc ordem={ordemR} mudar={setOrdemR} />
                <Coluna id="categoria" nome="Categoria" ordem={ordemR} mudar={setOrdemR} />
                <th></th>
              </tr>
            </thead>
            <tbody>
              {ordenar(dados.regras, colunasR, ordemR).map((r) => (
                <tr key={r.id}>
                  <td className="fraco">{quando(r)}</td>
                  <td>{r.padrao}</td>
                  <td className="numero">{r.valor_centavos === null ? '' : formatarReais(r.valor_centavos)}</td>
                  <td>{nome(r.categoria_id)}</td>
                  <td><button className="leve pequeno" aria-label={`Excluir a regra ${r.padrao}`} disabled={ocupado} onClick={() => void fazer(() => api.excluirRegra(r.id), 'Regra excluída. O que já foi classificado continua igual.')}>Excluir</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <form onSubmit={criarRegra} className="formulario">
          <label>Quando a descrição<select name="modo"><option value="contem">contém</option><option value="exata">é igual a</option></select></label>
          <label>Texto<input name="padrao" required /></label>
          <label>Valor exato (opcional)<input name="valor" inputMode="decimal" placeholder="1.833,59" /></label>
          <label>Categoria<select name="categoria" required>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
          <button disabled={ocupado}>Criar regra</button>
        </form>
      </section>
    </div>
  );
}

function Editar({ ctx, atual, fechar }: { ctx: Contexto; atual: Categoria | null; fechar: () => void }) {
  const regras = ctx.dados.regras.filter((r) => r.categoria_id === atual?.id).length;
  const salvar = async (dados: FormData, ativa: boolean) => {
    const ok = await ctx.fazer(() => ctx.api.salvarCategoria({
      id: atual?.id ?? null, nome: String(dados.get('nome')), orientacao: String(dados.get('orientacao')), lancavel: dados.get('lancavel') === 'on', ativa,
    }), 'Categoria salva.');
    if (ok) fechar();
  };
  return (
    <form className="formulario" onSubmit={(e) => { e.preventDefault(); void salvar(new FormData(e.currentTarget), true); }}>
      <label>Nome<input name="nome" required maxLength={80} defaultValue={atual?.nome} autoFocus /></label>
      <label>Orientação interna<textarea name="orientacao" maxLength={1200} rows={3} defaultValue={atual?.orientacao} /></label>
      <label className="linha"><input type="checkbox" name="lancavel" defaultChecked={atual?.lancavel ?? true} /> Pode ser lançada no Auvo</label>
      <button disabled={ctx.ocupado}>Salvar</button>
      {atual && <button type="button" className="leve" disabled={ctx.ocupado} onClick={(e) => void salvar(new FormData(e.currentTarget.form!), false)}>Desativar{regras > 0 && ` e excluir ${regras} regra(s)`}</button>}
      <button type="button" className="leve" onClick={fechar}>Voltar</button>
    </form>
  );
}
