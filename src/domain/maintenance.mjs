// Funções puras: competência civil, sem dependência do relógio do dispositivo.
function monthIndex(s){if(typeof s!=="string"||!/^\d{4}-(0[1-9]|1[0-2])$/.test(s))throw new Error("Competência inválida: use AAAA-MM");const [y,m]=s.split("-").map(Number);return y*12+m-1}

function monthString(n){return String(Math.floor(n/12)).padStart(4,"0")+"-"+String(n%12+1).padStart(2,"0")}

function nextCompetence(date){if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error("Data inválida");const d=new Date(date+"T00:00:00Z");if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)throw new Error("Data inválida");return monthString(monthIndex(date.slice(0,7))+1)}

function scheduledItems(start,competence,items){const cycleMonth=monthIndex(competence)-monthIndex(start)+1;if(cycleMonth<1)return [];const seen=new Set();return items.filter(item=>{if(typeof item.id!=="string"||!item.id||seen.has(item.id))throw new Error("Identificador inválido ou duplicado");seen.add(item.id);if(!Number.isInteger(item.intervalMonths)||item.intervalMonths<1)throw new Error("Periodicidade inválida");return cycleMonth%item.intervalMonths===0})}

function checklist(start,competence,items,openOccurrences){const now=monthIndex(competence),first=monthIndex(start);if(now<first)return [];const due=new Set(scheduledItems(start,competence,items).map(i=>i.id));const pending=new Map();const ids=new Set(items.map(i=>i.id));for(const o of openOccurrences){const n=monthIndex(o.competence);if(n<first||n>=now||!ids.has(o.itemId))continue;if(!pending.has(o.itemId))pending.set(o.itemId,new Set());pending.get(o.itemId).add(o.competence)}return items.filter(i=>due.has(i.id)||pending.has(i.id)).map(i=>({...i,dueThisMonth:due.has(i.id),overdueCompetences:[...(pending.get(i.id)||[])].sort()}))}

export { nextCompetence, scheduledItems, checklist };
