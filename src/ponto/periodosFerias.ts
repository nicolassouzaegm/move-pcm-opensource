import {somarDias} from '../domain/calendario.mjs';
import type {Dados} from './modelo.ts';
import {jornada} from './motor.ts';

export const tiposDeAusencia=['Atestado médico','Licença','Falta justificada','Falta injustificada','Afastamento previdenciário','Folga compensatória'];
export const deSaude=(tipo:string)=>/atestado|m[eé]dic|previdenci|sa[uú]de/i.test(tipo);
export const deFerias=(tipo:string)=>/^f[eé]rias$/i.test(tipo.trim());

// Projeção civil para conferência. A admissão sozinha não confirma direitos, saldo ou interrupções.
export function ciclosFerias(admissao:string,hoje:string){
  const marcos:{inicio:string,fim:string,conceder:string,limite:string,estado:string}[]=[];
  if(!admissao||admissao>hoje||!Number.isFinite(Date.parse(admissao)))return marcos;
  const aniversario=(n:number)=>{
    const d=new Date(admissao+'T00:00:00Z');
    d.setUTCFullYear(d.getUTCFullYear()+n);
    return d.toISOString().slice(0,10);
  };
  for(let n=0;aniversario(n)<=hoje;n++){
    const inicio=aniversario(n),conceder=aniversario(n+1),fim=somarDias(conceder,-1),limite=somarDias(aniversario(n+2),-1);
    const estado=hoje>limite?'Prazo passado · conferir histórico':hoje>=conceder
      ?somarDias(hoje,60)>=limite?'Concessão termina em até 60 dias':'Em período concessivo'
      :somarDias(hoje,60)>=fim?'Aquisição termina em até 60 dias':'Em aquisição';
    marcos.unshift({inicio,fim,conceder,limite,estado});
  }
  return marcos;
}

export function avisosFerias(dados:Dados,perfil:string,inicio:string,fim:string){
  const avisos:string[]=[];
  if(!inicio||!fim||fim<inicio)return avisos;
  const dias=Math.round((Date.parse(fim)-Date.parse(inicio))/86400000)+1;
  if(dias<5)avisos.push('Confira a duração mínima das frações de férias prevista na CLT.');
  if([1,2].some(n=>dados.feriados.some(f=>f.data===somarDias(inicio,n))))
    avisos.push('O início está nos dois dias anteriores a feriado. Revise a data conforme o art. 134, § 3º da CLT.');
  const folga=[1,2].some(n=>{
    const d=somarDias(inicio,n);
    return !jornada(dados,perfil,d).semana[new Date(d).getUTCDay()];
  });
  if(folga)avisos.push('Há folga prevista nos dois dias seguintes ao início. Confira qual dia corresponde ao repouso semanal remunerado.');
  return avisos;
}
