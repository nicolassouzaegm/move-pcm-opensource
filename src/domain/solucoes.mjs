// Busca no que já foi atendido: falha, serviço e peças por modelo. Só devolve o que está escrito nos registros.
const normal=v=>String(v??'').normalize('NFD').replace(/\p{Mn}/gu,'').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').trim();

/** Modelos como estão no cadastro, sem repetir por acento, caixa ou espaço. */
export function modelos(equipamentos){
 const mapa=new Map();
 for(const e of equipamentos){const k=normal(e.manufacturer_model);if(k&&!mapa.has(k))mapa.set(k,e.manufacturer_model.trim())}
 return [...mapa].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')).map(([chave,nome])=>({chave,nome}));
}

/** Sem termo nem modelo não lista nada. Todas as palavras precisam aparecer; registro sem texto não é solução. */
export function buscar(registros,equipamentos,{termo='',modelo=''}){
 const palavras=normal(termo).split(' ').filter(Boolean);
 if(!palavras.length&&!modelo)return [];
 const doModelo=new Set(equipamentos.filter(e=>normal(e.manufacturer_model)===modelo).map(e=>e.id));
 return registros.filter(r=>{
  if(modelo&&!r.equipamentos.some(id=>doModelo.has(id)))return false;
  const texto=normal([r.falha,r.servico,r.pecas,r.necessarias,r.pendencia].filter(Boolean).join(' '));
  return texto!==''&&palavras.every(p=>texto.includes(p));
 }).sort((a,b)=>b.data.localeCompare(a.data)||a.id.localeCompare(b.id));
}
