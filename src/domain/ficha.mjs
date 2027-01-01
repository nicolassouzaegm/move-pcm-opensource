// Ficha individual de entrega de EPI: uma linha por entrega, cada uma com a assinatura do próprio recebimento.
// Nunca se aproveita a assinatura de uma entrega em outra; sem imagem, a linha fica pendente.

export const TITULO='FICHA INDIVIDUAL DE ENTREGA DE EPI';
export const TERMO_TITULO='TERMO DE RECEBIMENTO E RESPONSABILIDADE DE EPI';
export const TERMO=[
 'Declaro ter recebido gratuitamente os Equipamentos de Proteção Individual (EPIs) relacionados nesta ficha, conforme os registros individuais de entrega e respectivas assinaturas.',
 'Comprometo-me a utilizar os equipamentos exclusivamente para as finalidades a que se destinam, observar as orientações de uso, responsabilizar-me pela guarda e conservação, bem como comunicar imediatamente à empresa qualquer dano, extravio ou alteração que os torne impróprios para utilização, em conformidade com as disposições da NR-06.',
];
export const PENDENTE='Pendente de assinatura';

const diaBrasilia=ts=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo'}).format(new Date(ts));
const br=d=>d.split('-').reverse().join('/');
const iso=ts=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date(ts));
const imagem=s=>typeof s==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(s)?s:null;

/** Nome do EPI com o que o identifica: descrição, tamanho, quantidade e unidade. */
export const descricaoEpi=p=>[p.item,p.description,p.size&&'Tam. '+p.size,p.quantity>1&&'Qtd. '+p.quantity,p.unit_code].filter(Boolean).join(' · ');

/**
 * @param registros lançamentos de segurança da pessoa (só os de EPI contam);
 * @param pedidos solicitações de EPI da pessoa, com a assinatura de cada recebimento.
 */
export function linhasEpi(registros,pedidos){
 const porId=new Map(registros.map(r=>[r.id,r]));
 const usados=new Set(),linhas=[];
 for(const p of pedidos){
  if(p.status!=='delivered'&&p.status!=='received')continue;
  if(p.safety_record_id!=null){usados.add(p.safety_record_id);if(porId.get(p.safety_record_id)?.voided_at)continue}
  linhas.push({ordem:(p.delivery_date||iso(p.delivered_at))+'|'+p.id,data:p.delivery_date?br(p.delivery_date):diaBrasilia(p.delivered_at),descricao:descricaoEpi(p),ca:p.ca||'—',
   assinatura:p.status==='received'?imagem(p.signature_png):null});
 }
 // Entregas lançadas à mão pela gestão, sem pedido no aplicativo: não há imagem de assinatura.
 for(const r of registros){
  if(r.kind!=='epi'||r.voided_at||usados.has(r.id))continue;
  linhas.push({ordem:r.issued_on+'|r'+r.id,data:br(r.issued_on),descricao:r.title,ca:r.reference||'—',assinatura:null});
 }
 return linhas.sort((a,b)=>a.ordem.localeCompare(b.ordem,'pt-BR',{numeric:true})).map(({ordem,...l})=>l);
}

const verde='#006835',cinza='#5c6a60',linha='#9aa89f';
// A4 retrato, margens de 36 pt. Colunas: 18% | 37% | 15% | 30%, descontados os recuos e as linhas.
const LARGURA=595.28-72,RECUO=5,util=LARGURA-4*2*RECUO-5*.5;
export const COLUNAS=[.18,.37,.15,.30].map(p=>util*p);

