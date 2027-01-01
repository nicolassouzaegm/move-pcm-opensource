// A seleção é feita na montagem do pacote. Nenhuma opção da requisição troca a base.
declare const MOVE_PONTO_INTERNO:boolean
export const interno=typeof MOVE_PONTO_INTERNO!=='undefined' && MOVE_PONTO_INTERNO
export const consultar=interno?'ponto_interno_dados':'ponto_dados'
export const publicar=interno?'ponto_interno_publicar':'ponto_publicar_teste'
export function origemPermitida(origem:string){
  if(/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(origem))return true
  return interno
    ?origem==='https://app.example.com'||origem==='https://pages.example.com'
    :origem==='https://staging.example.com'
}
