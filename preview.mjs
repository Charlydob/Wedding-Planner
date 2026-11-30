import { fileURLToPath } from 'node:url';

const port=process.env.WEDDING_PREVIEW_PORT??'3064';
if(!/^\d{4,5}$/.test(port)||Number(port)>65535) throw new Error('Puerto de preview inválido.');
Object.assign(process.env,{
  NODE_ENV:'development',
  HOST:'127.0.0.1',
  PORT:port,
  APP_ORIGIN:'http://127.0.0.1:'+port,
  DB_PATH:fileURLToPath(new URL('./data/iteration09-preview.sqlite',import.meta.url)),
  WEDDING_PREVIEW:'1'
});
await import('./server.mjs');