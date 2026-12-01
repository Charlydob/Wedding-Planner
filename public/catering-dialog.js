import {presentDialog} from './interface.js';
import {cateringReport,reportDefaults,reportFields,reportMetadata} from './catering.js';

export function openCatering({wedding,venue,layout,guests,esc,flash}){
  const modal=document.createElement('dialog'),opener=document.activeElement;
  modal.className='catering-dialog';document.body.append(modal);
  const people='Contiene personas confirmadas y asistentes asignados en este plano.';
  presentDialog(modal,{id:'catering-title',text:'Informe de catering'},
    '<p class="sub">'+people+'</p><div class="catering-config"><fieldset><legend>Formato</legend>'+
    [['pdf','PDF'],['xlsx','Excel'],['csv','CSV · avanzado']].map(([format,label])=>'<label><input type="radio" name="format" value="'+format+'"'+(format==='pdf'?' checked':'')+'>'+label+'</label>').join('')+
    '</fieldset><fieldset><legend>Contenido</legend>'+Object.entries(reportFields).map(([key,label])=>'<label><input type="checkbox" name="'+key+'"'+(reportDefaults[key]?' checked':'')+'>'+label+'</label>').join('')+
    '</fieldset></div><div class="catering-warnings" aria-live="polite"></div><section class="catering-preview" aria-label="Vista previa"></section>',
    '<button type="button" data-dialog-close>Cerrar</button>'+(navigator.share&&navigator.canShare?'<button type="button" data-share-report>Compartir</button>':'')+'<button type="submit" class="primary">Descargar</button>','data-catering-form');
  const form=modal.querySelector('form'),download=form.querySelector('button[type=submit]'),share=form.querySelector('[data-share-report]');
  const tools=import('./catering-files.js');
  const pdf=import('/vendor/jspdf.js');
  tools.catch(()=>{});pdf.catch(()=>{});
  let report;
  function render(){
    const fields=Object.fromEntries(Object.keys(reportFields).map(key=>[key,form.elements[key].checked]));
    report=cateringReport({wedding,venue,layout,guests,fields});
    download.disabled=!report.sections.length;if(share) share.disabled=download.disabled;
    const notices=[];
    if(fields.notes) notices.push('Las notas incluidas son las notas generales de Invitados. Revisa si contienen información privada antes de compartir.');
    if(report.missing) notices.push(report.missing+' '+(report.missing===1?'persona confirmada no tiene menú asignado.':'personas confirmadas no tienen menú asignado.'));
    if(report.omitted) notices.push('El informe omite alergias o intolerancias de '+report.omitted+' '+(report.omitted===1?'persona.':'personas.'));
    modal.querySelector('.catering-warnings').innerHTML=notices.map(text=>'<p>'+esc(text)+'</p>').join('');
    const cell=(tag,value)=>'<'+tag+'>'+esc(value??'')+'</'+tag+'>';
    modal.querySelector('.catering-preview').innerHTML='<h3>Vista previa</h3><dl>'+reportMetadata(report).map(([key,value])=>cell('dt',key)+cell('dd',value)).join('')+'</dl>'+
      report.sections.map(section=>'<h4>'+esc(section.title)+'</h4>'+(section.rows.length?'<div class="catering-table"><table><thead><tr>'+section.columns.map(label=>cell('th',label)).join('')+
      '</tr></thead><tbody>'+section.rows.slice(0,12).map(row=>'<tr>'+row.map(value=>cell('td',value)).join('')+'</tr>').join('')+'</tbody></table></div>'+
      (section.rows.length>12?'<p class="sub">La vista muestra 12 de '+section.rows.length+' filas. El archivo incluye todas.</p>':''):'<p class="sub">Sin registros en esta sección.</p>')).join('');
    modal.querySelector('.error').textContent='';
  }
  form.addEventListener('change',render);
  async function output(sharing){
    const format=form.elements.format.value,preview=report;
    if(!preview.sections.length) return;
    try{
      const {reportFile}=await tools;if(format==='pdf') await pdf;
      const file=reportFile(preview,format);
      if(sharing&&navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'Informe de catering'});return;}
      if(sharing){flash('Este dispositivo permite descargar el informe.');}
      const url=URL.createObjectURL(file),link=document.createElement('a');link.href=url;link.download=file.name;link.click();
      setTimeout(()=>URL.revokeObjectURL(url),3000);
    }catch(error){if(error.name!=='AbortError') modal.querySelector('.error').textContent=error.message;}
  }
  form.addEventListener('submit',event=>{event.preventDefault();output(false);});
  share?.addEventListener('click',()=>output(true));
  modal.addEventListener('close',()=>{modal.remove();if(opener?.isConnected) opener.focus({preventScroll:true});},{once:true});
  render();
}
