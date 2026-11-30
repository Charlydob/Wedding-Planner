import { DatabaseSync } from 'node:sqlite';

const [email,plan]=process.argv.slice(2);
if(typeof email!=='string'||!['free','pro'].includes(plan)) throw Error('Uso: node plan-admin.mjs correo free|pro');
const db=new DatabaseSync(process.env.DB_PATH??'data/wedding.sqlite');
try{
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
  const changed=db.prepare(`
    INSERT INTO preferences(user,theme,plan) SELECT id,'journey',? FROM users WHERE email=?
    ON CONFLICT(user) DO UPDATE SET plan=excluded.plan
  `).run(plan,email.trim().toLowerCase());
  if(!changed.changes) throw Error('No existe esa cuenta.');
  console.log('Plan actualizado.');
}finally{db.close();}
