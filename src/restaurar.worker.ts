import {PGlite} from '@electric-sql/pglite';
import {restaurarCopia} from './domain/restaurar.mjs';
import esquema from '../docs/sql/esquema-tabelas.sql?raw';

self.onmessage=async(e:MessageEvent<Uint8Array>)=>{
 try{self.postMessage({ensaio:await restaurarCopia(e.data,esquema,PGlite)})}
 catch(x){self.postMessage({erro:String((x as {message?:string}).message??x)})}
};
