/** Aceita AAAA-MM-DD (com ou sem hora) e DD/MM/AAAA. Devolve AAAA-MM-DD ou erro. */
export function lerData(texto: string): string {
  const t = texto.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(t);
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  const [a, m, d] = iso ? [iso[1], iso[2], iso[3]] : br ? [br[3], br[2], br[1]] : ['', '', ''];
  const data = `${a}-${m}-${d}`;
  const conferida = new Date(`${data}T00:00:00Z`);
  if (!a || Number.isNaN(conferida.getTime()) || conferida.toISOString().slice(0, 10) !== data) {
    throw new Error(`Data inválida: ${texto}`);
  }
  return data;
}

export const formatarData = (iso: string) => iso.split('-').reverse().join('/');

export function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export const diasEntre = (inicio: string, fim: string) =>
  Math.round((Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / 86_400_000);

/** O dia de hoje no Brasil, independentemente do fuso do servidor. */
export const hojeEmBrasilia = (agora = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora);
