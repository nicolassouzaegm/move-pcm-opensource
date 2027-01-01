import React from 'react';

// Mesmo padrão visual da proposta comercial (public/propostas/index.html). Os dados da empresa são os mesmos de lá.
export const company={name:'Acme Elevadores',site:'www.example.com',email:'contato@example.com',phone:'(31) 90000-0000',address:'Rua Exemplo, 100, Centro, Cidade Exemplo/MG, CEP 30000-000',cnpj:'11.222.333/0001-81',crea:'000000'};

// Cabeçalho e rodapé vão em thead/tfoot para se repetirem em todas as folhas impressas.
export function OsSheet({note,children}:{note:string;children:React.ReactNode}){
 return <article className="pcm-os-print os-proposal"><table className="os-sheet">
  <thead><tr><td><div className="os-letterhead"><img src="/logo-move.svg" alt={company.name}/><div>CNPJ {company.cnpj}<br/>CREA {company.crea}</div></div></td></tr></thead>
  <tbody><tr><td>{children}</td></tr></tbody>
  <tfoot><tr><td><div className="os-foot"><div><b>{company.phone}</b> · {company.email} · {company.site}<br/>{company.address}</div><div>{note}</div></div></td></tr></tfoot>
 </table></article>;
}
