// Monta a carga de deploy para o Supabase sem gravar nem publicar artefatos.
import {build} from 'esbuild'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const raiz=fileURLToPath(new URL('../',import.meta.url))
const pkg=JSON.parse(readFileSync(raiz+'package.json','utf8'))
const versoes={...pkg.dependencies,...pkg.devDependencies}
const interno=process.argv.includes('--interno')
const funcao=process.argv.includes('--fechar')?'fechar':'assinar'
const name=(interno?'ponto-interno-':'ponto-')+funcao
const {outputFiles}=await build({
  absWorkingDir:raiz,entryPoints:['supabase/functions/ponto-'+funcao+'/index.ts'],bundle:true,platform:'neutral',target:'es2022',format:'esm',
  write:false,loader:{'.svg':'text'},minifyWhitespace:true,minifySyntax:true,
  define:{MOVE_PONTO_INTERNO:JSON.stringify(interno)},
  plugins:[{name:'npm',setup(b){
    b.onResolve({filter:/^[^./]/},({path})=>{
      if(path.startsWith('node:'))return {path,external:true}
      if(!/^\d+\.\d+\.\d+$/.test(versoes[path]))throw Error('Fixe a versão de '+path)
      return {path:'npm:'+path+'@'+versoes[path],external:true}
    })
  }}]
})
const content=outputFiles[0].text
if(process.argv.includes('--fonte'))process.stdout.write(content)
else process.stdout.write(JSON.stringify({name,entrypoint_path:'index.ts',verify_jwt:false,files:[{name:'index.ts',content}]}))
