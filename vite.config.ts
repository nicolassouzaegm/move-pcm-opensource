import {defineConfig} from 'vite';

// PGlite (ensaio de restauração) roda em worker ES e não pode ser pré-empacotado no modo de desenvolvimento.
export default defineConfig({worker:{format:'es'},optimizeDeps:{exclude:['@electric-sql/pglite']}});
