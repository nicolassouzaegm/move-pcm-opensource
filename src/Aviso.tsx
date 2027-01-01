import {useEffect,useRef,type ReactNode} from 'react';

/** Mensagem que não passa despercebida: se estiver fora da tela (formulário longo, celular), a página rola até ela. */
export function Aviso({texto,erro=false,className,children}:{texto:string;erro?:boolean;className?:string;children?:ReactNode}){
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(texto)ref.current?.scrollIntoView({block:'nearest'})},[texto]);
 if(!texto)return null;
 return <div ref={ref} role={erro?'alert':'status'} className={className??(erro?'aviso erro':'aviso')}>{texto}{children}</div>;
}
