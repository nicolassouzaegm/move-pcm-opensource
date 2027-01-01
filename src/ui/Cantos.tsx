import {IconeSair,IconeVoltar} from './Icones.tsx';
import {useTemAnterior} from '../voltar.ts';
import './ui.css';

/** Sair: canto superior direito, só o símbolo. Sempre confirma antes de encerrar a sessão. */
export function BotaoSair({sair}:{sair:()=>void}){
 return <button type="button" className="mv-botao-icone mv-canto-sair" aria-label="Sair do sistema" title="Sair do sistema" onClick={()=>{if(window.confirm('Sair do sistema?'))sair()}}><IconeSair/></button>;
}

/** Voltar à tela anterior: canto inferior direito. `semAnterior` serve a quem entrou direto numa tela interna (ex.: pelo QR). */
export function BotaoVoltar({semAnterior}:{semAnterior?:()=>void}){
 const temAnterior=useTemAnterior();
 if(!temAnterior&&!semAnterior)return null;
 return <button type="button" className="mv-botao-icone mv-canto-voltar" aria-label="Voltar à tela anterior" title="Voltar à tela anterior" onClick={()=>temAnterior?history.back():semAnterior?.()}><IconeVoltar/></button>;
}
