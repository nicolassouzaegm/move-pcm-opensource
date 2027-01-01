const skip=new Set(['de','da','do','das','dos','e','a','o']);
// "RST 01 EMPREENDIMENTOS IMOBILIARIOS SPE LTDA" vira "RST Empreendimentos": só os dois primeiros nomes, sem números nem "de/da".
// A mesma regra está em public/propostas/index.html; tests/nome-arquivo.test.mjs confere que as duas dão o mesmo resultado.
/** @param {string} client */
export function clientShortName(client){
 const words=String(client??'').replace(/\[[^\]]*\]/g,' ').split(/[^\p{L}\p{N}&.'-]+/u).map(w=>w.replace(/^[.'-]+|[.'-]+$/g,'')).filter(w=>/\p{L}/u.test(w)&&!skip.has(w.toLowerCase()));
 return words.slice(0,2).map(w=>w===w.toUpperCase()&&/[AEIOUÀ-Ú]/.test(w)&&w.length>2?w[0]+w.slice(1).toLowerCase():w).join(' ')||'Cliente';
}
/** @param {string} kind @param {string} client @param {string} number */
export function documentName(kind,client,number){
 return [kind,clientShortName(client),String(number??'').replace(/[^\p{L}\p{N} .+-]+/gu,'-').replace(/^-+|-+$/g,'')].filter(Boolean).join(' - ');
}
// Número curto da OS: o da tarefa integrada; sem tarefa, o começo da identificação do atendimento.
/** @param {string} id @param {string|number|null} [task] */
export const orderNumber=(id,task)=>task?String(task):id.slice(0,8).toUpperCase();
