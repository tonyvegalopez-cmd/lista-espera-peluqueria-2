import type { ResultadoAccion } from '../app/servicioApp';

export function textoError(r: Exclude<ResultadoAccion, { ok: true }>): string {
  if (r.tipo === 'rechazo') return r.rechazo.mensaje;
  return r.mensaje;
}

export function fechaHora(iso: string): string {
  try {
    return new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return iso;
  }
}
