import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{lerProposta,lerCampos,conferirProposta,conferirCampos,gerar,fiel} from '../cloudflare/propostas-ia/worker.js';

const ORIGEM='https://app.example.com';
const proposta={title:'laudo',cnpj:'11222333000144',services:[{name:'spda',desc:'medir',price:999},{name:'nr13',desc:''}]};
const boa={title:'Laudo',objective:'Obj',stages:'',exclusions:'',services:[{index:0,name:'SPDA',desc:'Medir.'},{index:1,name:'NR-13',desc:'Vaso.'}],normSuggestions:[],warnings:['Confirmar']};
const resposta=(v,fim='stop')=>({choices:[{finish_reason:fim,message:{content:JSON.stringify(v)}}]});
/** IA de mentira: cada chamada usa a próxima resposta; Error é lançado. */
const ia=(...fila)=>{const pedidos=[];return {pedidos,run:async(modelo,p)=>{pedidos.push({modelo,p});const x=fila.shift();if(x instanceof Error)throw x;return x}}};
async function pedir(corpo,{AI=ia(resposta(boa)),acesso=true,origem=ORIGEM,token='Bearer t'}={}){
 const real=globalThis.fetch,consultas=[];globalThis.fetch=async(u,o)=>{consultas.push([String(u),o.headers.authorization]);return new Response(JSON.stringify(acesso))};
 try{const r=await worker.fetch(new Request('https://ia.invalid/',{method:'POST',headers:{origin:origem,...(token&&{authorization:token})},body:JSON.stringify(corpo)}),{AI,SUPABASE_URL:'https://banco.invalid',SUPABASE_CHAVE_PUBLICA:'k'});return {status:r.status,cors:r.headers.get('access-control-allow-origin'),dados:await r.json(),consultas,AI}}finally{globalThis.fetch=real}
}
test('só gestor usa, e site de fora não recebe permissão do navegador',async()=>{
 for(const x of [{acesso:false},{token:''}]){const r=await pedir({mode:'generate',proposal:proposta},x);assert.equal(r.status,403);assert.equal(r.AI.pedidos.length,0)}
 const r=await pedir({mode:'generate',proposal:proposta});assert.equal(r.status,200);assert.equal(r.cors,ORIGEM);assert.deepEqual(r.consultas,[['https://banco.invalid/rest/v1/rpc/vendas_tenho_acesso','Bearer t']]);
 assert.equal((await pedir({mode:'test'},{origem:'https://outro.invalid'})).cors,null);
});
test('preço e CNPJ não vão para a IA',async()=>{
 const {AI}=await pedir({mode:'generate',proposal:proposta});const enviado=JSON.stringify(AI.pedidos);assert.ok(enviado.includes('spda'));assert.ok(!enviado.includes('999'));assert.ok(!enviado.includes('11222333000144'));
});
test('resposta ruim passa para o segundo modelo; duas ruins viram aviso',async()=>{
 const falta={...boa,services:[boa.services[0]]},trocada={...boa,services:[boa.services[0],{...boa.services[1],index:0}]};
 for(const ruim of [falta,trocada,{...boa,objective:''}]){const r=await pedir({mode:'generate',proposal:proposta},{AI:ia(resposta(ruim),resposta(boa))});assert.equal(r.status,200);assert.equal(r.AI.pedidos.length,2);assert.equal(r.dados.review.services[1].name,'NR-13')}
 const r=await pedir({mode:'generate',proposal:proposta},{AI:ia(resposta(boa,'length'),new Error('fora do ar'))});assert.equal(r.status,502);assert.match(r.dados.erro,/preservados/);
});
test('fim da cota grátis avisa e não insiste',async()=>{
 const r=await pedir({mode:'generate',proposal:proposta},{AI:ia(new Error('4006: you have used up your daily free allocation of 10,000 neurons'))});assert.equal(r.status,429);assert.equal(r.AI.pedidos.length,1);
});
test('revisão de campos devolve os mesmos campos',async()=>{
 const fields=[{id:'title',text:'laudo'},{id:'service:0:desc',text:'medir'}];
 const r=await pedir({mode:'revise_fields',fields},{AI:ia(resposta({fields:[{id:'service:0:desc',text:'Medir.'},{id:'title',text:'Laudo'}]}))});assert.deepEqual(r.dados.fields,[{id:'title',text:'Laudo'},{id:'service:0:desc',text:'Medir.'}]);
 for(const ruim of [[],[{id:'price',text:'1'}],[fields[0],fields[0]],[{id:'title',text:' '}],[{id:'title',text:'x'.repeat(301)}]])assert.throws(()=>lerCampos(ruim));
});
test('entrada e resposta fora do limite são recusadas; JSON entre crases é aceito',async()=>{
 for(const ruim of [null,{title:'x',services:[]},{title:' ',services:[{name:'a'}]},{title:'x',services:Array(31).fill({name:'a'})}])assert.throws(()=>lerProposta(ruim));
 const e=lerProposta(proposta);assert.equal(conferirProposta({...boa,warnings:Array(30).fill('a')},e).warnings.length,20);
 const crases={choices:[{finish_reason:'stop',message:{content:'\n```json\n'+JSON.stringify(boa)+'\n```'}}]};assert.equal((await gerar(ia(crases),'p',{},r=>r)).valor.title,'Laudo');
});

