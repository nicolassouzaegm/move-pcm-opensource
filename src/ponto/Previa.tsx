import {useEffect,useRef,useState} from 'react'
export function Previa({blob}:{blob:Blob}){
 const canvas=useRef<HTMLCanvasElement>(null)
 const [pagina,P]=useState(1),[total,T]=useState(0),[erro,E]=useState(false)
 useEffect(()=>{
  let vivo=true,limpar=()=>{}
  async function render(){
   const [pdf,worker,data]=await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'),import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),blob.arrayBuffer()])
   if(!vivo)return
   pdf.GlobalWorkerOptions.workerSrc=worker.default
   const task=pdf.getDocument({data,isEvalSupported:false})
   limpar=()=>void task.destroy()
   const doc=await task.promise
   if(!vivo)return
   T(doc.numPages)
   const page=await doc.getPage(pagina)
   if(!vivo)return
   const el=canvas.current!,viewport=page.getViewport({scale:2})
   el.width=viewport.width;el.height=viewport.height
   await page.render({canvasContext:el.getContext('2d')!,viewport}).promise
  }
  void render().catch(()=>vivo&&E(true))
  return ()=>{vivo=false;limpar()}
 },[blob,pagina])
 return erro?<p role="alert">Não foi possível exibir o PDF.</p>:<div>
 <div className="pt-actions"><button disabled={pagina<=1} onClick={()=>P(pagina-1)}>Anterior</button>
 {total?pagina+' / '+total:'Carregando…'}<button disabled={pagina>=total} onClick={()=>P(pagina+1)}>Próxima</button></div>
 <canvas style={{width:'100%',maxWidth:900}} ref={canvas}/></div>
}
