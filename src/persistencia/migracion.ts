import { formatearCodigo } from '../dominio/consultas';
import { validarEstado } from '../dominio/integridad';
import { estadoVacio } from '../dominio/motor';
import { normalizarEmail, validarFormulario } from '../dominio/validacion';
import type { Catalogo, Dia, EstadoApp, Franja } from '../dominio/tipos';

/**
 * Esquema v1 (formato anterior, plano):
 * {
 *   "version": 1,
 *   "inscripciones": [
 *     { "id": "a1", "codigo": "E-0001", "servicio": "Alisado sin formol", "nombre": "…", "email": "…",
 *       "dias": ["martes", "sábado"], "franja": "mañana", "comentario": "…", "fecha": "2026-11-01T10:00:00Z" }
 *   ]
 * }
 * Diferencias con v2: el servicio va por NOMBRE, los días y la franja en texto largo, no hay historial,
 * ni revisión, ni registro de comandos, y el orden de la fila se deduce de la fecha.
 */
export interface InscripcionV1 {
  id: string;
  codigo: string;
  servicio: string;
  nombre: string;
  email: string;
  dias: string[];
  franja: string;
  comentario?: string;
  fecha: string;
}

export interface EstadoV1 {
  version: 1;
  inscripciones: InscripcionV1[];
}

const DIA_V1: Record<string, Dia> = {
  martes: 'mar',
  miercoles: 'mie',
  'miércoles': 'mie',
  jueves: 'jue',
  viernes: 'vie',
  sabado: 'sab',
  'sábado': 'sab',
};

const FRANJA_V1: Record<string, Franja> = { manana: 'manana', 'mañana': 'manana', tarde: 'tarde' };

export function esV1(x: unknown): x is EstadoV1 {
  return !!x && typeof x === 'object' && (x as { version?: unknown }).version === 1;
}

export type ResultadoMigracion = { ok: true; estado: EstadoApp } | { ok: false; errores: string[] };

/**
 * Migra v1 → v2. Todo o nada: si una sola inscripción no se puede migrar, no se devuelve estado.
 * Conserva ids y códigos. Cada inscripción migrada queda con una versión de origen «migracion».
 */
export function migrarV1aV2(datos: unknown, catalogo: Catalogo, ahora: string): ResultadoMigracion {
  const errores: string[] = [];
  if (!esV1(datos) || !Array.isArray(datos.inscripciones)) return { ok: false, errores: ['No es un estado v1 válido (falta version: 1 o la lista de inscripciones).'] };

  const ids = new Set<string>();
  const filas = datos.inscripciones.map((x, i) => {
    const ref = x?.codigo || x?.id || `posición ${i + 1}`;
    if (!x || typeof x !== 'object') {
      errores.push(`${ref}: no es un objeto.`);
      return null;
    }
    if (typeof x.id !== 'string' || !x.id) errores.push(`${ref}: falta el id.`);
    else if (ids.has(x.id)) errores.push(`${ref}: id duplicado.`);
    else ids.add(x.id);
    const m = /^E-(\d{4,})$/.exec(String(x.codigo ?? ''));
    if (!m) errores.push(`${ref}: código con formato inválido.`);
    const numero = m ? parseInt(m[1], 10) : 0;
    const servicio = catalogo.servicios.find((s) => s.nombre.toLowerCase() === String(x.servicio ?? '').trim().toLowerCase());
    if (!servicio) errores.push(`${ref}: el servicio «${x.servicio}» no existe en el catálogo actual.`);
    const dias = Array.isArray(x.dias) ? x.dias.map((dd) => DIA_V1[String(dd).trim().toLowerCase()] ?? String(dd)) : [];
    const franja = FRANJA_V1[String(x.franja ?? '').trim().toLowerCase()] ?? String(x.franja ?? '');
    const fecha = typeof x.fecha === 'string' && !Number.isNaN(Date.parse(x.fecha)) ? new Date(x.fecha).toISOString() : null;
    if (!fecha) errores.push(`${ref}: fecha inválida.`);
    const form = {
      nombre: String(x.nombre ?? ''),
      email: String(x.email ?? ''),
      servicioId: servicio?.id ?? '',
      dias,
      franja,
      comentario: String(x.comentario ?? ''),
    };
    const { errores: ef, limpios } = validarFormulario(form, catalogo);
    for (const [campo, msg] of Object.entries(ef)) if (campo !== 'servicioId' || servicio) errores.push(`${ref}: ${campo} — ${msg}`);
    return limpios && fecha && m ? { x, numero, fecha, limpios } : null;
  });

  if (errores.length > 0) return { ok: false, errores };

  const validas = filas.filter((f): f is NonNullable<typeof f> => f !== null);
  const estado = estadoVacio(catalogo);
  estado.revision = 1;
  estado.secuenciaEvento = 1;
  const eventoId = 'ev-000001';
  estado.eventos.push({
    id: eventoId,
    revision: 1,
    en: ahora,
    tipo: 'EstadoMigrado',
    comandoId: null,
    inscripcionId: null,
    detalle: { desde: 1, hasta: 2, inscripciones: validas.length },
  });

  const enOrden = [...validas].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.numero - b.numero);
  enOrden.forEach((f, i) => {
    estado.inscripciones.push({
      id: f.x.id,
      codigo: formatearCodigo(f.numero),
      numero: f.numero,
      confirmadaEn: f.fecha,
      versiones: [
        {
          n: 1,
          en: ahora,
          origen: 'migracion',
          eventoId,
          valores: { ...f.limpios, emailNormalizado: normalizarEmail(f.limpios.email), ordenEntrada: i + 1, estado: 'activa' },
        },
      ],
    });
  });
  estado.inscripciones.sort((a, b) => a.numero - b.numero);
  estado.secuenciaEntrada = enOrden.length;
  estado.secuenciaCodigo = enOrden.reduce((max, f) => Math.max(max, f.numero), 0);

  const problemas = validarEstado(estado);
  if (problemas.length > 0) return { ok: false, errores: problemas };
  return { ok: true, estado };
}
