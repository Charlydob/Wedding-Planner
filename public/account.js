export function accountPage(root,api,esc){
  const fragment=new URLSearchParams(location.hash.slice(1));
  const linkPurpose=['signup','reset','verify'].find(key=>fragment.has(key));
  const token=linkPurpose?fragment.get(linkPurpose):null;
  if(token) history.replaceState(null,'','/cuenta');
  const purpose=linkPurpose??new URLSearchParams(location.search).get('modo')??'signup';
  const labels={signup:'Crear una cuenta',reset:'Recuperar contraseña',verify:'Verificar correo'};
  if(!Object.hasOwn(labels,purpose)) {location.replace('/');return;}
  root.innerHTML='<main class="auth panel" id="main"><p><a href="/">Volver al cuaderno</a></p><h1>'+labels[purpose]+'</h1>'+
    '<form id="account-email-form">'+(!token&&purpose!=='verify'?'<label>Correo<input name="email" type="email" required autocomplete="email"></label>':'')+
    (token&&purpose!=='verify'?'<label>Nueva contraseña<input name="password" type="password" minlength="12" maxlength="128" required autocomplete="new-password"></label>'+
      '<label>Confirmar contraseña<input name="confirmation" type="password" minlength="12" maxlength="128" required autocomplete="new-password"></label>':'')+
    '<p class="error" role="alert"></p><div class="actions"><button class="primary">'+(token?'Confirmar':'Enviar enlace')+'</button></div>'+
    '<div role="status" id="account-outcome"></div></form></main>';
  const form=root.querySelector('#account-email-form');
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=event.submitter;
    button.disabled=true;form.querySelector('.error').textContent='';
    try{
      const input={...Object.fromEntries(new FormData(form)),purpose,...(token?{token}:{})};
      const result=await api('/api/account/'+(token?'finish':'request'),'POST',input);
      const outcome=form.querySelector('#account-outcome');
      if(token){location.assign('/');return;}
      outcome.textContent='Si la cuenta admite la operación, recibirás un enlace en ese correo.';
      if(result.previewLink){
        const link=document.createElement('a');link.href=result.previewLink;link.textContent='Abrir correo simulado de prueba';
        outcome.append(document.createElement('br'),link);
      }
    }catch(error){form.querySelector('.error').textContent=error.message;}
    finally{button.disabled=false;}
  });
}
