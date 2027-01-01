// Os mesmos casos de cálculo valem no banco (pcm_save_composition) e na tela (domain/composicao.mjs).
// itens: [quantidade, unitário em centavos ou null, custo unitário em centavos ou null]
export const CASOS=[
 {nome:'peça com custo',itens:[['1',8500,5000]],tipo:'reais',desconto:0,subtotal:8500,desc:0,total:8500,custo:5000},
 {nome:'arredonda meio centavo para cima',itens:[['0.5',1,null],['1.5',333,null],['0.333',1000,100]],tipo:'reais',desconto:0,subtotal:834,desc:0,total:834,custo:33},
 {nome:'quantidade decimal sem ponto flutuante',itens:[['1.005',100,null],['2.675',100,null],['0.1',5,null]],tipo:'reais',desconto:0,subtotal:370,desc:0,total:370,custo:0},
 {nome:'desconto em reais',itens:[['2',10000,null],['1',3333,null]],tipo:'reais',desconto:333,subtotal:23333,desc:333,total:23000,custo:0},
 {nome:'desconto percentual arredonda meio para cima',itens:[['1',1005,null]],tipo:'percent',desconto:1000,subtotal:1005,desc:101,total:904,custo:0},
 {nome:'desconto percentual com casas',itens:[['3',33333,null]],tipo:'percent',desconto:1250,subtotal:99999,desc:12500,total:87499,custo:0},
 {nome:'desconto de cem por cento',itens:[['1',500,null]],tipo:'percent',desconto:10000,subtotal:500,desc:500,total:0,custo:0},
 {nome:'item sem valor não entra no total',itens:[['1',null,700],['4',250,null]],tipo:'reais',desconto:0,subtotal:1000,desc:0,total:1000,custo:700},
 {nome:'valores grandes',itens:[['999999.999',99999,null]],tipo:'reais',desconto:0,subtotal:99998999900,desc:0,total:99998999900,custo:0},
];
