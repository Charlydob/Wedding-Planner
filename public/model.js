export const categories = ['Pazo','Catering','Oficiante','Música','Fotógrafo','Florista','Wedding planner','Vestuario','Belleza','Joyería','Decoración','Entretenimiento','Repostería','Transporte','Alojamiento','Papelería y regalos','Luna de miel','Otros'];
export const phases = ['Planificación','Contratación','Preparativos','Día de la boda','Después de la boda'];
export const states = ['Pendiente','Contactado','Respuesta','Visita o degustación agendada','Presupuesto recibido','Preseleccionado','Reservado','Contratado','Pagado','Descartado'];
export const committedStates = states.slice(6, 9);
export const rsvp = ['Pendiente','Confirmado','No asiste'];
export const fields = {
  wedding: {name:'Nombre',place:'Lugar',date:'Fecha',limit:'Presupuesto total (€)',headcount:'Invitados estimados',fromRsvp:'Presupuestar con personas confirmadas por RSVP',requiredServices:'Servicios necesarios (uno por línea)',coverId:'Fotografía'},
  supplier: {name:'Proveedor',category:'Categoría',service:'Servicio dentro de la categoría',state:'Estado histórico',contactStage:'Contacto',negotiationStage:'Negociación',bookingStage:'Contratación',paymentStage:'Pago',source:'Fuente',catalogId:'Proveedor del catálogo',location:'Ubicación',includes:'Servicios incluidos (clave por línea)',fixed:'Precio fijo (€)',per:'Precio por invitado (€)',minimum:'Mínimo de facturación (€)',extras:'Extras (€)',vat:'IVA (%)',deposit:'Anticipo previsto (€)',contract:'Importe acordado con IVA (€)',deadline:'Fecha límite',contact:'Contacto',availability:'Disponibilidad',capacity:'Capacidad',external:'Catering externo',compatible:'Caterings compatibles',exclusive:'Exclusividad',lodging:'Alojamiento del espacio',rain:'Plan de lluvia',specialty:'Especialidad o formato',conditions:'Condiciones',notes:'Notas'},
  task: {name:'Tarea',phase:'Fase',category:'Categoría',date:'Fecha límite',done:'Completada',notes:'Notas'},
  event: {name:'Evento',eventType:'Tipo',date:'Fecha',time:'Hora',place:'Lugar',notes:'Notas'},
  guest: {name:'Invitado',contact:'Contacto',rsvp:'RSVP',notes:'Notas'},
  payment: {name:'Concepto',supplier:'Proveedor',amount:'Importe (€)',date:'Fecha',notes:'Notas'},
  scenario: {name:'Nombre',headcount:'Invitados estimados',choices:'Alternativas'},
  file: {name:'Archivo',supplier:'Proveedor',content:'Contenido'}
};
export const serviceKey = supplier => supplier.service ? supplier.category+' / '+supplier.service : supplier.category;
export function supplierState(supplier) {
  const booking=supplier.bookingStage;
  if(booking==='Descartado') return 'Descartado';
  if(booking==='Sin decisión') return supplier.negotiationStage==='Oferta recibida'?'Presupuesto recibido':supplier.contactStage||'Pendiente';
  if(supplier.paymentStage==='Pagado'&&['Reservado','Contratado'].includes(booking??supplier.state)) return 'Pagado';
  return booking??supplier.state;
}
export const includedServices = supplier => (supplier.includes??'').split(/\n|;/).map(item=>item.trim()).filter(Boolean);
export function quote(supplier, guests) {
  if (supplier.contract != null && committedStates.includes(supplierState(supplier))) return Math.round(supplier.contract * 100);
  if (['fixed','per','minimum','extras'].every(key => supplier[key] == null) || supplier.per>0&&guests==null) return null;
  const cents=value=>BigInt(Math.round((value??0)*100));
  const variable=cents(supplier.fixed)+cents(supplier.per)*BigInt(guests??0);
  const minimum=cents(supplier.minimum);
  const taxable=(variable>minimum?variable:minimum)+cents(supplier.extras);
  return Number((taxable*(10000n+cents(supplier.vat))+5000n)/10000n);
}
export function venueWarnings(venue,catering,guests) {
  const warnings=[];
  if(venue?.capacity!=null&&guests!=null&&guests>venue.capacity) warnings.push('El número de personas supera el aforo del espacio.');
  if(venue&&catering){
    const normalize=value=>value.trim().normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
    const names=(venue.compatible??'').split(/[;,\n]/).map(normalize).filter(Boolean);
    const match=names.includes(normalize(catering.name));
    if(venue.external==='No'&&!match) warnings.push('El espacio no admite catering externo y este proveedor no figura en su lista de compatibles.');
    else if(venue.external!=='Sí'&&!match) warnings.push('Confirma con el espacio que este catering es compatible.');
    else if(venue.external==='Sí'&&names.length&&!match) warnings.push('El espacio acepta catering externo, pero este proveedor no figura en la lista registrada.');
  }
  return warnings;
}
export function budget(suppliers, payments, wedding, scenario) {
  const guests = scenario?.headcount ?? wedding.headcount ?? null;
  const selected = new Set(Object.values(scenario?.choices ?? {}));
  const active = suppliers.filter(s => committedStates.includes(supplierState(s)));
  const occupied = new Set(active.map(serviceKey));
  const proposed = suppliers.filter(s => !occupied.has(serviceKey(s)) && selected.has(s.id) && supplierState(s) !== 'Descartado');
  const covered = new Set(active.flatMap(includedServices));
  const estimates = [];
  let pendingOffers = proposed;
  while (pendingOffers.length) {
    pendingOffers = pendingOffers.filter(s=>!covered.has(serviceKey(s)));
    if (!pendingOffers.length) break;
    const independent = pendingOffers.filter(candidate=>!pendingOffers.some(other=>other!==candidate&&includedServices(other).includes(serviceKey(candidate))));
    const selectedOffers = independent.length?independent:[pendingOffers[0]];
    estimates.push(...selectedOffers);
    selectedOffers.flatMap(includedServices).forEach(group=>covered.add(group));
    pendingOffers = pendingOffers.filter(item=>!selectedOffers.includes(item));
  }
  const sum = list => list.reduce((total, s) => total + (quote(s, guests) ?? 0), 0);
  const committed = sum(active);
  const paidBySupplier = new Map();
  for (const payment of payments) {
    paidBySupplier.set(payment.supplier, (paidBySupplier.get(payment.supplier) ?? 0) + Math.round(payment.amount * 100));
  }
  const paid = [...paidBySupplier.values()].reduce((total,value) => total + value, 0);
  const remainder = s => Math.max(0, (quote(s, guests) ?? 0) - (paidBySupplier.get(s.id) ?? 0));
  const pending = active.reduce((total,s) => total + remainder(s), 0);
  const estimated = committed + sum(estimates);
  const projected = paid + pending + estimates.reduce((total,s) => total + remainder(s), 0);
  const normalize=key=>key.trim().normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  const represented=new Set([...active,...estimates].flatMap(s=>[serviceKey(s),...includedServices(s)]).map(normalize));
  const unquoted=[...new Set((wedding.requiredServices??'').split('\n').map(normalize).filter(Boolean))].filter(key=>!represented.has(key)).length;
  return {estimated,committed,paid,pending,margin:wedding.limit == null ? null : Math.round(wedding.limit * 100) - projected,
    missing:unquoted+[...active,...estimates].filter(s => quote(s,guests) == null).length};
}