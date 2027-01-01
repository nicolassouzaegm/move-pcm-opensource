/** Texto de um PDF, lido no próprio aparelho: o arquivo não é enviado a lugar nenhum. Carregado só quando usado. */
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = worker;

export async function textoDoPdf(arquivo: File): Promise<string> {
  const tarefa = getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), isEvalSupported: false });
  try {
    const pdf = await tarefa.promise;
    let texto = '';
    for (let n = 1; n <= Math.min(pdf.numPages, 10); n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      texto += items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : ' ') : '')).join('') + '\n';
    }
    return texto;
  } finally { await tarefa.destroy(); }
}

/** Linhas como aparecem na página (mesma altura, da esquerda para a direita), sem o texto girado. */
export async function linhasDoPdf(arquivo: File, maximo = 60): Promise<string[]> {
  const tarefa = getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), isEvalSupported: false });
  try {
    const pdf = await tarefa.promise;
    if (pdf.numPages > maximo) throw new Error('páginas demais');
    const linhas: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      const alturas: { y: number; partes: { x: number; texto: string }[] }[] = [];
      for (const i of items) {
        if (!('str' in i) || !i.str.trim() || i.transform[1] !== 0) continue;
        const y = i.transform[5] as number;
        let linha = alturas.find((a) => Math.abs(a.y - y) < 3);
        if (!linha) alturas.push((linha = { y, partes: [] }));
        linha.partes.push({ x: i.transform[4] as number, texto: i.str.trim().replace(/\s+/g, ' ') });
      }
      for (const a of alturas.sort((p, q) => q.y - p.y)) linhas.push(a.partes.sort((p, q) => p.x - q.x).map((p) => p.texto).join(' '));
    }
    return linhas;
  } finally { await tarefa.destroy(); }
}