test('a redação muda, número e negação não',()=>{
 for(const [antes,depois,certo] of [['cada mes a mais aumenta um mes','Cada mês adicional acrescenta 1 mês',true],['60kg por m2','60 kg por m²',true],['1.200 mm','1200 mm',true],['medir e testar','1. Medir\n2. Testar',true],['nao inclui frete','Frete excluído',true],['120 dias','180 dias',false],['90 dias ou 12 meses','90 dias',false],['nao, inclui frete','Inclui frete',false]])assert.equal(fiel(antes,depois),certo,antes);
});
test('condição que some volta ao original',()=>{
 const campo=[{id:'paymentNote',label:'Observação',text:'O pagamento pode ser alterado\na cada mes a mais, um mes a mais na entrega'}],ver=text=>conferirCampos({fields:[{id:'paymentNote',text}]},campo).kept;
 assert.deepEqual(ver('Cada mês adicional acrescenta 1 mês à entrega.'),['paymentNote']);assert.deepEqual(ver('A forma de pagamento pode ser alterada. Cada mês adicional acrescenta 1 mês à entrega.'),[]);
});
test('condições e ficha técnica passam pela IA; número trocado tenta o segundo modelo e, se insistir, fica o original',async()=>{
 const details=[{id:'guarantee',label:'Garantia',text:'90 dias se nao mexer'},{id:'spec:0:corPortas',label:'Ficha técnica: Cor',text:'padrao cinza'}],proposal={...proposta,details};
 const com=(g,c='Cinza (padrão)')=>({...boa,details:[{id:'spec:0:corPortas',text:c},{id:'guarantee',text:g}]});
 const certa=await pedir({mode:'generate',proposal},{AI:ia(resposta(com('Garantia: 90 dias, desde que não haja intervenção')))});
 assert.deepEqual(certa.dados.review.details,[{id:'guarantee',text:'90 dias, desde que não haja intervenção'},{id:'spec:0:corPortas',text:'Cinza (padrão)'}]);assert.deepEqual(certa.dados.review.kept,[]);
 const segunda=await pedir({mode:'generate',proposal},{AI:ia(resposta(com('12 meses')),resposta(com('90 dias, sem intervenção de terceiros')))});assert.equal(segunda.AI.pedidos.length,2);assert.deepEqual(segunda.dados.review.kept,[]);
 for(const fim of [resposta(com('60 dias')),new Error('fora do ar'),new Error('4006')]){const r=await pedir({mode:'generate',proposal},{AI:ia(resposta(com('12 meses')),fim)});assert.equal(r.status,200);assert.deepEqual(r.dados.review.kept,['guarantee']);assert.equal(r.dados.review.details[0].text,'90 dias se nao mexer');assert.equal(r.dados.review.details[1].text,'Cinza (padrão)')}
 for(const ruim of [{id:'price',text:'1'},{id:'title',text:'x'}])assert.throws(()=>lerProposta({...proposta,details:[ruim]}));
});
