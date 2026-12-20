import { resumen, type Resumen } from '../dominio/consultas';
import { huella, jsonCanonico } from '../dominio/huella';
import { validarEstado } from '../dominio/integridad';
import { clonar } from '../dominio/motor';
import type { EstadoApp } from '../dominio/tipos';
import { esV1, migrarV1aV2 } from './migracion';

export const FORMATO_COPIA = 'kodarvia.lista-espera.copia';

export interface Copia {
  formato: typeof FORMATO_COPIA;
  schemaVersion: 2;
  exportadaEn: string;
  /** Huella del campo `estado`: detecta copias editadas a mano o truncadas. */
  huella: string;
  /** Resumen calculado de los registros: se concilia al restaurar. */
  resumen: Resumen;
  estado: EstadoApp;
}

export function crearCopia(estado: EstadoApp, ahora: string): Copia {
  return {
    formato: FORMATO_COPIA,
    schemaVersion: 2,
    exportadaEn: ahora,
    huella: huella(estado),
    resumen: resumen(estado),
    estado: clonar(estado),
  };
}

export function exportarCopia(estado: EstadoApp, ahora: string): string {
  return JSON.stringify(crearCopia(estado, ahora), null, 2);
}

export type AnalisisCopia =
  | {
      ok: true;
      /** Estado que quedaría si se confirma. Todavía NO se guardó nada. */
      estadoPropuesto: EstadoApp;
      resumen: Resumen;
      /** Revisión actual sobre la que se hizo el análisis (para confirmar sin pisar cambios). */
      revisionBase: number;
      origen: 'copia_v2' | 'estado_v1';
    }
  | { ok: false; errores: string[] };

/**
 * Valida una copia ANTES de restaurarla. No escribe nada.
 * Acepta una copia v2 exportada por esta app o un estado v1 (que se migra).
 * Si algo no cuadra, rechaza la copia entera: nunca hay restauración parcial.
 */
export function analizarCopia(texto: string, actual: EstadoApp, ahora: string): AnalisisCopia {
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    return { ok: false, errores: ['El archivo no es JSON válido.'] };
  }

  let candidato: EstadoApp;
  let origen: 'copia_v2' | 'estado_v1';

  if (esV1(datos)) {
    const m = migrarV1aV2(datos, actual.catalogo, ahora);
    if (!m.ok) return { ok: false, errores: ['La copia v1 no se puede migrar:', ...m.errores] };
    candidato = m.estado;
    origen = 'estado_v1';
  } else {
    const c = datos as Partial<Copia>;
    if (!c || typeof c !== 'object' || c.formato !== FORMATO_COPIA) {
      return { ok: false, errores: ['No es una copia de esta app (falta formato «' + FORMATO_COPIA + '»).'] };
    }
    if (c.schemaVersion === undefined || c.schemaVersion === null) return { ok: false, errores: ['La copia no indica su versión (falta «schemaVersion»).'] };
    if (c.schemaVersion !== 2) return { ok: false, errores: [`Versión de copia no soportada: ${String(c.schemaVersion)}.`] };
    const problemas = validarEstado(c.estado);
    if (problemas.length) return { ok: false, errores: ['La copia tiene datos inconsistentes:', ...problemas] };
    const estado = c.estado as EstadoApp;
    if (c.huella !== huella(estado)) {
      return { ok: false, errores: ['La huella no coincide: la copia fue modificada o está incompleta.'] };
    }
    if (!c.resumen || jsonCanonico(c.resumen) !== jsonCanonico(resumen(estado))) {
      return { ok: false, errores: ['El resumen de la copia no concilia con sus registros.'] };
    }
    if (huella(estado.catalogo) !== huella(actual.catalogo)) {
      return {
        ok: false,
        errores: [
          `La copia usa otro catálogo de servicios (versión ${estado.catalogo.version}; la app usa la ${actual.catalogo.version}). ` +
            'Restaurala con el mismo catálogo o actualizá el catálogo primero.',
        ],
      };
    }
    candidato = clonar(estado);
    origen = 'copia_v2';
  }

  // La restauración es una escritura más: sube la revisión por encima de la actual
  // (invalida borradores y pestañas abiertas) y deja constancia en el historial.
  const propuesto = clonar(candidato);
  propuesto.revision = Math.max(actual.revision, candidato.revision) + 1;
  propuesto.secuenciaEvento += 1;
  propuesto.eventos.push({
    id: 'ev-' + String(propuesto.secuenciaEvento).padStart(6, '0'),
    revision: propuesto.revision,
    en: ahora,
    tipo: 'EstadoRestaurado',
    comandoId: null,
    inscripcionId: null,
    detalle: { origen, inscripciones: propuesto.inscripciones.length, revisionAnterior: actual.revision },
  });

  const finales = validarEstado(propuesto);
  if (finales.length) return { ok: false, errores: finales };
  return { ok: true, estadoPropuesto: propuesto, resumen: resumen(propuesto), revisionBase: actual.revision, origen };
}
