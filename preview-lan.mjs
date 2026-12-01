import {fileURLToPath} from 'node:url';
const host=process.env.WEDDING_LAN_HOST;
if(!host||!process.env.WEDDING_LAN_KEY||!process.env.WEDDING_TLS_CERT||!process.env.WEDDING_TLS_KEY) throw Error('Configura IP privada, código y certificado antes de abrir la vista LAN.');
const port='3069';
Object.assign(process.env,{NODE_ENV:'development',HOST:host,PORT:port,APP_ORIGIN:'https://'+host+':'+port,
  DB_PATH:fileURLToPath(new URL('./data/iteration11-lan.sqlite',import.meta.url)),WEDDING_PREVIEW:'1'});
await import('./server.mjs');