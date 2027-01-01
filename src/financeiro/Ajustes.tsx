import { useMemo, useState, type ChangeEvent } from 'react';
import type { RelatorioAuvo } from './api.ts';
import type { Contexto } from './Sistema.tsx';
import { lerExtratoCsv } from '../../supabase/functions/financeiro/dominio/extratoInter.ts';
import { medir } from '../../supabase/functions/financeiro/dominio/aprendizado.ts';
import { hojeEmBrasilia, somarDias } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { sugerirCategoria } from '../../supabase/functions/financeiro/dominio/regras.ts';

/** O Inter já exportou CSV em UTF-8 e em ANSI. */
async function lerTexto(arquivo: File) {
  const bytes = await arquivo.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

export function Ajustes({ ctx }: { ctx: Contexto }) {
  const { api, dados, fazer, ocupado } = ctx;
  const importar = (e: ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo) return;
    void fazer(async () => {
      const itens = lerExtratoCsv(await lerTexto(arquivo)).map((m) => ({
        ...m, categoria_id: sugerirCategoria(m.descricao, m.valor_centavos, dados.regras).categoria_id,
      }));
      await api.importarArquivo(itens);
    }, 'Arquivo importado. O que já existia não foi repetido.');
  };
  return (
    <div className="colunas">
      <section>
        <h3>Lançamento no Auvo</h3>
        <p>{dados.envioLiberado ? 'Liberado. As despesas confirmadas são gravadas de verdade no Auvo.' : 'Bloqueado. É possível consultar e classificar, mas nada é gravado no Auvo.'}</p>
        <button className={dados.envioLiberado ? 'leve' : undefined} disabled={ocupado} onClick={() => void fazer(() => api.liberarEnvio(!dados.envioLiberado))}>
          {dados.envioLiberado ? 'Bloquear lançamentos' : 'Liberar lançamentos reais'}
        </button>
        <p className="fraco">Enquanto o programa do Windows estiver em uso, só um dos dois pode lançar.</p>
      </section>
      <ImportacaoAuvo ctx={ctx} />
      <Aprendizado ctx={ctx} />
      <section>
        <h3>Importar extrato do Inter</h3>
        <p>Use o arquivo CSV do banco quando a atualização automática não estiver disponível.</p>
        <label className="botao">Escolher arquivo<input type="file" accept=".csv,text/csv" onChange={importar} disabled={ocupado} /></label>
      </section>
      <section>
        <h3>Situação das consultas</h3>
        <ul className="lista">
          {dados.sincronizacoes.map((s) => (
            <li key={s.fonte}><span>{s.fonte === 'inter' ? 'Banco Inter' : 'Auvo'}: {s.quantidade} registros<span className={s.erro ? 'erro bloco' : 'fraco bloco'}>{s.erro ?? 'Sem falhas'}</span></span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function ImportacaoAuvo({ ctx }: { ctx: Contexto }) {
  const [previa, setPrevia] = useState<RelatorioAuvo | null>(null);
  const conferir = () => void ctx.fazer(async () => { setPrevia(await ctx.api.importarAuvo(true)); });
  const importar = () => void ctx.fazer(async () => { await ctx.api.importarAuvo(false); setPrevia(null); }, 'Importação concluída. O que já existia não foi repetido.');
  const atencao = previa ? [...previa.divergencias, ...previa.ignorados] : [];
  return (
    <section>
      <h3>Contas a pagar e a receber do Auvo</h3>
      <p>Traz para o livro de contas os últimos 60 dias, o que está em aberto ou vencido e o que é futuro. Só lê o Auvo.</p>
      <button className="leve" disabled={ctx.ocupado} onClick={conferir}>Conferir sem gravar</button>
      {previa && (
        <>
          <ul className="lista">
            <li>Lançamentos considerados<strong>{previa.encontrados}</strong></li>
            <li>Novos<strong>{previa.novos}</strong></li>
            <li>A atualizar<strong>{previa.atualizados}</strong></li>
            <li>Já iguais<strong>{previa.ja_existentes}</strong></li>
            <li>Para conferir<strong>{atencao.length}</strong></li>
          </ul>
          {atencao.slice(0, 20).map((d) => <p className="fraco" key={d.chave}>{d.chave}: {d.motivo}</p>)}
          <button disabled={ctx.ocupado || (!previa.novos && !previa.atualizados)} onClick={importar}>Importar agora</button>
        </>
      )}
    </section>
  );
}

function Aprendizado({ ctx }: { ctx: Contexto }) {
  const m = useMemo(() => medir(ctx.exemplos, somarDias(hojeEmBrasilia(), -90), ctx.dados.categorias), [ctx.exemplos, ctx.dados.categorias]);
  const parte = (n: number) => (m.total ? Math.round((100 * n) / m.total) : 0);
  return (
    <section>
      <h3>Categorização automática</h3>
      <p>O sistema aprende com {ctx.exemplos.length.toLocaleString('pt-BR')} escolhas já feitas no Auvo e aqui.</p>
      {m.total > 0 && (
        <>
          <p className="fraco">Teste com as {m.total} despesas dos últimos 90 dias, usando só o que se sabia antes de cada uma:</p>
          <ul className="lista">
            <li>Categorizadas sozinhas<strong>{parte(m.certas)}% ({m.certasErradas} de {m.certas} diferentes da sua escolha)</strong></li>
            <li>Com sugestão<strong>{parte(m.sugeridas)}% ({m.sugeridasErradas} de {m.sugeridas} diferentes da sua escolha)</strong></li>
            <li>Sem sugestão<strong>{parte(m.total - m.certas - m.sugeridas)}%</strong></li>
          </ul>
        </>
      )}
      <button className="leve" disabled={ctx.ocupado} onClick={() => void ctx.aprenderDoAuvo()}>Buscar 12 meses do Auvo</button>
      <p className="fraco">Só lê o Auvo. Leva alguns segundos e basta fazer uma vez.</p>
    </section>
  );
}
