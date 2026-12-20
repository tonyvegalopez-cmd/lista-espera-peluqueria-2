import { formatearCodigo } from './consultas';
import { normalizarEmail, validarFormulario } from './validacion';
import type { EstadoApp } from './tipos';

/**
 * Verifica que un objeto desconocido sea un EstadoApp v2 íntegro.
 * Devuelve la lista de problemas (vacía = íntegro). Se usa al cargar, al migrar y al restaurar.
 */
export function validarEstado(e: unknown): string[] {
  const err: string[] = [];
  const add = (m: string) => {
    if (err.length < 25) err.push(m);
  };

  if (!e || typeof e !== 'object') return ['No es un objeto JSON.'];
  const s = e as Partial<EstadoApp>;

  if (s.schemaVersion !== 2) add(`schemaVersion debe ser 2 (es ${String(s.schemaVersion)}).`);
  for (const k of ['revision', 'secuenciaCodigo', 'secuenciaEntrada', 'secuenciaEvento'] as const) {
    if (!Number.isInteger(s[k]) || (s[k] as number) < 0) add(`${k} debe ser un entero ≥ 0.`);
  }
  if (!s.catalogo || !Array.isArray(s.catalogo.servicios) || !Number.isInteger(s.catalogo.version)) {
    add('Falta el catálogo de servicios o está mal formado.');
    return err;
  }
  const ids = new Set<string>();
  for (const sv of s.catalogo.servicios) {
    if (!sv || typeof sv.id !== 'string' || !sv.id) add('Hay un servicio sin id.');
    else if (ids.has(sv.id)) add(`Servicio duplicado: ${sv.id}.`);
    else ids.add(sv.id);
    if (!Number.isInteger(sv?.tope) || sv.tope < 1) add(`Tope inválido en ${sv?.id}.`);
    if (!Number.isFinite(sv?.precioEjemplo) || sv.precioEjemplo < 0) add(`Precio inválido en ${sv?.id}.`);
  }
  if (!Array.isArray(s.inscripciones)) add('inscripciones debe ser una lista.');
  if (!Array.isArray(s.ajustes)) add('ajustes debe ser una lista.');
  if (!Array.isArray(s.eventos)) add('eventos debe ser una lista.');
  if (!s.comandos || typeof s.comandos !== 'object' || Array.isArray(s.comandos)) add('comandos debe ser un objeto.');
  if (err.length) return err;

  const estado = s as EstadoApp;
  const idsIns = new Set<string>();
  const codigos = new Set<string>();
  const ordenes = new Set<number>();
  const activasPorServicio = new Map<string, number>();
  const emailsPorServicio = new Set<string>();

  for (const ins of estado.inscripciones) {
    const ref = ins?.codigo ?? ins?.id ?? '(sin id)';
    if (!ins || typeof ins.id !== 'string' || !ins.id) {
      add('Hay una inscripción sin id.');
      continue;
    }
    if (idsIns.has(ins.id)) add(`Id de inscripción duplicado: ${ins.id}.`);
    idsIns.add(ins.id);
    if (!Number.isInteger(ins.numero) || ins.numero < 1) add(`${ref}: número inválido.`);
    else {
      if (ins.codigo !== formatearCodigo(ins.numero)) add(`${ref}: el código no corresponde al número ${ins.numero}.`);
      if (ins.numero > estado.secuenciaCodigo) add(`${ref}: número mayor que la secuencia de códigos.`);
    }
    if (codigos.has(ins.codigo)) add(`Código duplicado: ${ins.codigo}.`);
    codigos.add(ins.codigo);
    if (!Array.isArray(ins.versiones) || ins.versiones.length === 0) {
      add(`${ref}: no tiene historial de versiones.`);
      continue;
    }
    ins.versiones.forEach((ver, idx) => {
      if (ver?.n !== idx + 1) add(`${ref}: las versiones no son correlativas.`);
    });
    const v = ins.versiones[ins.versiones.length - 1]?.valores;
    if (!v || typeof v !== 'object') {
      add(`${ref}: versión sin valores.`);
      continue;
    }
    const { errores } = validarFormulario(v, estado.catalogo);
    for (const [campo, msg] of Object.entries(errores)) add(`${ref}: ${campo} — ${msg}`);
    if (v.emailNormalizado !== normalizarEmail(v.email ?? '')) add(`${ref}: email normalizado incoherente.`);
    if (v.estado !== 'activa' && v.estado !== 'cancelada') add(`${ref}: estado desconocido.`);
    if (!Number.isInteger(v.ordenEntrada) || v.ordenEntrada < 1 || v.ordenEntrada > estado.secuenciaEntrada)
      add(`${ref}: orden de entrada fuera de rango.`);
    if (v.estado === 'activa') {
      if (ordenes.has(v.ordenEntrada)) add(`${ref}: orden de entrada repetido.`);
      ordenes.add(v.ordenEntrada);
      activasPorServicio.set(v.servicioId, (activasPorServicio.get(v.servicioId) ?? 0) + 1);
      const clave = v.servicioId + '|' + v.emailNormalizado;
      if (emailsPorServicio.has(clave)) add(`${ref}: email repetido en la lista ${v.servicioId}.`);
      emailsPorServicio.add(clave);
    }
  }

  for (const sv of estado.catalogo.servicios) {
    const n = activasPorServicio.get(sv.id) ?? 0;
    if (n > sv.tope) add(`La lista ${sv.id} tiene ${n} inscripciones activas y su tope es ${sv.tope}.`);
  }

  for (const aj of estado.ajustes) {
    const ins = estado.inscripciones.find((i) => i.id === aj?.inscripcionId);
    if (!ins) add(`Ajuste ${aj?.id}: apunta a una inscripción que no existe.`);
    else if (!ins.versiones.some((v) => v.n === aj.versionNueva) || !ins.versiones.some((v) => v.n === aj.versionAnterior))
      add(`Ajuste ${aj.id}: apunta a versiones que no existen.`);
  }

  const idsEv = new Set<string>();
  for (const ev of estado.eventos) {
    if (!ev || typeof ev.id !== 'string') add('Hay un evento sin id.');
    else if (idsEv.has(ev.id)) add(`Evento duplicado: ${ev.id}.`);
    else idsEv.add(ev.id);
  }

  return err;
}
