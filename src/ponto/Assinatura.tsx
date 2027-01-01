import {useState} from 'react'
import {momento,type Acoes} from './comum'
import type {Fechamento} from './modelo'

async function reduzir(file:File){
 const img=await createImageBitmap(file)
 const canvas=document.createElement('canvas')
 const escala=Math.min(1,640/Math.max(img.width,img.height))
 canvas.width=img.width*escala
 canvas.height=img.height*escala
 canvas.getContext('2d')!.drawImage(img,0,0,canvas.width,canvas.height)
 img.close()
 return canvas.toDataURL('image/jpeg',0.8).split(',')[1]
}
export function Assinatura({f,db,salvar,dados,executar}:Acoes&{f:Fechamento}){
 const [foto,F]=useState('')
 const [carimbo,C]=useState<{nome:string,cpf:string,data:string,foto:string}>()
 if(f.ciencia)return carimbo?<figure><img width="160" src={'data:image/jpeg;base64,'+carimbo.foto} alt="Selfie do signatário"/>
 <figcaption>Assinado por {carimbo.nome} · CPF {carimbo.cpf} · {momento(carimbo.data)} (Brasília)</figcaption>
 <button onClick={()=>C(undefined)}>Ocultar assinatura</button></figure>:
 <button onClick={()=>void executar(async()=>{
  const r=await db.rpc('ponto_assinatura',{fechamento:f.id})
  if(r.error||!r.data)throw Error(r.error?.message||'Ciência registrada sem selfie.')
  C(r.data)
 })}>Ver assinatura</button>
 if(f.reaberto||dados.eu!==f.perfil)return null
 return <div><label>Selfie para assinatura<input type="file" accept="image/*" capture="user" onChange={e=>{
  const file=e.target.files?.[0]
  F('')
  if(file)void executar(async()=>F(await reduzir(file)))
 }}/></label>
 {foto&&<><img width="140" alt="Confira sua selfie" src={'data:image/jpeg;base64,'+foto}/>
 <p>Ao assinar, confirmo que conferi este espelho. A gestão verá minha foto, nome, CPF, data e hora.</p>
 <button onClick={()=>void salvar('ciencia',{referencia:f.id,foto}).catch(()=>{})}>Assinar espelho</button></>}</div>
}
