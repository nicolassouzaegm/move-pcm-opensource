// Catálogo dos componentes, só no desenvolvimento: `npm run dev` e abrir /catalogo.html. Não entra no build. Dados fictícios.
// Carrega também os estilos antigos, porque é junto deles que os componentes vão conviver. ?dentro=fin (ou vnd) testa em cada módulo.
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../style.css';
import './tokens.css';
import '../financeiro/estilo.css';
import '../financeiro/painel.css';
import '../vendas/estilo.css';
import {AppShell,AppSidebar,ContaMenu,DataTable,EmptyMetricState,FaixaAlertas,FaixaPrioridades,NaTopbar,ScopeBadge,StatCard,StatDestaque,StatGrid,StatusBadge,Topbar,IconeAdministracao,IconeAgenda,IconeCadastros,IconeDocumento,IconeFinanceiro,IconeManutencao,IconeMoveAi,IconeVendas,type ColunaTabela,type NavEntrada} from './index.ts';

type Titulo={id:string;cliente:string;nf:string;vence:string;centavos:number|null;estado:'cuidado'|'atencao'|'positivo'};
const linhas:Titulo[]=[
 {id:'1',cliente:'Condomínio Residencial Exemplo das Palmeiras',nf:'000.123',vence:'2026-12-10',centavos:1284000,estado:'cuidado'},
 {id:'2',cliente:'Hotel Fictício',nf:'000.131',vence:'2027-01-05',centavos:98050,estado:'atencao'},
 {id:'3',cliente:'Construtora Modelo',nf:'000.118',vence:'2026-12-20',centavos:411111,estado:'positivo'},
 {id:'4',cliente:'Indústria Teste',nf:'000.140',vence:'2027-01-31',centavos:null,estado:'atencao'},
];
const reais=(c:number)=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const colunas:ColunaTabela<Titulo>[]=[
 {id:'cliente',titulo:'Cliente',celula:l=>l.cliente,ordem:l=>l.cliente},
 {id:'nf',titulo:'NF',celula:l=>l.nf,tipo:'data',ordem:l=>l.nf},
 {id:'vence',titulo:'Vencimento',celula:l=>l.vence.split('-').reverse().join('/'),tipo:'data',ordem:l=>l.vence},
 {id:'valor',titulo:'Valor',celula:l=>l.centavos===null?'Sem dados':reais(l.centavos),tipo:'numero',ordem:l=>l.centavos},
 {id:'estado',titulo:'Situação',celula:l=><StatusBadge nivel={l.estado}>{{cuidado:'Vencido',atencao:'A vencer',positivo:'Pago'}[l.estado]}</StatusBadge>},
];
const entradas:NavEntrada[]=[
 {id:'Painel',nome:'Painel',icone:<IconeMoveAi/>},
 {nome:'Conciliação',icone:<IconeCadastros/>,itens:[{id:'Extrato',nome:'Extrato'},{id:'A resolver',nome:'A resolver',contador:12},{id:'Lançamentos',nome:'Lançamentos'}]},
 {nome:'Contas',icone:<IconeDocumento/>,itens:[{id:'Contas a receber',nome:'Contas a receber'},{id:'Contas a pagar',nome:'Contas a pagar'}]},
 {id:'Agenda',nome:'Agenda',icone:<IconeAgenda/>},{id:'Ajustes',nome:'Ajustes',icone:<IconeAdministracao/>},
];
const modulos=[{id:'MOVE AI',nome:'Administrador',icone:<IconeMoveAi/>},{id:'Manutenção',nome:'Manutenção',icone:<IconeManutencao/>},{id:'Financeiro',nome:'Financeiro',icone:<IconeFinanceiro/>},{id:'Vendas',nome:'Vendas',icone:<IconeVendas/>}];

