// Mensagem recebida (colada pelo gestor): sugere cliente, equipamento e urgência para conferência.
// Só compara palavras; o texto é dado, nunca instrução, e nada é aberto ou enviado sozinho.
import {isTestEquipment} from './indicators.mjs';

const limpo=t=>' '+String(t??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+' ';
const tem=(texto,frase)=>frase.trim()!==''&&texto.includes(' '+frase.trim()+' ');
// Palavras que não distinguem um cliente ou um equipamento de outro.
const COMUNS=new Set('condominio residencial edificio predio comercial hotel construtora construcoes incorporadora engenharia empreendimentos empreendimento ltda eireli epp cia sa spe grupo obra torre bloco do da de dos das e the elevador elevadores grua equipamento cabine carga passageiros cremalheira'.split(' '));
const marcas=nome=>[...new Set(limpo(nome).trim().split(' ').filter(p=>p.length>=3&&!COMUNS.has(p)))];

export const NIVEIS={emergencia:'Emergência: possível risco a pessoas',parado:'Alta: equipamento parado',normal:'Normal'};
const RISCO=/ (pres[oa]s?|socorro|acidente|ferid[oa]s?|machuc[a-z]*|caiu|queda|despenc[a-z]*|fogo|incendio|fumaca|queimado|choque|rompeu|arrebentou) /;
const PARADA=/ (parad[oa]s?|parou|quebr[a-z]+|travad[oa]|travou|nao (esta |ta )?(funciona[a-z]*|sobe|subindo|desce|descendo|liga|ligando|abre|fecha)) /;
const NEGADA=/ nao (esta |ta |ficou )?(parad[oa]|parou|quebrou|quebrad[oa]|travou|travad[oa])(?= )/g;

export function urgencia(mensagem){
 const texto=limpo(mensagem),risco=texto.match(RISCO);
 if(risco)return {nivel:'emergencia',termo:risco[1]};
 const parada=texto.replace(NEGADA,' ').match(PARADA);
 return parada?{nivel:'parado',termo:parada[1]}:{nivel:'normal',termo:null};
}

/** Clientes e equipamentos ativos, sem os de homologação. */
export function cadastroReal({clientes,equipamentos}){
 return {clientes:clientes.filter(c=>c.active!==false&&!isTestEquipment(c)),equipamentos:equipamentos.filter(e=>e.active!==false&&!isTestEquipment(e))};
}

// Código curto (ex.: 347) só vale depois de "patrimônio", para não confundir com número de apartamento ou hora.
const citaCodigo=(texto,codigo)=>{const c=limpo(codigo).trim();return c!==''&&((c.length>=5&&tem(texto,c))||tem(texto,'patrimonio '+c)||tem(texto,'pat '+c))};

const melhores=(lista,nota)=>{const notas=lista.map(x=>[x,nota(x)]),maior=Math.max(0,...notas.map(n=>n[1]));return maior?notas.filter(n=>n[1]===maior).map(n=>n[0]):[]};

/** Candidatos empatados ficam sem escolha: quem decide é o gestor. */
export function sugerirCliente(mensagem,{clientes,equipamentos}){
 const texto=limpo(mensagem);
 const porNome=melhores(clientes,c=>tem(texto,limpo(c.name))?100:marcas(c.name).filter(p=>tem(texto,p)).length);
 const porCodigo=equipamentos.filter(e=>citaCodigo(texto,e.asset_code)&&clientes.some(c=>c.id===e.client_id));
 const donos=[...new Set(porCodigo.map(e=>e.client_id))];
 let ids=porNome.map(c=>c.id);
 if(donos.length)ids=!ids.length?donos:donos.some(d=>ids.includes(d))?donos.filter(d=>ids.includes(d)):[...new Set([...ids,...donos])];
 return {clienteId:ids.length===1?ids[0]:null,candidatos:ids};
}

export function sugerirEquipamento(mensagem,equipamentos,clienteId){
 const texto=limpo(mensagem),doCliente=equipamentos.filter(e=>e.client_id===clienteId);
 const codigo=doCliente.filter(e=>citaCodigo(texto,e.asset_code));
 if(codigo.length)return codigo.length===1?codigo[0].id:null;
 const grua=/ gruas? /.test(texto),elevador=/ (elevador(es)?|cremalheira) /.test(texto);
 const doTipo=grua===elevador?doCliente:doCliente.filter(e=>/ grua/.test(limpo(e.name))===grua);
 const porNome=melhores(doTipo,e=>marcas(e.name).filter(p=>tem(texto,p)).length);
 const finais=porNome.length?porNome:doTipo;
 return finais.length===1?finais[0].id:null;
}

export function textoDoChamado({nivel,cliente,equipamento,mensagem}){
 const marca=nivel==='emergencia'?'EMERGÊNCIA':nivel==='parado'?'PARADO':'Chamado';
 const corpo=String(mensagem??'').replace(/\s+/g,' ').trim();
 return [marca,[cliente||'Cliente a confirmar',equipamento].filter(Boolean).join(' — '),corpo].filter(Boolean).join(' · ').slice(0,200);
}
