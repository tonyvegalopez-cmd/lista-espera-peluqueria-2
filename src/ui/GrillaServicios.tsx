import { formatearDuracion, formatearPrecio } from '../dominio/catalogo';
import { plazasRestantes } from '../dominio/consultas';
import { useServicio } from './useServicioApp';

export function GrillaServicios({ onElegir }: { onElegir: (servicioId: string) => void }) {
  const app = useServicio();
  const estado = app.obtenerEstado();

  return (
    <section aria-labelledby="titulo-servicios" className="mx-auto max-w-5xl px-4 pt-10">
      <h2 id="titulo-servicios" className="text-xl font-bold text-salon-900">
        Servicios con lista de espera
      </h2>
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {estado.catalogo.servicios.map((s) => {
          const quedan = plazasRestantes(estado, s.id);
          const completa = quedan === 0;
          return (
            <li
              key={s.id}
              data-testid={`servicio-${s.id}`}
              aria-disabled={completa}
              className={'tarjeta flex flex-col ' + (completa ? 'bg-stone-50 opacity-80' : '')}
            >
              <h3 className="text-lg font-semibold text-salon-900">{s.nombre}</h3>
              <p className="mt-1 text-sm text-stone-600">{s.descripcion}</p>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <div>
                  <dt className="text-stone-500">Duración</dt>
                  <dd className="font-medium">{formatearDuracion(s.duracionMin)}</dd>
                </div>
                <div>
                  <dt className="text-stone-500">Precio de ejemplo</dt>
                  <dd className="font-medium">{formatearPrecio(s.precioEjemplo)}</dd>
                </div>
              </dl>
              <div className="mt-4 flex flex-1 items-end justify-between gap-2">
                {completa ? (
                  <span data-testid="plazas" className="rounded-full bg-stone-200 px-3 py-1 text-sm font-semibold text-stone-700">
                    Lista completa
                  </span>
                ) : (
                  <span data-testid="plazas" className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-800" aria-live="polite">
                    {quedan === 1 ? 'Queda 1 lugar' : `Quedan ${quedan} lugares`}
                  </span>
                )}
                <button type="button" className="btn-texto inline-flex min-h-[44px] items-center px-2 disabled:no-underline disabled:opacity-50" disabled={completa} onClick={() => onElegir(s.id)}>
                  Elegir
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