function Catalogo(){
 const [tela,setTela]=useState('Contas a receber'),[modulo,setModulo]=useState('Financeiro'),[cliente,setCliente]=useState(true),[aberto,setAberto]=useState('');
 const periodo=<ScopeBadge rotulo="Período">01/12/2026 a 31/12/2026</ScopeBadge>;
 return <AppShell legado="manager" sair={()=>setAberto('Sair')}
  menu={<AppSidebar rotulo="Menu do Financeiro" entradas={entradas} atual={tela} abrir={setTela} modulos={{itens:modulos,atual:modulo,abrir:setModulo}} busca rodape={<ContaMenu nome="Gestor de teste" papel="Gestor"/>}/>}
  topo={<Topbar titulo={tela} contexto={periodo} acoes={<button type="button" className="mv-botao">Novo título</button>}/>}>
  <div className={new URLSearchParams(location.search).get('dentro')??undefined}><div style={{display:'grid',gap:16}}>
   <div style={{display:'flex',flexWrap:'wrap',gap:6}}>{periodo}{cliente&&<ScopeBadge rotulo="Cliente" limpar={()=>setCliente(false)}>Condomínio Residencial Exemplo das Palmeiras</ScopeBadge>}</div>
   <NaTopbar><label className="mv-controle">Mês<select className="mv-campo"><option>dezembro de 2026 (em andamento)</option></select></label><button type="button" className="mv-botao mv-botao-leve">Atualizar</button></NaTopbar>
   <StatDestaque><StatCard variante="hero" titulo="Sobra da operação" valor="-R$ 1.248.930" nivel="cuidado" nota="Margem de -12%" ajuda="O que entrou menos os custos." abrir={()=>setAberto('Sobra')} escopo={periodo}/><StatCard variante="hero" titulo="Dinheiro no banco" valor="R$ 42.150" nivel="atencao" nota={<b>38 dias de cobertura</b>}/></StatDestaque>
   <FaixaPrioridades itens={[{nome:'Laudos vencidos',total:3,nivel:'cuidado',escopo:<ScopeBadge>Hotéis</ScopeBadge>,abrir:()=>{}},{nome:'Equipamentos parados',total:0,nivel:'cuidado',abrir:()=>{}},{nome:'Preventivas próximas (7 dias)',total:null,nivel:'atencao',abrir:()=>{}}]}/>
   <FaixaAlertas alertas={[{nivel:'atencao',texto:'Combustível foi o custo que mais subiu.'},{nivel:'cuidado',texto:'O dinheiro no banco paga só 12 dias de custos.'}]}/>
   <StatGrid>
    <StatCard variante="hero" titulo="Resultado do mês" valor="R$ 1.248.930,55" nivel="positivo" nota="Recebido menos pago, antes dos sócios" escopo={periodo}/>
    <StatCard variante="compact" titulo="A receber" valor="R$ 48.210,00" nota="14 títulos" abrir={()=>setAberto('A receber')}/>
    <StatCard variante="alert" nivel="cuidado" titulo="Vencidos" valor="R$ 12.840,00" nota="1 título há 20 dias" abrir={()=>setAberto('Vencidos')}/>
    <StatCard variante="alert" nivel="atencao" titulo="Vencem em 7 dias" valor={2}/>
    <StatCard variante="compact" titulo="Cancelados" valor={0}/>
    <StatCard variante="compact" titulo="Margem por contrato" valor={null} nota="Falta o valor mensal do contrato"/>
   </StatGrid>
   <p role="status" style={{margin:0}}>{aberto&&'Aberto: '+aberto}</p>
   <EmptyMetricState indicadores={[{nome:'Tempo médio entre falhas por equipamento (MTBF)',falta:'Faltam 2 corretivas encerradas'},{nome:'Tempo médio de reparo (MTTR)',falta:'Falta registrar a hora de término'},{nome:'Disponibilidade operacional contratada'}]}/>
   <DataTable rotulo="Títulos" colunas={colunas} linhas={linhas} chave={l=>l.id} ordemInicial={{coluna:'vence',desc:false}}/>
   <DataTable rotulo="Títulos em rolagem" colunas={colunas} linhas={linhas} chave={l=>l.id} estreito="rolagem"/>
   <DataTable rotulo="Vazia" colunas={colunas} linhas={[]} chave={l=>l.id}/>
   <DataTable rotulo="Com erro" colunas={colunas} linhas={[]} chave={l=>l.id} erro="Não foi possível carregar os títulos." tentar={()=>{}}/>
   <div style={{display:'flex',flexWrap:'wrap',gap:6}}><StatusBadge nivel="positivo"/><StatusBadge nivel="atencao"/><StatusBadge nivel="cuidado"/><StatusBadge nivel="neutro"/></div>
  </div></div>
 </AppShell>;
}
createRoot(document.getElementById('root')!).render(<Catalogo/>);
