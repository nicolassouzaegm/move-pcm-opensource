// Ensaio de restauração: recarrega uma cópia baixada pelo aplicativo num Postgres em memória (PGlite),
// neste computador, sem rede. Uso: node scripts/restaurar-copia.mjs caminho/da/copia.zip
// Imprime só nomes de tabelas e contagens; nenhum dado da cópia vai para a tela ou para o disco.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {PGlite} from '@electric-sql/pglite';
import {restaurarCopia} from '../src/domain/restaurar.mjs';

const ESQUEMA=new URL('../docs/sql/esquema-tabelas.sql',import.meta.url);
export const restaurar=(zip,esquema=readFileSync(ESQUEMA,'utf8'))=>restaurarCopia(zip,esquema,PGlite);

if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
 if(!process.argv[2]){console.error('Uso: node scripts/restaurar-copia.mjs copia.zip');process.exit(2)}
 const r=await restaurar(new Uint8Array(readFileSync(process.argv[2])));
 console.log(`Cópia de ${r.geradoEm}: ${r.tabelas} tabelas e ${r.linhas} linhas restauradas; ${r.vinculos} vínculos conferidos.`);
 for(const a of r.avisos)console.log('aviso: '+a);
 for(const p of r.problemas)console.log('PROBLEMA: '+p);
 console.log(r.problemas.length?'RESULTADO: VERIFICAR':'RESULTADO: OK (dados e arquivos; não cobre logins, regras, funções nem integrações)');
 process.exitCode=r.problemas.length?1:0;
}
