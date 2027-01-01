// Gera supabase/migrations a partir de docs/sql: a foto da estrutura e as migrações posteriores a ela.
import {readFileSync,writeFileSync,rmSync,mkdirSync} from 'node:fs';
const raiz=new URL('../',import.meta.url),saida=new URL('supabase/migrations/',raiz);
const depois=['063-homologacao-equipamento-pendente','067-agenda-servicos','068-cobrancas','069-cobrancas-fiscais','070-nfse-homologacao-documentos','071-nfse-nacional-serie-10001','074-agenda-editar-agendamento','075-composicao-valor','076-epi-gestao','077-epi-lista-curta','078-epi-anular-solicitacao','079-ferramentas-equipes','080-move-ponto','081-move-ponto-interno','082-move-ponto-gestao','083-ferramentas-solicitacoes'];
rmSync(saida,{recursive:true,force:true});mkdirSync(saida,{recursive:true});
const extensoes=`create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
set check_function_bodies=off;
`;
[['base',extensoes+readFileSync(new URL('docs/sql/esquema-completo.sql',raiz),'utf8')],
 ...depois.map(n=>[n.replace(/-/g,'_'),'set check_function_bodies=off;\n'+readFileSync(new URL(`docs/sql/${n}.sql`,raiz),'utf8')])]
 .forEach(([nome,sql],i)=>writeFileSync(new URL(`20260101${String(i).padStart(6,'0')}_${nome}.sql`,saida),sql));
