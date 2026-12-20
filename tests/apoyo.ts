import { ejecutar, estadoVacio } from '../src/dominio/motor';
import type { Catalogo, DatosFormulario, EstadoApp, Reloj } from '../src/dominio/tipos';

/** Reloj fijo: siempre devuelve la misma hora. Las pruebas no dependen del día en que se corren. */
export const AHORA = '2026-12-09T15:00:00.000Z';
export function relojFijo(iso = AHORA): Reloj {
  return { ahora: () => iso };
}

/** Generador de ids determinista: id-0001, id-0002… */
export function generadorIds(prefijo = 'id') {
  let n = 0;
  return () => `${prefijo}${String(++n).padStart(4, '0')}`;
}

/** Catálogo de prueba, independiente del de la demo: dos servicios con tope 2. */
export const CATALOGO_PRUEBA: Catalogo = {
  version: 7,
  moneda: 'ARS',
  servicios: [
    { id: 'color', nombre: 'Color completo', descripcion: '', duracionMin: 120, precioEjemplo: 1000, tope: 2 },
    { id: 'alisado', nombre: 'Alisado sin formol', descripcion: '', duracionMin: 180, precioEjemplo: 2000, tope: 2 },
  ],
};

export function datos(nombre: string, email: string, servicioId: string, extra: Partial<DatosFormulario> = {}): DatosFormulario {
  return { nombre, email, servicioId, dias: ['mar'], franja: 'manana', comentario: '', ...extra };
}

/** Alta directa por el motor; falla la prueba si el motor rechaza. */
export function alta(estado: EstadoApp, d: DatosFormulario, comandoId: string, ahora = AHORA): EstadoApp {
  const s = ejecutar(
    estado,
    { tipo: 'CONFIRMAR_INSCRIPCION', comandoId, revisionEsperada: estado.revision, versionCatalogo: estado.catalogo.version, idTemporal: 'tmp-' + comandoId, datos: d },
    ahora,
  );
  if (!s.ok) throw new Error('alta rechazada: ' + s.rechazo.mensaje);
  return s.estado;
}

/**
 * Fixture aislada del caso «Cupo por servicio y cambio de lista»:
 * Color completo LLENO (2 de 2) y Alisado con UNA plaza libre (1 de 2, ocupada por E-0003).
 */
export function fixtureColorLlenoAlisadoUnaPlaza(): EstadoApp {
  let e = estadoVacio(CATALOGO_PRUEBA);
  e = alta(e, datos('Ana Pérez', 'ana@example.com', 'color'), 'f1');
  e = alta(e, datos('Bea López', 'bea@example.com', 'color'), 'f2');
  e = alta(e, datos('Cami Ruiz', 'cami@example.com', 'alisado'), 'f3');
  return e;
}
