// Datas civis ISO AAAA-MM-DD, instantes ISO com fuso, durações em segundos, valores em centavos.
export type Pessoa={id:string,nome:string,cargo:string,ativo:boolean,cpf:string,admissao:string,inicioControle?:string,matricula:string,pre:boolean|null,custo?:number}
export type Turno={entrada:string,saida:string,intervalos:[string,string][]} // HH:mm
export type Jornada={id:string,perfil:string,inicio:string,fim?:string,nome:string,semana:(Turno|null)[],horas:number,compensar:boolean,acordo:string,pre:boolean,tolerancia:number,limite:number,extra:number,extraFeriado:number,noturno:number,banco:boolean,modalidade?:'individual'|'coletivo',vencimento?:string,criado:string} // perfil '' geral; domingo=0, .. sábado=6
export type Marca={perfil:string,nsr:number,instante:string,gravado:string,cpf:string,hash:string,nome:string,empresa?:Config}
export type Evento={nsr:number,tipo:number,instante:string,autor:string,autorCpf:string,dados:Record<string,any>} // tipo 7: dados=Marca
export type Ausencia={id:string,perfil:string,inicio:string,fim:string,tipo:string,abonar:boolean,motivo:string,obs?:string,arquivo?:string,criado:string}
export type Pedido={substitui?:string,id:string,perfil:string,data:string,hora:string,motivo:string,justificativa:string,acao:'incluir'|'desconsiderar'|'substituir'|'intervalo'|'justificar'|'atestado',nsr?:number,retorno?:string,arquivo?:string,status:'pendente'|'aprovado'|'rejeitado',responsavel?:string,parecer?:string,decidido?:string,criado:string} // hora e retorno HH:mm
export type Config={email?:string,caepf?:string,cno?:string,empresa:string,cnpj:string,endereco:string,desenvolvedor:string,documento:string,inpi:string,registro:string,certificado?:string}
export type Dia={
 blocos?:{inicio:string,fim:string}[]
 faixas?:{segundos:number,percentual:number,noturnos:number}[]
 adicionalNoturno?:number
 semanal?:number|null
 bancoAtivo?:boolean
 feriado?:number
 data:string,previsto:number,trabalhado:number,normal:number,extra:number,percentual:number,atraso:number,antecipada:number,falta:number,intervalo:number,noturno:number,reduzida:number,banco:number,descanso:number|null,avisos:string[],estado:string,ausencia?:string,marcas:{instante:string,fonte:'O'|'I'|'P',tipo:'E'|'S'|'D',inclusao?:string,pausa?:boolean,nsr?:number,motivo?:string}[]}
export type Fechamento={assinado?:boolean,assinatura?:{nome:string,cpf:string,data:string,foto:string},id:string,perfil:string,inicio:string,fim:string,dias:Dia[],criado:string,autor:string,ciencia?:string,reaberto?:string,motivo?:string}
export type Dados={fichas?:Record<string,Record<string,string>>,eu:string,gestor:boolean,medico:boolean,agora:string,config:Config,pessoas:Pessoa[],jornadas:Jornada[],marcas:Marca[],eventos:Evento[],ausencias:Ausencia[],pedidos:Pedido[],feriados:{data:string,nome:string}[],fechamentos:Fechamento[],trechos:{perfil:string,inicio:string,fim:string,os:string,viagem:string}[],historico:{tipo:string,autor:string,criado:string,motivo?:string,perfil?:string}[]}
