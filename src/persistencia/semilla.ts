import { CATALOGO } from '../dominio/catalogo';
import { ejecutar, estadoVacio } from '../dominio/motor';
import type { Catalogo, DatosFormulario, EstadoApp } from '../dominio/tipos';

/**
 * Datos sintéticos que se cargan la primera vez que se abre la app.
 * Nueve inscripciones ficticias (E-0001 a E-0009) con emails de example.com.
 *
 * Reparto pensado para la demo:
 *  - Color completo: 3 de 3 → la lista arranca COMPLETA (se ve la leyenda «Lista completa»).
 *  - Alisado sin formol: 3 de 4 → queda UNA plaza (escenario del reto «cupo por servicio»).
 *  - Retoque de raíz, Reflejos y Balayage: una inscripción cada uno.
 *
 * Para reemplazarlos: editá esta lista (o vaciá el array para arrancar sin datos) y usá
 * «Reiniciar demo» en el pie, que borra SOLO las claves de esta app.
 */
export const INSCRIPCIONES_SEMILLA: { en: string; datos: DatosFormulario }[] = [
  { en: '2026-11-18T12:10:00.000Z', datos: d('Lucía Fernández', 'lucia.fernandez@example.com', 'color-completo', ['mar', 'jue'], 'manana') },
  { en: '2026-11-19T14:32:00.000Z', datos: d('Martina Gómez', 'martina.gomez@example.com', 'alisado', ['vie', 'sab'], 'tarde') },
  { en: '2026-11-21T13:05:00.000Z', datos: d('Valentina Ruiz', 'valentina.ruiz@example.com', 'reflejos', ['mie'], 'tarde') },
  { en: '2026-11-24T15:47:00.000Z', datos: d('Carolina Díaz', 'carolina.diaz@example.com', 'color-completo', ['sab'], 'manana', 'Tengo canas en la raíz.') },
  { en: '2026-11-26T11:20:00.000Z', datos: d('Sofía Benítez', 'sofia.benitez@example.com', 'alisado', ['mar', 'mie'], 'manana') },
  { en: '2026-11-28T18:02:00.000Z', datos: d('Julieta Acosta', 'julieta.acosta@example.com', 'balayage', ['jue', 'vie'], 'tarde') },
  { en: '2026-12-01T12:55:00.000Z', datos: d('Florencia Romero', 'florencia.romero@example.com', 'color-completo', ['mie', 'vie'], 'tarde') },
  { en: '2026-12-03T16:15:00.000Z', datos: d('Camila Sosa', 'camila.sosa@example.com', 'retoque-raiz', ['mar'], 'manana', 'Puedo con poca anticipación.') },
  { en: '2026-12-05T13:40:00.000Z', datos: d('Agustina Medina', 'agustina.medina@example.com', 'alisado', ['sab'], 'manana') },
];

function d(nombre: string, email: string, servicioId: string, dias: string[], franja: string, comentario = ''): DatosFormulario {
  return { nombre, email, servicioId, dias, franja, comentario };
}

/** Construye el estado inicial pasando cada alta por el motor de reglas (mismas validaciones que la app). */
export function crearEstadoSemilla(catalogo: Catalogo = CATALOGO, inscripciones = INSCRIPCIONES_SEMILLA): EstadoApp {
  let estado = estadoVacio(catalogo);
  inscripciones.forEach((item, i) => {
    const n = String(i + 1).padStart(2, '0');
    const salida = ejecutar(
      estado,
      {
        tipo: 'CONFIRMAR_INSCRIPCION',
        comandoId: `semilla-${n}`,
        revisionEsperada: estado.revision,
        versionCatalogo: catalogo.version,
        idTemporal: `tmp-semilla-${n}`,
        datos: item.datos,
      },
      item.en,
    );
    if (!salida.ok) throw new Error(`Dato sintético ${n} inválido: ${salida.rechazo.mensaje}`);
    estado = salida.estado;
  });
  return estado;
}
