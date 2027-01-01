import {useCamada} from './voltar';
import React,{useRef,useState,useEffect} from 'react';
import {createPortal} from 'react-dom';

export function SignaturePad({onChange,value,autoOpen=false,remote=false,subtitle,title='Assinatura do cliente',onConfirm,confirmLabel='OK — confirmar'}:{onChange?:(png:string|null)=>void;value?:string|null;autoOpen?:boolean;remote?:boolean;subtitle?:string;title?:string;onConfirm?:(png:string)=>Promise<void>;confirmLabel?:string}){
 const canvas=useRef<HTMLCanvasElement>(null),dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const savingRef=useRef(false),[saving,SV]=useState(false);
 const drawing=useRef<number|null>(null),[open,O]=useState(autoOpen),[signed,S]=useState(false),[loading,L]=useState(false),[error,E]=useState('');
 useCamada(open,()=>{if(savingRef.current)return false;O(false)});
 useEffect(()=>{
  if(!open)return;
  const d=dialog.current,c=canvas.current;if(!d||!c)return;
  const oldOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
  d.showModal();
  let live=true;const ctx=c.getContext('2d');ctx?.clearRect(0,0,c.width,c.height);S(false);E('');
  if(value){L(true);const img=new Image();img.onload=()=>{if(!live||!ctx)return;const ratio=Math.min(c.width/img.width,c.height/img.height);ctx.drawImage(img,(c.width-img.width*ratio)/2,(c.height-img.height*ratio)/2,img.width*ratio,img.height*ratio);S(true);L(false)};img.onerror=()=>{if(live){L(false);E('Não foi possível carregar a assinatura anterior. Assine novamente ou volte sem alterar.')}};img.src=value}else L(false);
  return()=>{live=false;drawing.current=null;document.body.style.overflow=oldOverflow;if(d.open)d.close();trigger.current?.focus({preventScroll:true})}
 },[open,value]);
 function point(e:React.PointerEvent<HTMLCanvasElement>){
  const c=e.currentTarget,r=c.getBoundingClientRect();
  const rotated=window.matchMedia('(orientation: portrait)').matches;
  return rotated?[(e.clientY-r.top)*c.width/r.height,(r.right-e.clientX)*c.height/r.width] as const:[(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height] as const;
 }
 function down(e:React.PointerEvent<HTMLCanvasElement>){
  if(loading||savingRef.current||drawing.current!==null||e.button!==0)return;
  const c=e.currentTarget,ctx=c.getContext('2d');if(!ctx)return;
  e.preventDefault();c.setPointerCapture(e.pointerId);drawing.current=e.pointerId;ctx.strokeStyle='#111';ctx.lineWidth=4;ctx.lineCap='round';ctx.lineJoin='round';
  const [x,y]=point(e);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+.1,y+.1);ctx.stroke();S(true);E('');
 }
 function move(e:React.PointerEvent<HTMLCanvasElement>){if(drawing.current!==e.pointerId)return;const ctx=e.currentTarget.getContext('2d');if(!ctx)return;const [x,y]=point(e);ctx.lineTo(x,y);ctx.stroke()}
 function up(e:React.PointerEvent<HTMLCanvasElement>){if(drawing.current===e.pointerId)drawing.current=null}
 function clear(){if(loading||savingRef.current)return;const c=canvas.current;c?.getContext('2d')?.clearRect(0,0,c.width,c.height);drawing.current=null;S(false);E('')}
 async function confirm(){
  if(loading||savingRef.current||!signed||drawing.current!==null)return;
  const c=canvas.current;if(!c)return;E('');
  try{
   const png=c.toDataURL('image/png');
   if(onConfirm){savingRef.current=true;SV(true);await onConfirm(png)}else onChange?.(png);
   O(false)
  }catch(e){E(e instanceof Error?e.message:'Não foi possível salvar. Tente novamente.')}
  finally{savingRef.current=false;SV(false)}
 }
 return <section className="signature-area">{!remote&&<><h4>Assinatura do cliente (opcional)</h4><p role="status">{value?'Assinatura capturada':'Sem assinatura'}</p></>}<button className="signature-launch" ref={trigger} type="button" onClick={()=>O(true)}>{remote?'Assinar':value?'Revisar assinatura':'Coletar assinatura do cliente'}</button>{value&&!remote&&<button className="secondary-action" type="button" onClick={()=>{if(window.confirm('Remover a assinatura já capturada?'))onChange?.(null)}}>Remover assinatura</button>}
 {open&&createPortal(<dialog className="signature-dialog" aria-label="Assinatura em tela cheia" ref={dialog} onCancel={e=>{e.preventDefault();if(!savingRef.current)O(false)}}><div className="signature-landscape"><header><div><h2>{title}</h2><small>{subtitle??'Assine com o dedo. Gire o celular para a posição horizontal.'}</small></div><button type="button" className="signature-secondary" disabled={saving} onClick={()=>O(false)}>Voltar</button></header><div className="signature-canvas-wrap"><canvas ref={canvas} width={1200} height={500} aria-label="Área de assinatura" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}/>{loading&&<span className="signature-loading">Carregando assinatura…</span>}</div><footer>{error&&<p role="alert">{error}</p>}<span role="status">{signed?'Assinatura pronta':'Assine no espaço branco'}</span><div className="signature-actions"><button type="button" className="signature-secondary" disabled={loading||saving} onClick={clear}>Limpar</button><button type="button" className="signature-ok" disabled={!signed||loading||saving} onClick={()=>void confirm()}>{saving?'Registrando…':confirmLabel}</button></div></footer></div></dialog>,document.body)}</section>
}
