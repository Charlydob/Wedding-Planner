export const categories = ['Pazo','Catering','Oficiante','Música','Fotógrafo','Florista','Wedding planner','Otros'];
export const phases = ['Planificación','Contratación','Preparativos','Día de la boda','Después de la boda'];
export const states = ['Pendiente','Contactado','Respuesta','Visita o degustación agendada','Presupuesto recibido','Preseleccionado','Reservado','Contratado','Pagado','Descartado'];
export const committedStates = states.slice(6, 9);
export const rsvp = ['Pendiente','Confirmado','No asiste'];
export const fields = {
  wedding: {name:'Nombre',place:'Lugar',date:'Fecha',limit:'Presupuesto total (€)',headcount:'Invitados estimados'},
  supplier: {name:'Proveedor',category:'Categoría',state:'Estado',fixed:'Precio fijo (€)',per:'Precio por invitado (€)',minimum:'Mínimo de facturación (€)',extras:'Extras (€)',vat:'IVA (%)',deposit:'Anticipo previsto (€)',contract:'Importe acordado con IVA (€)',deadline:'Fecha límite',contact:'Contacto',availability:'Disponibilidad',capacity:'Capacidad',external:'Catering externo',compatible:'Caterings compatibles',conditions:'Condiciones',notes:'Notas'},
  task: {name:'Tarea',phase:'Fase',category:'Categoría',date:'Fecha límite',done:'Completada',notes:'Notas'},
  event: {name:'Evento',date:'Fecha',time:'Hora',place:'Lugar',notes:'Notas'},
  guest: {name:'Invitado',contact:'Contacto',rsvp:'RSVP',notes:'Notas'},
  payment: {name:'Concepto',supplier:'Proveedor',amount:'Importe (€)',date:'Fecha',notes:'Notas'},
  scenario: {name:'Nombre',headcount:'Invitados estimados',choices:'Alternativas'},
  file: {name:'Archivo',supplier:'Proveedor',content:'Contenido'}
};
export function quote(supplier, guests) {
  if (supplier.contract != null && committedStates.includes(supplier.state)) return Math.round(supplier.contract * 100);
  if (['fixed','per','minimum','extras'].every(key => supplier[key] == null)) return null;
  const base = Math.max(supplier.minimum ?? 0, (supplier.fixed ?? 0) + (supplier.per ?? 0) * guests);
  return Math.round((base + (supplier.extras ?? 0)) * (100 + (supplier.vat ?? 0)));
}
export function budget(suppliers, payments, wedding, scenario) {
  const guests = scenario?.headcount ?? wedding.headcount ?? 0;
  const selected = new Set(Object.values(scenario?.choices ?? {}));
  const active = suppliers.filter(s => committedStates.includes(s.state));
  const occupied = new Set(active.map(s => s.category));
  const estimates = suppliers.filter(s => !occupied.has(s.category) && selected.has(s.id) && s.state !== 'Descartado');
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
  return {estimated,committed,paid,pending,margin:wedding.limit == null ? null : Math.round(wedding.limit * 100) - projected, missing:[...active,...estimates].filter(s => quote(s,guests) == null).length};
}