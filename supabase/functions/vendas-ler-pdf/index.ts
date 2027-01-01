import { getDocumentProxy } from 'npm:unpdf@2.2.3';

// Extrai o texto de um PDF enviado pela tela de Propostas. Não usa IA e não guarda o arquivo.
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_PAGINAS = 50;
const MAX_TEXTO = 100_000;
const ORIGENS = new Set(['http://localhost:5173','https://app.example.com', 'https://preview.example.com', 'https://pcm.example.com']);

class Recusa extends Error {
  constructor(mensagem: string, readonly status: number) { super(mensagem); }
}

/** Vale o acesso de quem chama: o banco responde se é gestor ativo. */
async function gestor(req: Request) {
  const autorizacao = req.headers.get('authorization');
  if (!autorizacao) return false;
  const r = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/vendas_tenho_acesso', {
    method: 'POST', headers: { apikey: Deno.env.get('SUPABASE_ANON_KEY')!, authorization: autorizacao, 'content-type': 'application/json' }, body: '{}',
  });
  return r.ok && (await r.json()) === true;
}

async function receber(req: Request) {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Recusa('PDF acima de 8 MB. Divida o arquivo.', 413);
  const partes: Uint8Array[] = [];
  let total = 0;
  for await (const parte of req.body ?? []) {
    total += parte.byteLength;
    if (total > MAX_BYTES) throw new Recusa('PDF acima de 8 MB. Divida o arquivo.', 413);
    partes.push(parte);
  }
  const bytes = new Uint8Array(await new Blob(partes).arrayBuffer());
  if (!new TextDecoder().decode(bytes.subarray(0, 1024)).includes('%PDF-')) throw new Recusa('O arquivo não é um PDF.', 400);
  return bytes;
}

async function lerPdf(bytes: Uint8Array) {
  const pdf = await getDocumentProxy(bytes, { isEvalSupported: false, disableFontFace: true, useSystemFonts: false, maxImageSize: 1_000_000, stopAtErrors: true })
    .catch(() => { throw new Recusa('Não foi possível ler o PDF. Confira se ele abre normalmente e não tem senha.', 422); });
  try {
    if (pdf.numPages > MAX_PAGINAS) throw new Recusa('PDF acima de 50 páginas. Divida o arquivo.', 413);
    const pages: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const pagina = await pdf.getPage(n);
      const { items } = await pagina.getTextContent();
      pages.push(items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : ' ') : '')).join('').replace(/[ \t]+\n/g, '\n').trim());
      pagina.cleanup();
      if (pages.reduce((t, p) => t + p.length, 0) > MAX_TEXTO) throw new Recusa('PDF com texto muito extenso. Divida o arquivo.', 413);
    }
    if (pages.every((p) => !p)) throw new Recusa('Este PDF é só imagem: não há texto para copiar.', 422);
    return pages;
  } finally { await pdf.destroy().catch(() => {}); }
}

Deno.serve(async (req) => {
  const origem = req.headers.get('origin') ?? '';
  const headers = { 'Content-Type': 'application/json', Vary: 'Origin', ...(ORIGENS.has(origem) && { 'Access-Control-Allow-Origin': origem, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST' }) };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  try {
    if (req.method !== 'POST') throw new Recusa('Método não permitido.', 405);
    if (!(await gestor(req))) throw new Recusa('Acesso restrito a gestores.', 403);
    return new Response(JSON.stringify({ sucesso: true, pages: await lerPdf(await receber(req)) }), { headers });
  } catch (e) {
    if (!(e instanceof Recusa)) console.error(e);
    return new Response(JSON.stringify({ sucesso: false, erro: e instanceof Recusa ? e.message : 'Não foi possível ler o PDF.' }), { status: e instanceof Recusa ? e.status : 422, headers });
  }
});
