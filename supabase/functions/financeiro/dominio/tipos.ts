/** Todo valor em dinheiro é guardado em centavos inteiros. Débito é negativo. */
export type Centavos = number;

export type Categoria = {
  id: string;
  nome: string;
  orientacao: string;
  auvo_id: string | null;
  lancavel: boolean;
  ativa: boolean;
};

export type Regra = {
  id: string;
  modo: 'exata' | 'contem';
  padrao: string;
  valor_centavos: Centavos | null;
  categoria_id: string;
};

export type OrigemCategoria = 'manual' | 'regra' | 'historico';

export type Movimentacao = {
  id: string;
  id_inter: string | null;
  data: string; // AAAA-MM-DD
  descricao: string;
  valor_centavos: Centavos;
  categoria_id: string | null;
  origem_categoria: OrigemCategoria | null; // sem categoria e 'manual': alguém tirou de propósito
  observacao: string;
  auvo_codigo: number | null;
};

export type MovimentacaoNova = {
  id_inter: string | null;
  data: string;
  descricao: string;
  valor_centavos: Centavos;
  categoria_id?: string | null;
};

export type ContaAuvo = {
  codigo: number;
  descricao: string;
  pago_centavos: Centavos;
  categoria_auvo: string | null;
  data_pagamento: string;
};

export type EstadoEnvio = 'na_fila' | 'enviando' | 'confirmado' | 'incerto' | 'recusado' | 'cancelado';

export type Envio = {
  id: string;
  lote: string;
  movimentacao_id: string;
  estado: EstadoEnvio;
  auvo_codigo: number | null;
  erro: string | null;
  criado_em: string;
};
