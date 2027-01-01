import React,{useEffect,useRef,useState} from 'react';

// Leitor de QR do próprio navegador (Chrome/Android). Onde não existir, vale a câmera normal do celular.
export function QrCamera({onRead,autoOpen=false}:{onRead:(value:string)=>void;autoOpen?:boolean}){
 const [open,O]=useState(autoOpen),[error,E]=useState('');const video=useRef<HTMLVideoElement>(null);
 useEffect(()=>{if(!open)return;let live=true,timer=0,stream:MediaStream|null=null;
  async function start(){try{
   const Detector=(window as any).BarcodeDetector;
   if(!Detector||!navigator.mediaDevices?.getUserMedia)throw Error('unsupported');
   const detector=new Detector({formats:['qr_code']});
   stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
   if(!live){stream.getTracks().forEach(t=>t.stop());return}
   const v=video.current!;v.srcObject=stream;await v.play();
   const scan=async()=>{if(!live)return;try{const found=await detector.detect(v);if(live&&found[0]?.rawValue){O(false);onRead(String(found[0].rawValue));return}}catch{}timer=window.setTimeout(scan,250)};void scan();
  }catch(e){if(!live)return;const name=(e as Error).name;E(name==='NotAllowedError'?'A câmera foi bloqueada. Libere a permissão de câmera para este site nas configurações do navegador e tente de novo.':(e as Error).message==='unsupported'?'Este navegador não lê QR por aqui. Aponte a câmera normal do celular para a etiqueta e toque no link.':'Não foi possível abrir a câmera. Aponte a câmera normal do celular para a etiqueta e toque no link.');O(false)}}
  void start();return()=>{live=false;clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop())};
 },[open]);
 return <div className="qr-camera"><button type="button" className="report-primary" onClick={()=>{E('');O(!open)}}>{open?'Fechar câmera':'📷 Ler QR Code'}</button>{open&&<><video ref={video} muted playsInline aria-label="Câmera para leitura do QR"/><small>Aponte para o QR da etiqueta.</small></>}{error&&<p role="alert">{error}</p>}</div>;
}
