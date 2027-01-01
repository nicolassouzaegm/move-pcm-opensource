// O identificador da DPS inclui o prefixo DPS. A chave da NFS-e não inclui NFS.
// O XSD 1.02 (TSChaveNFSe) permite letras na inscrição e no código aleatório.
type Dados = {tipoAmbiente?: unknown; idDps?: unknown; chaveAcesso?: unknown; chaveAcessoNFSe?: unknown};
export function chaveTeste(dados: Dados | null, id: string, porConsulta = false) {
  if (!/^DPS[0-9]{8}[0-9A-Z]{14}[0-9]{20}$/.test(id) || !dados) return null;
  const ambiente = dados.tipoAmbiente;
  if ((!porConsulta || ambiente != null) && String(ambiente) !== '2') return null;
  const resposta = String(dados.idDps ?? '').trim().replace(/^DPS/, '');
  if ((!porConsulta || resposta) && resposta !== id.slice(3)) return null;
  const chave = String(dados.chaveAcesso ?? dados.chaveAcessoNFSe ?? '').trim().replace(/^NFS/, '');
  if (!/^[0-9]{9}[0-9A-Z]{14}[0-9]{22}[0-9A-Z]{4}[0-9]$/.test(chave)) return null;
  if (chave.slice(0, 7) !== id.slice(3, 10) || chave[7] !== '2' || chave.slice(8, 23) !== id.slice(10, 25) || chave.slice(40, 45) !== id.slice(25, 30)) return null;
  return chave;
}

function recusa(r:Response,etapa:string){
  return [401,403].includes(r.status)?'SEFIN de homologação recusou o acesso (HTTP '+r.status+') em '+etapa+'. Verifique o certificado e a autorização. Não reenvie.':'';
}
type Pedido = (recurso: string, metodo: 'GET' | 'POST') => Promise<Response>;
export async function resultadoTeste(id: string, consultar: boolean, pedir: Pedido) {
  if (!/^DPS[0-9]{8}[0-9A-Z]{14}[0-9]{20}$/.test(id)) throw Error('DPS inválida.');
  const sucesso = (chave: string) => 'NFS-e localizada em homologação. Sem validade fiscal. Chave de teste '+chave;
  let criada = false, recusaEnvio = '';
  if (!consultar) {
    let resposta: Response | undefined;
    try { resposta = await pedir('nfse', 'POST'); } catch { /* só consultar */ }
    if (resposta) {
      recusaEnvio=recusa(resposta,'POST /nfse');
      criada = resposta.status === 201;
      const dados = await resposta.json().catch(() => null);
      const chave = resposta.ok && chaveTeste(dados, id);
      if (chave) return sucesso(chave);
      const codigo = String(dados?.erros?.[0]?.Codigo ?? dados?.erros?.[0]?.codigo ?? '');
      if (resposta.status === 400 && /^[A-Z0-9]{2,15}$/.test(codigo)) return 'Rejeição em homologação. Código '+codigo+'. Consulte a DPS antes de corrigir ou reenviar; a reserva permanece ativa.';
    }
  }
  // Um timeout ou corpo inesperado após o envio nunca deve provocar outro POST.
  try {
    // A SEFIN recebe os 42 caracteres do identificador, sem o prefixo XML DPS.
    const resposta = await pedir('dps/'+id.slice(3), 'GET');
    const erro=recusa(resposta,'GET /dps');
    if(erro)return erro;
    const chave = resposta.ok && chaveTeste(await resposta.json(), id, true);
    if (chave) return sucesso(chave);
  } catch { /* a consulta pode ser repetida sem transmitir */ }
  if(recusaEnvio)return recusaEnvio;
  return (criada ? 'HTTP 201 recebido. ' : '')+'Chave pendente de confirmação. Use Consultar DPS de teste. Não reenvie.';
}

// Recuperação somente por GET; não altera estado fiscal nem retransmite DPS.
export async function recuperarXmlTeste(id: string, pedir: Pedido): Promise<{chave:string;xml:string}> {
  if (!/^DPS[0-9]{8}[0-9A-Z]{14}[0-9]{20}$/.test(id)) throw Error('DPS inválida.');
  const consulta = await pedir('dps/'+id.slice(3), 'GET');
  const erroDps=recusa(consulta,'GET /dps');
  if(erroDps)throw Error(erroDps);
  const chave = consulta.ok && chaveTeste(await consulta.json(), id, true);
  if (!chave) throw Error('Chave de homologação não confirmada.');
  const resposta = await pedir('nfse/'+chave, 'GET');
  const erroXml=recusa(resposta,'GET /nfse');
  if(erroXml)throw Error(erroXml);
  if (!resposta.ok) throw Error('XML autorizado indisponível.');
  const dados = await resposta.json();
  if (String(dados.tipoAmbiente ?? '') !== '2') throw Error('Ambiente do retorno não confirmado.');
  if (String(dados.chaveAcesso ?? dados.chaveAcessoNFSe ?? '') !== chave) throw Error('Chave do retorno divergente.');
  const b64 = dados.nfseXmlGZipB64;
  if (typeof b64 !== 'string' || !b64 || b64.length > 3000000) throw Error('XML compactado inválido.');
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const partes: Uint8Array[] = [];
  let tamanho = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      tamanho += value.byteLength;
      if (tamanho > 2000000) throw Error('XML excede limite.');
      partes.push(value);
    }
  } finally { await reader.cancel(); }
  const descompactado=new Uint8Array(tamanho);
  let offset=0;
  for(const parte of partes){descompactado.set(parte,offset);offset+=parte.byteLength;}
  const xml = new TextDecoder('utf-8',{fatal:true}).decode(descompactado);
  // Retorno candidato: validação estrutural XSD e assinatura ainda obrigatórias antes de persistir.
  return {chave,xml};
}

