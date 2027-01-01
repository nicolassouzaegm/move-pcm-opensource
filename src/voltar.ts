import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {criarVoltar,type Voltar} from './domain/voltar.mjs';

let unico:Voltar|undefined;
function aviso(texto:string){
 const p=document.createElement('p');p.className='mv-aviso-sair';p.setAttribute('role','status');p.textContent=texto;
 document.body.append(p);setTimeout(()=>p.remove(),2000);
}
// A lista chega depois da tela: tenta de novo até a página ter altura para a posição guardada.
function rolar(y:number,vezes=20){requestAnimationFrame(()=>{window.scrollTo(0,y);if(vezes&&Math.abs(window.scrollY-y)>2)setTimeout(()=>rolar(y,vezes-1),100)})}
// Formulários da tela (fora de janelas e filtros, que se protegem sozinhos) já mexidos e não enviados.
const sujos=new Set<HTMLFormElement>();
function vigiar(){
 const formDe=(alvo:EventTarget|null)=>alvo instanceof Element&&!alvo.closest('.mv-filtros,[role=dialog],dialog,input[type=search]')?alvo.closest('form'):null;
 document.addEventListener('input',e=>{const f=formDe(e.target);if(f)sujos.add(f)},true);
 document.addEventListener('submit',e=>{sujos.delete(e.target as HTMLFormElement)},true);
 document.addEventListener('reset',e=>{sujos.delete(e.target as HTMLFormElement)},true);
}
function podeSair(){
 for(const f of sujos)if(!f.isConnected)sujos.delete(f);
 if(!sujos.size)return true;
 if(!window.confirm('Há informações não salvas nesta tela. Sair mesmo assim?'))return false;
 sujos.clear();return true;
}
export const voltar=()=>{
 if(unico)return unico;
 history.scrollRestoration='manual';
 vigiar();
 return unico=criarVoltar(window,f=>queueMicrotask(f),aviso,rolar,podeSair);
};

/** Há tela anterior dentro do app? Para o botão de voltar da barra de cima. */
export const useTemAnterior=()=>useSyncExternalStore(f=>voltar().assinar(f),()=>voltar().temAnterior());

/** useState que acompanha o histórico: 'tela' cria entrada (voltar desfaz); 'guardar' só é lembrado; sem id, é um useState comum. */
export function useNoHistorico<T>(id:string|null,inicial:T,modo:'tela'|'guardar'='guardar'){
 const [valor,setValor]=useState<T>(()=>{const v=id===null?undefined:voltar().ler(id);return v===undefined?inicial:v as T});
 useEffect(()=>{if(id!==null)return voltar().ouvir(id,setValor)},[id]);
 useEffect(()=>{if(id!==null)voltar()[modo](id,valor)},[id,modo,valor]);
 return [valor,setValor] as const;
}

/** Enquanto `aberta`, o voltar chama `fechar` em vez de sair da tela. `fechar` devolve false para ficar. */
export function useCamada(aberta:boolean,fechar:()=>boolean|void){
 const atual=useRef(fechar);atual.current=fechar;
 useEffect(()=>{if(!aberta)return;return voltar().camada(()=>atual.current())},[aberta]);
}
