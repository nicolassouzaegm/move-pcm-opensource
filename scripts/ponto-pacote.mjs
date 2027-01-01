// Pacote de custódia para conferência pelo titular. Nunca envia dados ao INPI.
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {writeFileSync,realpathSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,sep} from 'node:path'
const raiz=realpathSync(fileURLToPath(new URL('../',import.meta.url)))
const dir=realpathSync(process.argv[2]||'.')
if(dir===raiz||dir.startsWith(raiz+sep))throw Error('Informe uma pasta protegida fora do repositório.')
const git=(...args)=>execFileSync('git',args,{cwd:raiz,maxBuffer:20000000})
const commit=git('rev-parse','HEAD').toString().trim()
const {version}=JSON.parse(git('show',commit+':registrador/package.json'))
const arquivo='Move-Ponto-'+version+'-'+commit.slice(0,12)+'.zip'
const fontes=['registrador','src/ponto','supabase/functions/ponto-assinar','supabase/functions/ponto-fechar',
  'docs/sql/*-move-ponto*.sql','package.json','package-lock.json','public/logo-move.svg','scripts/ponto-pacote.mjs']
const itens=git('ls-tree','--name-only','-r',commit,'--',...fontes.filter(n=>!n.includes('*')),'docs/sql').toString()
  .split('\n').filter(n=>n&&(n.startsWith('docs/sql/')?/\/\d+-move-ponto[-.].*sql$/.test(n):true))
if(!itens.some(n=>n.startsWith('docs/sql/080-'))||itens.some(n=>!/[.](ts|tsx|mjs|css|svg|sql|json)$/.test(n)))throw Error('Revise a seleção de fontes.')
const pacote=git('archive','--format=zip','--prefix=Move-Ponto/',commit,'--',...itens)
const sha512=createHash('sha512').update(pacote).digest('hex')
const op={mode:0o600,flag:'wx'}
writeFileSync(join(dir,arquivo),pacote,op)
writeFileSync(join(dir,arquivo+'.json'),JSON.stringify({arquivo,commit,version,sha512,itens},null,2)+'\n',op)
console.log(sha512+'  '+arquivo)
