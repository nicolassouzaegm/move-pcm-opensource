// Leitura tolerante de planos de manutenção vindos de planilha, CSV ou células coladas.
export const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const text=v=>String(v??'').replace(/\s+/g,' ').trim();
const NAMES={diaria:1,diario:1,semanal:1,quinzenal:1,mensal:1,bimestral:2,trimestral:3,quadrimestral:4,semestral:6,anual:12,bienal:24};
const SHORT={d:'diario',s:'semanal',q:'quinzenal',m:'mensal',bm:'bimestral',t:'trimestral',sm:'semestral',a:'anual'};
export function frequency(value){
 const key=norm(value).replace(/[().]/g,'');
 if(!key)return {months:1,warning:'Sem frequência na planilha: ficou mensal'};
 const word=Object.keys(NAMES).find(n=>key.includes(n))??SHORT[key];
 if(word)return {months:NAMES[word],warning:['diaria','diario','semanal','quinzenal'].includes(word)?'Menor que 1 mês: ficou mensal':''};
 const m=key.match(/^(?:a cada )?(\d{1,3}) ?(m|mes|meses)?$/);
 if(m&&+m[1]>=1&&+m[1]<=120)return {months:+m[1],warning:''};
 const y=key.match(/^(?:a cada )?(\d{1,2}) ?anos?$/);
 if(y&&+y[1]>=1&&+y[1]<=10)return {months:+y[1]*12,warning:''};
 return {months:1,warning:'Frequência "'+text(value)+'" não reconhecida: ficou mensal'};
}
const HEADS={
 description:[/atividade/,/descri[cç]/,/verifica[cç]/,/^acao|\/ ?acao/,/servico/,/tarefa/,/procedimento/,/^inspecao$/,/o que (fazer|verificar)/],
 frequency:[/frequenc/,/periodic/,/^periodo$/,/intervalo/],
 subsystem:[/subsistema/,/^sistema/,/^grupo/,/categoria/,/componente/,/conjunto/,/^secao/],
 criteria:[/criterio/,/aceitacao/,/^metodo/,/parametro/,/observac/],
 code:[/^item$/,/^itens$/,/^cod/,/^n[ºo°.]{0,2}$/,/^numero/,/^#$/,/^id$/]
};
const PERIOD=/^(diari[oa]|semanal|quinzenal|mensal|bimestral|trimestral|quadrimestral|semestral|anual|bienal)$/;
function header(cells){
 const c=cells.map(norm),cols={},used=new Set();
 for(const key of ['frequency','subsystem','criteria','description','code']){
  const i=c.findIndex((x,n)=>!used.has(n)&&x&&x.length<=45&&HEADS[key].some(r=>r.test(x)));
  if(i>=0){cols[key]=i;used.add(i)}
 }
 const marks=c.map((x,i)=>PERIOD.test(x)?i:-1).filter(i=>i>=0);
 // "Item" sozinho costuma ser a própria atividade.
 if(cols.description===undefined&&cols.code!==undefined&&(cols.frequency!==undefined||marks.length||cols.subsystem!==undefined)){cols.description=cols.code;delete cols.code}
 if(cols.description===undefined)return null;
 const exact=HEADS.description.some(r=>r.test(c[cols.description]))&&c[cols.description].length<=25;
 if(Object.keys(cols).length<2&&!marks.length&&!exact)return null;
 return {cols,marks:marks.map(i=>({i,months:NAMES[c[i]]}))};
}
export function parsePlan(input){
 const rows=input.map(r=>r.map(text));
 let start=0,found=null;
 for(let i=0;i<Math.min(rows.length,40)&&!found;i++){const h=header(rows[i]);if(h){found=h;start=i+1}}
 let cols=found?.cols,marks=found?.marks??[];
 if(!found){
  // Sem cabeçalho: a coluna com os textos mais longos é a atividade.
  const width=Math.max(0,...rows.map(r=>r.length));
  const size=Array.from({length:width},(_,c)=>rows.reduce((n,r)=>n+(r[c]?.length??0),0));
  if(!width||!Math.max(...size))return {items:[],hasHeader:false,columns:[]};
  cols={description:size.indexOf(Math.max(...size))};
  const freq=Array.from({length:width},(_,c)=>c).find(c=>c!==cols.description&&rows.filter(r=>r[c]).length&&rows.filter(r=>r[c]).every(r=>!frequency(r[c]).warning));
  if(freq!==undefined)cols.frequency=freq;
 }
 const get=(r,k)=>cols[k]===undefined?'':r[cols[k]]??'';
 const items=[];let section='',lastSub='',heading='';
 for(const r of rows.slice(start)){
  const filled=r.map((v,i)=>v?i:-1).filter(i=>i>=0);
  if(!filled.length)continue;
  if(found&&header(r))continue;
  if(found&&filled.length===1&&(Object.keys(cols).length>1||marks.length)){
   const only=r[filled[0]];
   if(filled[0]!==cols.description||(only===only.toUpperCase()&&/[A-ZÀ-Ü]/.test(only))){section=only;lastSub='';continue}
  }
  const description=get(r,'description');
  if(!description)continue;
  let sub=get(r,'subsystem');
  if(sub)lastSub=sub;else sub=lastSub||section;
  let freq;
  const marked=marks.filter(m=>r[m.i]&&!/^(-|nao|n)$/.test(norm(r[m.i])));
  if(cols.frequency!==undefined)freq=frequency(get(r,'frequency')||heading);
  else if(marked.length)freq={months:Math.min(...marked.map(m=>m.months)),warning:''};
  else freq=frequency('');
  items.push({code:get(r,'code'),subsystem:sub,description,interval_months:freq.months,acceptance_criteria:get(r,'criteria'),warning:freq.warning});
 }
 const seen=new Set();let next=1;
 for(const item of items){
  if(!item.code||seen.has(item.code)){while(seen.has(String(next))||items.some(x=>x.code===String(next)))next++;item.code=String(next)}
  seen.add(item.code);
 }
 items.sort((a,b)=>byCode(a.code,b.code));
 const label={code:'Item',subsystem:'Subsistema',description:'Atividade',frequency:'Frequência',criteria:'Critério'};
 return {items,hasHeader:!!found,columns:[...Object.keys(cols).map(k=>label[k]),...(marks.length?['Colunas de periodicidade']:[])]};
}
export function parseDelimited(source){
 const s=String(source).replace(/^\uFEFF/,'');
 const first=s.split(/\r?\n/).slice(0,10).join('\n');
 const sep=first.includes('\t')?'\t':(first.split(';').length>=first.split(',').length?';':',');
 // Lista simples colada (uma atividade por linha): não quebrar nas vírgulas.
 const lines=s.split(/\r?\n/).filter(l=>l.trim());
 if(sep!=='\t'&&lines.filter(l=>l.includes(sep)).length<lines.length*0.8)return lines.map(l=>[l]);
 const rows=[[]];let cell='',quoted=false;
 for(let i=0;i<s.length;i++){
  const c=s[i];
  if(quoted){if(c==='"'){if(s[i+1]==='"'){cell+='"';i++}else quoted=false}else cell+=c}
  else if(c==='"'&&!cell)quoted=true;
  else if(c===sep){rows.at(-1).push(cell);cell=''}
  else if(c==='\n'){rows.at(-1).push(cell);cell='';rows.push([])}
  else if(c!=='\r')cell+=c;
 }
 rows.at(-1).push(cell);
 return rows;
}
// Ordem numérica: 1, 2, 3 … 10, 11 (e 2.1 antes de 2.10).
export const byCode=(a,b)=>String(a??'').localeCompare(String(b??''),'pt-BR',{numeric:true});
