import type { EstadoApp, Inscripcion, Servicio, ValoresAplicados } from './tipos';

/** Valores vigentes de una inscripción (la última versión del historial). */
export function vigente(ins: Inscripcion): ValoresAplicados {
  return ins.versiones[ins.versiones.length - 1].valores;
}

export function buscarServicio(estado: EstadoApp, servicioId: string): Servicio | undefined {
  return estado.catalogo.servicios.find((s) => s.id === servicioId);
}

export function buscarInscripcion(estado: EstadoApp, inscripcionId: string): Inscripcion | undefined {
  return estado.inscripciones.find((i) => i.id === inscripcionId);
}

export function buscarPorCodigo(estado: EstadoApp, codigo: string): Inscripcion | undefined {
  const c = codigo.trim().toUpperCase();
  return estado.inscripciones.find((i) => i.codigo === c);
}

/** Inscripciones activas de un servicio, en el orden de la fila. */
export function filaDeServicio(estado: EstadoApp, servicioId: string): Inscripcion[] {
  return estado.inscripciones
    .filter((i) => {
      const v = vigente(i);
      return v.estado === 'activa' && v.servicioId === servicioId;
    })
    .sort((a, b) => vigente(a).ordenEntrada - vigente(b).ordenEntrada);
}

export function ocupadas(estado: EstadoApp, servicioId: string): number {
  return filaDeServicio(estado, servicioId).length;
}

/** Regla de cálculo: plazas restantes = tope − inscripciones activas del servicio (nunca negativo). */
export function plazasRestantes(estado: EstadoApp, servicioId: string): number {
  const s = buscarServicio(estado, servicioId);
  if (!s) return 0;
  return Math.max(0, s.tope - ocupadas(estado, servicioId));
}

export function listaCompleta(estado: EstadoApp, servicioId: string): boolean {
  return plazasRestantes(estado, servicioId) === 0;
}

/** Lugar en la fila (1 = primera persona). 0 si no está activa. */
export function lugarEnFila(estado: EstadoApp, inscripcionId: string): number {
  const ins = buscarInscripcion(estado, inscripcionId);
  if (!ins) return 0;
  const v = vigente(ins);
  if (v.estado !== 'activa') return 0;
  return filaDeServicio(estado, v.servicioId).findIndex((i) => i.id === inscripcionId) + 1;
}

export function emailYaAnotado(
  estado: EstadoApp,
  servicioId: string,
  emailNormalizado: string,
  excluirId?: string,
): boolean {
  return filaDeServicio(estado, servicioId).some(
    (i) => i.id !== excluirId && vigente(i).emailNormalizado === emailNormalizado,
  );
}

export interface ResumenServicio {
  servicioId: string;
  nombre: string;
  tope: number;
  activas: number;
  restantes: number;
  /** Porcentaje de ocupación; null cuando no hay inscripciones (no se muestra "0 %"). */
  ocupacionPct: number | null;
}

export interface Resumen {
  revision: number;
  totalInscripciones: number;
  totalActivas: number;
  totalCanceladas: number;
  ultimoCodigo: string | null;
  porServicio: ResumenServicio[];
}

/** Resumen calculado SOLO a partir de los registros. Se usa en pantalla y en la copia exportada. */
export function resumen(estado: EstadoApp): Resumen {
  const porServicio = estado.catalogo.servicios.map((s) => {
    const activas = ocupadas(estado, s.id);
    return {
      servicioId: s.id,
      nombre: s.nombre,
      tope: s.tope,
      activas,
      restantes: Math.max(0, s.tope - activas),
      ocupacionPct: activas === 0 ? null : Math.round((activas / s.tope) * 100),
    };
  });
  const totalActivas = estado.inscripciones.filter((i) => vigente(i).estado === 'activa').length;
  return {
    revision: estado.revision,
    totalInscripciones: estado.inscripciones.length,
    totalActivas,
    totalCanceladas: estado.inscripciones.length - totalActivas,
    ultimoCodigo: estado.secuenciaCodigo > 0 ? formatearCodigo(estado.secuenciaCodigo) : null,
    porServicio,
  };
}

export function formatearCodigo(numero: number): string {
  return 'E-' + String(numero).padStart(4, '0');
}
