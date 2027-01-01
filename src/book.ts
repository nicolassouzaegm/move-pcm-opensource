// Deliberate yes/no choice. Closing the dialog cancels finalization.
export function confirmBook():Promise<boolean|null>{
 return new Promise(resolve=>{
  const d=document.createElement('dialog');d.className='book-dialog';d.setAttribute('aria-label','Confirmação do livro físico');
  const h=document.createElement('h3');h.textContent='Livro de registro da obra';
  const p=document.createElement('p');p.textContent='Você assinou o livro físico de registro do cliente?';
  const hint=document.createElement('p');hint.textContent='Se não, será aberta uma pendência documental, sem alterar a condição operacional do equipamento.';
  const controls=document.createElement('div');controls.className='list-tools';
  let answer:boolean|null=null;
  for(const [label,value] of [['Sim, assinei',true],['Não assinei',false],['Voltar',null]] as const){const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',()=>{answer=value;d.close()});controls.append(b)}
  d.append(h,p,hint,controls);document.body.append(d);d.addEventListener('close',()=>{d.remove();resolve(answer)},{once:true});d.showModal();
 })
}
