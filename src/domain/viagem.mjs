// Custo estimado de uma viagem, rateado entre os atendimentos dela. Cada trecho e despesa entra uma vez só. Centavos inteiros.

// "1.234,56" ou "12,5". Vazio é null (não informado); texto que não é número não vira zero.
export function numero(texto){
 const t=String(texto??'').trim().replace(/^R\$\s*/i,'');
 if(!t)return null;
 if(!/^(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/.test(t)&&!/^\d+\.\d{1,2}$/.test(t))return NaN;
 return Number(/^\d+\.\d{1,2}$/.test(t)?t:t.replace(/\./g,'').replace(',','.'));
}

// Divide em partes proporcionais aos pesos, sem perder nem criar centavo.
export function ratear(total,pesos){
 const soma=pesos.reduce((a,b)=>a+b,0);
 const usar=soma>0?pesos:pesos.map(()=>1),base=soma>0?soma:pesos.length;
 const exatas=usar.map(p=>total*p/base),partes=exatas.map(Math.floor);
 let resto=total-partes.reduce((a,b)=>a+b,0);
 for(const i of exatas.map((v,i)=>i).sort((a,b)=>(exatas[b]-partes[b])-(exatas[a]-partes[a])||a-b)){if(resto<=0)break;partes[i]++;resto--}
 return partes;
}

const c=reais=>Math.round(reais*100);

// Entrada: números já lidos (null = não informado).
export function custoViagem({km,kmPorLitro,litro,desgasteKm,pedagio,alimentacao,hospedagem,outros,horasViagem,custosHora,atendimentos}){
 const faltando=[];
 const falta=(nome,v)=>{if(v==null)faltando.push(nome);return v==null};
 const equipe=custosHora.reduce((a,b)=>a+b,0);
 const semEquipe=custosHora.length===0;
 if(semEquipe)faltando.push('custo por hora da equipe');
 const semKm=falta('distância',km);
 const semConsumo=falta('consumo do veículo',kmPorLitro||null),semLitro=falta('preço do litro',litro);
 falta('desgaste por km',desgasteKm);falta('tempo de deslocamento',horasViagem);
 const linhas=[
  ['Combustível',semKm||semConsumo||semLitro?0:c(km/kmPorLitro*litro)],
  ['Manutenção e desgaste',semKm||desgasteKm==null?0:c(km*desgasteKm)],
  ['Pedágios',c(pedagio??0)],['Alimentação',c(alimentacao??0)],['Hospedagem',c(hospedagem??0)],['Outros',c(outros??0)],
  ['Equipe em deslocamento',c((horasViagem??0)*equipe)],
 ];
 const viagem=linhas.reduce((a,[,v])=>a+v,0);
 const partes=ratear(viagem,atendimentos.map(a=>a.horas??0));
 const itens=atendimentos.map((a,i)=>{
  const execucao=c((a.horas??0)*equipe),total=execucao+partes[i];
  const semHoras=a.horas==null;
  return {nome:a.nome,viagem:partes[i],execucao,total,semHoras,
   margem:a.receita==null?null:c(a.receita)-total,
   completo:!faltando.length&&!semHoras};
 });
 return {linhas,viagem,itens,faltando,semHoras:atendimentos.some(a=>a.horas==null)};
}

/** Deslocamento das viagens guardadas por cliente escolhido. Só a parte da viagem: a execução já está nas horas do atendimento. */
export function deslocamentoPorCliente(viagens){
 const porCliente=new Map();let semCliente=0;
 for(const v of viagens){
  let ligado=0;
  for(const i of v.content?.itens??[])if(i.cliente&&Number.isInteger(i.viagem)){porCliente.set(i.cliente,(porCliente.get(i.cliente)??0)+i.viagem);ligado+=i.viagem}
  // O que não tem cliente (inclusive viagem guardada antes desta escolha) não some da conta: é apontado à parte.
  const deslocamento=(v.content?.linhas??[]).reduce((n,[,x])=>n+x,0)||Number(v.total_cents);
  semCliente+=Math.max(0,deslocamento-ligado);
 }
 return {porCliente,semCliente};
}
