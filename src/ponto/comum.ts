import type {Dados,Dia} from './modelo'
import type {SupabaseClient} from '@supabase/supabase-js'
export type Acoes={
 db:SupabaseClient,dados:Dados,salvar:(tipo:string,p:object)=>Promise<void>,anexar:(f:File)=>Promise<string>,
 baixar:(arquivo:string)=>Promise<void>,executar:(fn:()=>Promise<unknown>,ok?:string)=>Promise<void>
}
export const fuso='America/Sao_Paulo'
export const civil=(t:string)=>new Intl.DateTimeFormat('sv-SE',{timeZone:fuso}).format(new Date(t))
export const hora=(t:string)=>new Date(t).toLocaleTimeString('pt-BR',{timeZone:fuso,hourCycle:'h23'})
export const data=(d:string)=>d.slice(0,10).split('-').reverse().join('/')
export const momento=(t:string)=>data(civil(t))+' '+hora(t)
export const duracao=(s:number)=>{
 const a=Math.round(Math.abs(s)),pad=(n:number)=>String(n).padStart(2,'0')
 return (s<0?'−':'')+pad(Math.floor(a/3600))+':'+pad(Math.floor(a/60)%60)+(a%60?':'+pad(a%60):'')
}
export const nome=(d:Dados,id:string)=>d.pessoas.find(p=>p.id===id)?.nome??'Usuário histórico'
export const campos=['previsto','trabalhado','normal','extra','atraso','antecipada','falta','intervalo','noturno','reduzida','banco'] as const
export const titulos=['Previstas','Trabalhadas','Normais','Extras','Atraso','Saída antecipada','Falta','Pausa','Noturnas','Noturnas reduzidas','Banco']
export const somar=(dias:Dia[],campo:typeof campos[number])=>dias.reduce((v,d)=>v+d[campo],0)
export const ultimoDia=(mes:string)=>new Date(Date.UTC(+mes.slice(0,4),+mes.slice(5),0)).toISOString().slice(0,10)
export const msg=(e:unknown)=>e instanceof Error?e.message:'Falha ao processar. Atualize e confira antes de repetir.'
export function download(blob:Blob,arquivo:string){
 const a=document.createElement('a'),url=URL.createObjectURL(blob)
 a.href=url;a.download=arquivo;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
