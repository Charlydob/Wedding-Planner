import {serviceKey, supplierState, committedStates} from './model.js';

export function planningSummary(tasks, suppliers) {
  const decisions = [...new Set(suppliers.filter(supplier=>supplierState(supplier)!=='Descartado').map(serviceKey))];
  const decided = decisions.filter(category => suppliers.some(supplier =>
    serviceKey(supplier) === category && committedStates.includes(supplierState(supplier))
  ));
  const contracted = decisions.filter(category => suppliers.some(supplier =>
    serviceKey(supplier) === category && ['Contratado','Pagado'].includes(supplierState(supplier))
  ));
  const complete = tasks.filter(task => task.done).length;
  const steps = tasks.length + decisions.length;
  return {complete, decisions, decided, pending:decisions.filter(category => !contracted.includes(category)),
    steps, percent:steps ? Math.round((complete + decided.length) * 100 / steps) : null};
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
