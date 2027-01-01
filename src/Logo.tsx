import React from 'react';
// Logotipo oficial: a versão clara é usada sobre o fundo escuro do aplicativo.
export function Logo({print=false}:{print?:boolean}){return <img className={print?'brand-print':'brand-logo'} src={print?'/logo-move.svg':'/logo-move-claro.svg'} alt="Acme Elevadores"/>}
// Tela de abertura: igual à do index.html (que aparece antes do programa carregar) para uma emendar na outra. O estilo fica lá.
export function Abertura(){return <div className="abertura" role="status" aria-label="Abrindo o Move Gestão"><img src="/logo-move-claro.svg" alt="Acme Elevadores" width="524" height="101"/><strong>GESTÃO</strong><i/></div>}
