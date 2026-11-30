export function mailEnabled(preview){
  return preview||!!(process.env.RESEND_API_KEY&&process.env.ACCOUNT_MAIL_FROM);
}
export async function sendAccountLink(email,link,purpose,preview){
  if(preview) return email.endsWith('@example.test')?link:undefined;
  const title={signup:'Crea tu cuenta de Cuaderno de boda',reset:'Recupera tu contraseña',verify:'Verifica tu correo'}[purpose];
  const response=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(7000),headers:{
    Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'
  },body:JSON.stringify({from:process.env.ACCOUNT_MAIL_FROM,to:[email],subject:title,text:title+'\n\n'+link+'\n\nEl enlace caduca en 30 minutos. Si no lo solicitaste, puedes ignorar este mensaje.'})});
  if(!response.ok) throw Error('El proveedor de correo no confirmó la entrega.');
}
