// APR e permissão de trabalho: nenhum perigo, medida ou condição vem pronto. Só sai o que a pessoa escreveu.
import {dataBr} from './inspecao.mjs';

export const AVISO='Sem numeração. Vale somente depois de conferida no local e assinada por todos.';
const t=v=>String(v??'').trim();
export const linhas=v=>t(v).split(/\r?\n/).map(t).filter(Boolean);
export const equipe=(m,pessoas)=>[...pessoas.filter(p=>m.pessoas.includes(p.id)).map(p=>p.name),...linhas(m.outros)];
const hora=v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v??'');

/** O que impede gerar o documento. Lista vazia = pode gerar. */
export function problemas(m,pessoas){
 const out=[];
 for(const [k,nome] of [['local','Informe o cliente ou local.'],['atividade','Informe a atividade.'],['responsavel','Informe o responsável pela atividade.']])if(!t(m[k]))out.push(nome);
 if(!dataBr(m.data))out.push('Informe a data.');
 if(!equipe(m,pessoas).length)out.push('Informe quem vai executar.');
 if(!m.etapas.length)out.push('Inclua ao menos uma etapa.');
 m.etapas.forEach((e,i)=>{
  if(!t(e.etapa)||!t(e.perigo)||!t(e.medidas))out.push('Etapa '+(i+1)+': descreva a etapa, o perigo e a medida de controle.');
 });
 if(m.permissao){
  if(!hora(m.inicio)||!hora(m.fim)||m.fim<=m.inicio)out.push('Permissão: informe início e fim no mesmo dia, com o fim depois do início.');
  if(!t(m.tipo))out.push('Permissão: informe o tipo de trabalho.');
  if(!t(m.autorizador))out.push('Permissão: informe quem autoriza.');
  if(!linhas(m.condicoes).length)out.push('Permissão: escreva as condições a conferir antes de começar.');
 }
 return out;
}

/** Quem da equipe selecionada tem registro vencido ou nenhum treinamento lançado. Fica só na tela. */
export function alertasEquipe(ids,registros,pessoas){
 return pessoas.filter(p=>ids.includes(p.id)).flatMap(p=>{
  const dele=registros.filter(r=>r.profile_id===p.id&&!r.voided_at);
  const vencidos=dele.filter(r=>r.situacao==='vencido').length;
  const avisos=[...(vencidos?[vencidos+' registro(s) vencido(s)']:[]),...(dele.some(r=>r.kind==='treinamento')?[]:['nenhum treinamento lançado'])];
  return avisos.length?[p.name+': '+avisos.join(' e ')+'.']:[];
 });
}

/** Estrutura que o PDF desenha. */
export function documento(m,pessoas){
 return {
  titulo:m.permissao?'Análise preliminar de risco e permissão de trabalho':'Análise preliminar de risco',
  dados:[['Cliente ou local',t(m.local)],['Atividade',t(m.atividade)],['Data',dataBr(m.data)],['Responsável pela atividade',t(m.responsavel)],['Emergência',t(m.emergencia)]].filter(([,v])=>v),
  etapas:m.etapas.map((e,i)=>[String(i+1),t(e.etapa),t(e.perigo),t(e.medidas)]),
  permissao:m.permissao?{dados:[['Tipo de trabalho',t(m.tipo)],['Validade',dataBr(m.data)+', das '+m.inicio+' às '+m.fim],['Autorizado por',t(m.autorizador)]],condicoes:linhas(m.condicoes)}:null,
  equipe:equipe(m,pessoas),
 };
}
