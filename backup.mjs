import { DatabaseSync, backup } from 'node:sqlite';
import { chmodSync, existsSync, renameSync, rmSync } from 'node:fs';

process.umask(0o077);
const source = process.env.DB_PATH ?? 'data/wedding.sqlite';
const destination = process.argv[2];
if (!destination || existsSync(destination)) throw new Error('Indica un destino nuevo para la copia.');
const temporary = destination + '.partial';
if (existsSync(temporary)) throw new Error('Ya existe un archivo temporal con ese nombre.');
const db = new DatabaseSync(source,{readOnly:true});
try {
  await backup(db,temporary);
  const snapshot = new DatabaseSync(temporary,{readOnly:true});
  try {
    if (snapshot.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('La copia no pasó la comprobación de integridad.');
  } finally {snapshot.close();}
  chmodSync(temporary,0o600);
  renameSync(temporary,destination);
} finally {
  db.close();
  rmSync(temporary,{force:true});
}
