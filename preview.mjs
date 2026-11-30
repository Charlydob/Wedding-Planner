import { fileURLToPath } from 'node:url';

Object.assign(process.env,{
  NODE_ENV:'development',
  HOST:'127.0.0.1',
  PORT:'3058',
  APP_ORIGIN:'http://127.0.0.1:3058',
  DB_PATH:fileURLToPath(new URL('./data/v2-preview.sqlite',import.meta.url)),
  WEDDING_PREVIEW:'1'
});
await import('./server.mjs');