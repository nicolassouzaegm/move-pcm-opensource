import {createContext,use,useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {IconeMenu,IconeBarras} from './Icones.tsx';
import {BotaoSair,BotaoVoltar} from './Cantos.tsx';
import {useCamada} from '../voltar.ts';
import './ui.css';

/** Moldura equivalente ao dashboard-01/sidebar-07: menu recolhível, topbar de uma linha e conteúdo. */
type Shell={estreito:boolean;recolhido:boolean;gaveta:boolean;setGaveta:(v:boolean)=>void;alternar:()=>void;expandir:()=>void;espaco:HTMLElement|null;setEspaco:(e:HTMLElement|null)=>void;sair?:()=>void};
const Contexto=createContext<Shell|null>(null);
export function useShell(){const s=use(Contexto);if(!s)throw new Error('useShell só funciona dentro de <AppShell>.');return s}

const CHAVE='move-ui:menu-recolhido';
// O aparelho pode bloquear o armazenamento; aí o menu só não lembra a escolha.
const lerRecolhido=()=>{try{return localStorage.getItem(CHAVE)==='1'}catch{return false}};
const gravarRecolhido=(v:boolean)=>{try{localStorage.setItem(CHAVE,v?'1':'0')}catch{/* sem armazenamento */}};
const consulta=()=>matchMedia('(max-width:720px)');
const ouvirLargura=(avisar:()=>void)=>{const m=consulta();m.addEventListener('change',avisar);return()=>m.removeEventListener('change',avisar)};

/** `legado` põe as classes antigas na raiz (ex.: "manager") para as telas ainda não migradas manterem o estilo. */
export function AppShell({menu,topo,legado='',sair,semAnterior,children}:{menu:ReactNode;topo:ReactNode;legado?:string;sair?:()=>void;semAnterior?:()=>void;children:ReactNode}){
 const estreito=useSyncExternalStore(ouvirLargura,()=>consulta().matches);
 const [recolhido,setRecolhido]=useState(lerRecolhido),[gaveta,setGaveta]=useState(false),[espaco,setEspaco]=useState<HTMLElement|null>(null);
 const conteudo=useRef<HTMLElement>(null);
 const mudar=useCallback((v:boolean)=>{setRecolhido(v);gravarRecolhido(v)},[]);
 const alternar=useCallback(()=>{if(estreito)setGaveta(!gaveta);else mudar(!recolhido)},[estreito,gaveta,recolhido,mudar]);
 // Se a tela alargou com a gaveta aberta, ela não volta sozinha ao estreitar de novo.
 useEffect(()=>{if(!estreito)setGaveta(false)},[estreito]);
 useEffect(()=>{
  const tecla=(e:KeyboardEvent)=>{
   if(e.key.toLowerCase()!=='b'||!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey)return;
   if((e.target as HTMLElement).closest?.('input,textarea,[contenteditable]'))return;
   e.preventDefault();alternar();
  };
  addEventListener('keydown',tecla);return()=>removeEventListener('keydown',tecla);
 },[alternar]);
 useCamada(estreito&&gaveta,()=>setGaveta(false));
 const valor=useMemo<Shell>(()=>({estreito,recolhido:recolhido&&!estreito,gaveta,setGaveta,alternar,expandir:()=>mudar(false),espaco,setEspaco,sair}),[estreito,recolhido,gaveta,alternar,mudar,espaco,sair]);
 return <Contexto value={valor}><div className={('mv-shell '+legado).trim()} data-menu={valor.recolhido?'recolhido':'aberto'}>
  <button type="button" className="mv-pular" onClick={()=>conteudo.current?.focus()}>Ir para o conteúdo</button>
  {menu}
  <div className="mv-area">{topo}<main ref={conteudo} className="mv-conteudo" tabIndex={-1}>{children}</main></div>
  {estreito&&<BotaoMenu fundo/>}
  <BotaoVoltar semAnterior={semAnterior}/>
 </div></Contexto>;
}

/** Abre e recolhe o menu, no canto superior esquerdo. `fundo` é o do celular por trás da gaveta: enquanto ela está aberta, vale o de dentro dela. */
export function BotaoMenu({fundo}:{fundo?:boolean}){
 const {estreito,recolhido,gaveta,alternar}=useShell();
 const aberto=estreito?gaveta:!recolhido;
 return <button type="button" className="mv-botao-icone mv-canto-menu" aria-hidden={(fundo&&gaveta)||undefined} aria-label={aberto?'Recolher menu':'Abrir menu'} aria-expanded={aberto} title={estreito?undefined:'Menu (Ctrl+B)'} onClick={alternar}>{estreito?<><IconeBarras/><span>Menu</span></>:<IconeMenu/>}</button>;
}

/** Uma linha só. `contexto` (selos de recorte) some no celular: repita o recorte no conteúdo quando ele mudar números. */
export function Topbar({titulo,contexto,acoes}:{titulo:string;contexto?:ReactNode;acoes?:ReactNode}){
 const {setEspaco,sair}=useShell();
 return <header className="mv-topbar">
  <h1 title={titulo}>{titulo}</h1>
  <div className="mv-topbar-contexto">{contexto}</div>
  <div className="mv-topbar-espaco" ref={setEspaco}/>
  {acoes&&<div className="mv-topbar-acoes">{acoes}</div>}
  {sair&&<BotaoSair sair={sair}/>}
 </header>;
}

const larga=()=>matchMedia('(min-width:1200px)');
const ouvirLarga=(avisar:()=>void)=>{const m=larga();m.addEventListener('change',avisar);return()=>m.removeEventListener('change',avisar)};
/** Controles da tela (período, atualizar) que a própria tela guarda: em janela larga aparecem na topbar; em janela estreita ficam no lugar onde foram escritos. */
export function NaTopbar({children}:{children:ReactNode}){
 const {espaco}=useShell(),cabe=useSyncExternalStore(ouvirLarga,()=>larga().matches);
 return cabe&&espaco?createPortal(children,espaco):<div className="mv-controles">{children}</div>;
}
