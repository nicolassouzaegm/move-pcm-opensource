// As rotas são fixadas no build. Não há seleção de ambiente na requisição.
export const piloto=import.meta.env.VITE_PONTO_TESTE==='1'
export const ponto=piloto?{
 dados:'ponto_dados', salvar:'ponto_salvar', registrar:'ponto_registrar', hora:'ponto_hora',
 assinar:'ponto-assinar', fechar:'ponto-fechar', bucket:'ponto-teste'
}:{
 dados:'ponto_interno_dados', salvar:'ponto_interno_salvar', registrar:'ponto_interno_registrar', hora:'ponto_interno_hora',
 assinar:'ponto-interno-assinar', fechar:'ponto-interno-fechar', bucket:'ponto-interno'
}
