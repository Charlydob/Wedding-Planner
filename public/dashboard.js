import {serviceKey, supplierState} from './model.js';

export function planningSummary(tasks, suppliers, required) {
  const defaults=suppliers.filter(supplier=>supplierState(supplier)!=='Descartado').map(serviceKey);
  const name=key=>key.trim().normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  const labels=typeof required==='string'&&required.trim()?required.split('\n').map(key=>key.trim()).filter(Boolean):defaults;
  const decisions=[...new Map(labels.map(key=>[name(key),defaults.find(existing=>name(existing)===name(key))??key])).values()];
  const contracted = decisions.filter(category => suppliers.some(supplier =>
    name(serviceKey(supplier)) === name(category) && ['Contratado','Pagado'].includes(supplierState(supplier))
  ));
  const complete = tasks.filter(task => task.done).length;
  const steps = tasks.length + decisions.length;
  return {complete, decisions, contracted, decided:contracted, pending:decisions.filter(category => !contracted.includes(category)),
    steps, percent:steps ? Math.round((complete + contracted.length) * 100 / steps) : null};
}

export function calendarDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return [values.year,values.month,values.day].join('-');
}

export function daysUntil(date, today) {
  if (!date) return null;
  return (Date.parse(date) - Date.parse(today))/86400000;
}
