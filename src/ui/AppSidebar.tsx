import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Logo} from '../Logo.tsx';
import {IconeSeta} from './Icones.tsx';
import {BotaoMenu,useShell} from './AppShell.tsx';

export type NavItem={id:string;nome:string;icone?:ReactNode;contador?:number;desabilitado?:boolean};
export type NavGrupo={nome:string;icone?:ReactNode;itens:readonly NavItem[]};
export type NavEntrada=NavItem|NavGrupo;
type Props={
 /** Nome da navegação para leitor de tela. Ex.: "Menu do Financeiro". */
 rotulo:string;
 entradas:readonly NavEntrada[];atual:string;abrir:(id:string)=>void;
 modulos?:{itens:readonly NavItem[];atual:string;abrir:(id:string)=>void};
 busca?:boolean;rodape?:ReactNode;
};
const ehGrupo=(e:NavEntrada):e is NavGrupo=>'itens' in e;
const simples=(t:string)=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

function Botao({nome,icone,contador=0,atual,seta,...resto}:{nome:string;icone?:ReactNode;contador?:number;atual?:boolean;seta?:boolean;disabled?:boolean;'aria-expanded'?:boolean;onClick:()=>void}){
 const {recolhido}=useShell();
 return <button type="button" className="mv-nav-item" title={recolhido?nome:undefined} aria-current={atual?'page':undefined} {...resto}>
  {icone??(recolhido&&<span className="mv-sigla" aria-hidden="true">{nome.slice(0,2)}</span>)}
  <span className="mv-nav-nome">{nome}</span>
  {contador>0&&<span className="mv-contador">{contador}</span>}
  {seta&&!recolhido&&<IconeSeta/>}
 </button>;
}

function Corpo({rotulo,entradas,atual,abrir,modulos,busca,rodape}:Props){
 const {recolhido,estreito,gaveta,setGaveta,expandir}=useShell();
 const grupoAtual=entradas.find(e=>ehGrupo(e)&&e.itens.some(i=>i.id===atual))?.nome??'';
 const [aberto,setAberto]=useState(grupoAtual),[texto,setTexto]=useState('');
 // A tela também muda por atalhos de fora do menu: o grupo dela abre junto.
 const [telaAntes,setTelaAntes]=useState(atual);
 if(telaAntes!==atual){setTelaAntes(atual);setAberto(grupoAtual)}
 const ir=(id:string)=>{setTexto('');setGaveta(false);abrir(id)};
 const termo=simples(texto.trim());
 const achados=termo?entradas.flatMap(e=>ehGrupo(e)?e.itens:[e]).filter(i=>simples(i.nome).includes(termo)):[];
 const item=(i:NavItem)=><Botao key={i.id} nome={i.nome} icone={i.icone} contador={i.contador} atual={i.id===atual} disabled={i.desabilitado} onClick={()=>ir(i.id)}/>;
 return <div className="mv-sidebar-corpo">
  {/* O botão do menu ocupa o canto; recolhido, a coluna de 56px fica só com ele. */}
  <div className="mv-marca">{(!estreito||gaveta)&&<BotaoMenu/>}{!recolhido&&<><Logo/><span>GESTÃO</span></>}</div>
  {modulos&&<div className="mv-modulos" role="group" aria-label="Módulos">{modulos.itens.map(m=><Botao key={m.id} nome={m.nome} icone={m.icone} contador={m.contador} disabled={m.desabilitado} atual={m.id===modulos.atual} onClick={()=>{setGaveta(false);modulos.abrir(m.id)}}/>)}</div>}
  <nav className="mv-nav" aria-label={rotulo}>
   {busca&&!recolhido&&<label className="mv-busca"><span className="mv-oculto">Localizar função</span><input className="mv-campo" type="search" placeholder="Buscar no menu…" value={texto} onChange={e=>setTexto(e.target.value)} onKeyDown={e=>{
    if(e.key==='Enter'&&achados.length===1&&!achados[0].desabilitado)ir(achados[0].id);
    if(e.key==='Escape'&&texto){e.preventDefault();setTexto('')}
   }}/></label>}
   {termo&&!recolhido?(achados.length?achados.map(item):<p role="status">Nenhuma função encontrada.</p>):entradas.map(e=>{
    if(!ehGrupo(e))return item(e);
    const visivel=aberto===e.nome&&!recolhido,ativo=e.nome===grupoAtual;
    return <div key={e.nome}>
     <Botao nome={e.nome} icone={e.icone} seta atual={recolhido&&ativo} aria-expanded={visivel} contador={visivel?0:e.itens.reduce((n,i)=>n+(i.contador??0),0)}
      onClick={()=>{if(recolhido){expandir();setAberto(e.nome)}else setAberto(visivel?'':e.nome)}}/>
     <div className="mv-nav-sub" hidden={!visivel}>{e.itens.map(item)}</div>
    </div>;
   })}
  </nav>
  {rodape&&!recolhido&&<div className="mv-rodape">{rodape}</div>}
 </div>;
}

/** Rodapé padrão do menu: quem está conectado. Some com o menu recolhido, por decisão de desenho. */
export function ContaMenu({nome,papel}:{nome:string;papel?:string}){
 return <div className="mv-conta"><span><b>{nome}</b>{papel&&<span>{papel}</span>}</span></div>;
}

/** No computador fica ao lado e recolhe para ícones; no celular abre como gaveta (Esc, toque fora ou X fecham). */
export function AppSidebar(props:Props){
 const {estreito,gaveta,setGaveta}=useShell(),janela=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=janela.current;if(!d)return;if(gaveta&&!d.open)d.showModal();if(!gaveta&&d.open)d.close()},[gaveta,estreito]);
 if(!estreito)return <aside className="mv-sidebar"><Corpo {...props}/></aside>;
 return <dialog ref={janela} className="mv-gaveta" aria-label="Menu" onClose={()=>setGaveta(false)} onClick={e=>{if(e.target===e.currentTarget)setGaveta(false)}}><Corpo {...props}/></dialog>;
}
