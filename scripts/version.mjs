// Grava em dist/version.json o commit que gerou o build, para conferir o que está publicado.
import {execSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
const doAmbiente=process.env.WORKERS_CI_COMMIT_SHA||process.env.CF_PAGES_COMMIT_SHA||process.env.VERCEL_GIT_COMMIT_SHA||process.env.GITHUB_SHA;
let commit=doAmbiente;
if(!commit)try{commit=execSync('git rev-parse HEAD',{stdio:['ignore','pipe','ignore']}).toString().trim()}catch{commit='desconhecido'}
const {version,versaoPiloto}=JSON.parse(readFileSync(new URL('../registrador/package.json',import.meta.url),'utf8'));
const canal=process.env.VITE_PONTO_TESTE==='1'?{ambiente:'TESTE',registrador:versaoPiloto}:{ponto:version};
writeFileSync(new URL('../dist/version.json',import.meta.url),JSON.stringify({commit,...canal,builtAt:new Date().toISOString()},null,2)+'\n');