export function definicaoFichaEpi(pessoa,linhas,logo,empresa){
 const campo=(rotulo,valor)=>({text:[{text:rotulo+': ',color:cinza},valor]});
 const assinatura=l=>l.assinatura
  ?{image:l.assinatura,fit:[COLUNAS[3],34],alignment:'center'}
  :{text:PENDENTE,color:cinza,italics:true,alignment:'center',margin:[0,4,0,4]};
 return {
  pageSize:'A4',pageMargins:[36,34,36,40],
  info:{title:TITULO+' — '+pessoa.name},
  defaultStyle:{font:'Barlow',fontSize:9.5,lineHeight:1.1},
  footer:(pagina,total)=>({text:pessoa.name+' · Página '+pagina+' de '+total,alignment:'right',fontSize:8,color:cinza,margin:[36,12,36,0]}),
  content:[
   {columns:[{svg:logo,width:104},{stack:[{text:empresa.name,bold:true},{text:'CNPJ '+empresa.cnpj,color:cinza}],alignment:'right'}],columnGap:12},
   {canvas:[{type:'line',x1:0,y1:0,x2:LARGURA,y2:0,lineWidth:1.5,lineColor:verde}],margin:[0,8,0,8]},
   {text:TITULO,fontSize:15,bold:true,alignment:'center',margin:[0,0,0,8]},
   {text:TERMO_TITULO,bold:true,fontSize:9.5,margin:[0,0,0,3]},
   ...TERMO.map(t=>({text:t,alignment:'justify',fontSize:9,margin:[0,0,0,3]})),
   {margin:[0,6,0,10],table:{widths:['*','*'],body:[
    [campo('Razão social',empresa.name),campo('CNPJ',empresa.cnpj)],
    [campo('Colaborador',pessoa.name),campo('Função',pessoa.job_title?.trim()||'Não cadastrada')],
    [{...campo('CPF / matrícula','Não cadastrado'),colSpan:2},{}],
   ]},layout:{hLineWidth:()=>.5,vLineWidth:()=>0,hLineColor:()=>linha,paddingLeft:()=>2,paddingRight:()=>2,paddingTop:()=>3,paddingBottom:()=>3}},
   {table:{headerRows:1,dontBreakRows:true,widths:COLUNAS,body:[
     ['Data de entrega','Descrição','CA','Assinatura'].map(text=>({text,bold:true,color:'#fff',fillColor:verde,alignment:'center'})),
     ...linhas.map(l=>[{text:l.data,alignment:'center',margin:[0,4,0,4]},{text:l.descricao,margin:[0,4,0,4]},{text:l.ca,alignment:'center',margin:[0,4,0,4]},assinatura(l)]),
    ]},
    layout:{hLineWidth:()=>.5,vLineWidth:()=>.5,hLineColor:()=>linha,vLineColor:()=>linha,paddingLeft:()=>RECUO,paddingRight:()=>RECUO,paddingTop:()=>3,paddingBottom:()=>3}},
  ],
 };
}

export const TITULO_DEVOLUCOES='RELATÓRIO DE DEVOLUÇÕES DE EPI';
/** Relatório próprio das devoluções: não altera a ficha de entrega. Cada linha vem do registro da devolução e da entrega de origem. */
export function linhasDevolucao(devolucoes,pedidos,nomes,condicoes,destinos){
 const porId=new Map(pedidos.map(p=>[p.id,p]));
 return [...devolucoes].sort((a,b)=>a.requested_at.localeCompare(b.requested_at)).map(d=>{
  const p=porId.get(d.request_id)??{item:'Equipamento'};
  const quem=nomes.get(d.resolved_by)??'Gestão',quando=d.resolved_at?diaBrasilia(d.resolved_at):'';
  return {data:diaBrasilia(d.requested_at),
   equipamento:descricaoEpi({...p,quantity:1})+(p.ca?' · CA '+p.ca:''),
   quantidade:d.status==='confirmed'?String(d.received_quantity):String(d.quantity),
   condicao:d.by_manager?condicoes[d.condition]:condicoes[d.condition]+(d.found_condition?' / constatada: '+condicoes[d.found_condition]:''),
   situacao:d.by_manager?(d.condition==='perda'?'Perda registrada':'Devolução registrada')+' pela gestão em '+quando+' por '+quem+' · '+destinos[d.destination]+': '+d.reason
    :d.status==='pending'?'Aguardando confirmação':d.status==='confirmed'?'Confirmada em '+quando+' por '+quem+' · '+destinos[d.destination]:(d.status==='refused'?'Recusada':'Divergência')+' em '+quando+' por '+quem+': '+d.justification};
 });
}
export function definicaoRelatorioDevolucoes(pessoa,linhas,logo,empresa){
 return {
  pageSize:'A4',pageMargins:[36,34,36,40],info:{title:TITULO_DEVOLUCOES+' — '+pessoa.name},
  defaultStyle:{font:'Barlow',fontSize:9,lineHeight:1.1},
  footer:(pagina,total)=>({text:pessoa.name+' · Página '+pagina+' de '+total,alignment:'right',fontSize:8,color:cinza,margin:[36,12,36,0]}),
  content:[
   {columns:[{svg:logo,width:104},{stack:[{text:empresa.name,bold:true},{text:'CNPJ '+empresa.cnpj,color:cinza}],alignment:'right'}],columnGap:12},
   {canvas:[{type:'line',x1:0,y1:0,x2:LARGURA,y2:0,lineWidth:1.5,lineColor:verde}],margin:[0,8,0,8]},
   {text:TITULO_DEVOLUCOES,fontSize:14,bold:true,alignment:'center',margin:[0,0,0,6]},
   {text:'Colaborador: '+pessoa.name,margin:[0,0,0,8]},
   {table:{headerRows:1,dontBreakRows:true,widths:[52,'*',26,90,140],body:[
     ['Pedido em','Equipamento','Qtd.','Condição','Situação'].map(text=>({text,bold:true,color:'#fff',fillColor:verde})),
     ...linhas.map(l=>[l.data,l.equipamento,l.quantidade,l.condicao,l.situacao]),
    ]},layout:{hLineWidth:()=>.5,vLineWidth:()=>.5,hLineColor:()=>linha,vLineColor:()=>linha}},
  ],
 };
}
