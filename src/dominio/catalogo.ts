import type { Catalogo, Dia, Franja } from './tipos';

/**
 * Catálogo de servicios de la demo.
 *
 * SUPUESTO: la ficha del encargo menciona "los cinco servicios del briefing" pero no los detalla.
 * Nombres, duraciones, precios de ejemplo y topes son una propuesta razonable para una peluquería
 * de color y alisado, y se cambian SOLO aquí (ver README, "Cambiar servicios, precios y topes").
 * Si cambiás topes o servicios, subí `version` para que los borradores viejos se revaliden.
 */
export const CATALOGO: Catalogo = {
  version: 1,
  moneda: 'ARS',
  servicios: [
    {
      id: 'color-completo',
      nombre: 'Color completo',
      descripcion: 'Coloración de raíz a puntas con diagnóstico previo.',
      duracionMin: 120,
      precioEjemplo: 38000,
      tope: 3,
    },
    {
      id: 'retoque-raiz',
      nombre: 'Retoque de raíz',
      descripcion: 'Color solo en el crecimiento, para mantener el tono.',
      duracionMin: 90,
      precioEjemplo: 24000,
      tope: 8,
    },
    {
      id: 'reflejos',
      nombre: 'Reflejos',
      descripcion: 'Mechas finas con papel y matización final.',
      duracionMin: 150,
      precioEjemplo: 45000,
      tope: 6,
    },
    {
      id: 'balayage',
      nombre: 'Balayage',
      descripcion: 'Aclarado a mano alzada con degradé natural.',
      duracionMin: 210,
      precioEjemplo: 62000,
      tope: 5,
    },
    {
      id: 'alisado',
      nombre: 'Alisado sin formol',
      descripcion: 'Alisado progresivo con productos libres de formol.',
      duracionMin: 180,
      precioEjemplo: 55000,
      tope: 4,
    },
  ],
};

export const NOMBRE_DIA: Record<Dia, string> = {
  mar: 'Martes',
  mie: 'Miércoles',
  jue: 'Jueves',
  vie: 'Viernes',
  sab: 'Sábado',
};

export const NOMBRE_FRANJA: Record<Franja, string> = {
  manana: 'Mañana',
  tarde: 'Tarde',
};

/** SUPUESTO: horario de ejemplo del salón (de martes a sábado). */
export const HORARIOS: { dia: string; manana: string; tarde: string }[] = [
  { dia: 'Martes a viernes', manana: '9:00 a 13:00', tarde: '16:00 a 20:00' },
  { dia: 'Sábado', manana: '9:00 a 14:00', tarde: 'Cerrado' },
];

export function formatearPrecio(valor: number): string {
  return '$ ' + valor.toLocaleString('es-AR', { maximumFractionDigits: 0 });
}

export function formatearDuracion(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
