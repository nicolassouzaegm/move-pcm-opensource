// CPF/CNPJ informado precisa ser válido; nunca inventar ou omitir documento inválido.
export function normalizeTaxDocument(value){
 const raw=String(value??'').trim();
 if(!raw)return '';
 const digits=raw.replace(/[.\-\/\s]/g,'');
 const fail=()=>{throw Error('CPF/CNPJ inválido. Confira o documento no cadastro do cliente e salve novamente.');};
 if(!/^\d{11}$|^\d{14}$/.test(digits)||/^(\d)\1+$/.test(digits))return fail();
 const check=(base,weights)=>{
  const sum=weights.reduce((total,w,i)=>total+Number(base[i])*w,0);
  const remainder=sum%11;return remainder<2?0:11-remainder;
 };
 const cpf=digits.length===11;
 const first=cpf?[10,9,8,7,6,5,4,3,2]:[5,4,3,2,9,8,7,6,5,4,3,2];
 const second=cpf?[11,10,9,8,7,6,5,4,3,2]:[6,5,4,3,2,9,8,7,6,5,4,3,2];
 if(check(digits,first)!==Number(digits.at(-2))||check(digits,second)!==Number(digits.at(-1)))return fail();
 return digits;
}

export function clientPayload(c){
 if(!c.id||!String(c.name??'').trim())throw Error('Cliente sem nome');
 const p={externalId:'MOVE-PCM-CLIENT-'+c.id,name:String(c.name).trim(),active:c.active!==false};
 const digits=normalizeTaxDocument(c.tax_document);if(digits)p.cpfCnpj=digits;
 const address=[c.address,c.city,c.state,c.postal_code].map(v=>String(v??'').trim()).filter(Boolean).join(', ');if(address)p.address=address;
 const list=v=>String(v??'').split(';').map(x=>x.trim()).filter(Boolean);
 if(list(c.phone).length)p.phoneNumber=list(c.phone);
 if(list(c.email).length)p.email=list(c.email);
 return p;
}

/** Telefones e e-mails de um cliente lido do Auvo, que os guarda em listas. Aqui ficam em um texto só, separados por "; ". */
export function clientContact(x){
 const text=v=>[v].flat().filter(i=>typeof i==='string'&&i.trim()).map(i=>i.trim()).join('; ');
 return {phone:text(x.phoneNumber)||text(x.phone)||text(x.telephone),email:text(x.email)};
}
