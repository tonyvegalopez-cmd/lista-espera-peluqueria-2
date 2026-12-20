import { DIAS, FRANJAS } from './tipos';
import type { Catalogo, DatosFormulario, DatosInscripcion, Dia, Franja } from './tipos';

export const LIMITES = {
  nombreMin: 2,
  nombreMax: 60,
  comentarioMax: 300,
} as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Regla de comparación de emails: sin espacios (en ningún lugar) y en minúsculas. */
export function normalizarEmail(email: string): string {
  return email.replace(/\s+/g, '').toLowerCase();
}

export function formularioVacio(): DatosFormulario {
  return { nombre: '', email: '', servicioId: '', dias: [], franja: '', comentario: '' };
}

export type ErroresCampos = Partial<Record<keyof DatosFormulario, string>>;

/**
 * Valida el formulario campo por campo. Devuelve los errores (vacío = válido)
 * y, si es válido, los datos limpios.
 */
export function validarFormulario(
  datos: DatosFormulario,
  catalogo: Catalogo,
): { errores: ErroresCampos; limpios: DatosInscripcion | null } {
  const errores: ErroresCampos = {};

  const nombre = (datos.nombre ?? '').trim().replace(/\s+/g, ' ');
  if (nombre.length === 0) errores.nombre = 'Escribí tu nombre.';
  else if (nombre.length < LIMITES.nombreMin) errores.nombre = `El nombre necesita al menos ${LIMITES.nombreMin} caracteres.`;
  else if (nombre.length > LIMITES.nombreMax) errores.nombre = `El nombre admite hasta ${LIMITES.nombreMax} caracteres.`;

  const email = normalizarEmail(datos.email ?? '');
  if (email.length === 0) errores.email = 'Escribí tu email.';
  else if (!EMAIL_RE.test(email)) errores.email = 'El email no tiene un formato válido (ejemplo: nombre@dominio.com).';

  const servicio = catalogo.servicios.find((s) => s.id === datos.servicioId);
  if (!datos.servicioId) errores.servicioId = 'Elegí un servicio.';
  else if (!servicio) errores.servicioId = 'Ese servicio no tiene lista de espera.';

  const diasValidos = Array.isArray(datos.dias) ? datos.dias.filter((d): d is Dia => (DIAS as readonly string[]).includes(d)) : [];
  const diasUnicos = DIAS.filter((d) => diasValidos.includes(d));
  if (!Array.isArray(datos.dias) || datos.dias.length === 0) errores.dias = 'Marcá al menos un día (de martes a sábado).';
  else if (diasValidos.length !== datos.dias.length) errores.dias = 'Solo se puede elegir de martes a sábado.';

  if (!datos.franja) errores.franja = 'Elegí mañana o tarde.';
  else if (!(FRANJAS as readonly string[]).includes(datos.franja)) errores.franja = 'La franja debe ser mañana o tarde.';

  const comentario = (datos.comentario ?? '').trim();
  if ((datos.comentario ?? '').length > LIMITES.comentarioMax)
    errores.comentario = `El comentario admite hasta ${LIMITES.comentarioMax} caracteres.`;

  if (Object.keys(errores).length > 0) return { errores, limpios: null };

  return {
    errores,
    limpios: {
      nombre,
      email,
      servicioId: servicio!.id,
      dias: diasUnicos,
      franja: datos.franja as Franja,
      comentario,
    },
  };
}
