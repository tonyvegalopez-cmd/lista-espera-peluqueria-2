import { HORARIOS } from '../dominio/catalogo';

export const NOMBRE_PRUEBA = 'Salón Ámbar';

export function Encabezado({ onAnotarme }: { onAnotarme: () => void }) {
  return (
    <header className="sticky top-0 z-10 border-b border-salon-100 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-lg font-bold text-salon-900">{NOMBRE_PRUEBA}</p>
          <p className="text-xs text-stone-500">Nombre de prueba</p>
        </div>
        <button type="button" className="btn-primario shrink-0" onClick={onAnotarme}>
          Anotarme
        </button>
      </div>
    </header>
  );
}

export function PresentacionSalon() {
  return (
    <section aria-labelledby="titulo-salon" className="mx-auto max-w-5xl px-4 pt-8">
      <h1 id="titulo-salon" className="text-2xl font-bold text-salon-900 sm:text-3xl">
        Lista de espera para color y alisado
      </h1>
      <div className="mt-4 space-y-3 text-base leading-relaxed text-stone-700">
        <p>
          Somos una peluquería de barrio en Paraná que trabaja sobre todo color, reflejos y alisado sin formol. Son servicios
          largos y la agenda se llena con semanas de anticipación, así que cuando se libera un turno se lo ofrecemos primero
          a quien está en la lista de espera de ese servicio.
        </p>
        <p>
          Anotate en el servicio que te interesa, contanos qué días y en qué franja te queda bien, y te damos un código y tu
          lugar en la fila. Respetamos el orden de llegada: quien se anotó antes, recibe el aviso antes.
        </p>
      </div>
    </section>
  );
}

export function FranjaHorarios() {
  return (
    <section aria-labelledby="titulo-horarios" className="mx-auto max-w-5xl px-4 pt-10">
      <h2 id="titulo-horarios" className="text-xl font-bold text-salon-900">
        Horarios del salón
      </h2>
      <div className="mt-3 overflow-hidden rounded-xl border border-salon-100 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-salon-100 text-salon-900">
            <tr>
              <th scope="col" className="px-3 py-2 font-semibold">Días</th>
              <th scope="col" className="px-3 py-2 font-semibold">Mañana</th>
              <th scope="col" className="px-3 py-2 font-semibold">Tarde</th>
            </tr>
          </thead>
          <tbody>
            {HORARIOS.map((h) => (
              <tr key={h.dia} className="border-t border-salon-100">
                <th scope="row" className="px-3 py-2 font-medium">{h.dia}</th>
                <td className="px-3 py-2">{h.manana}</td>
                <td className="px-3 py-2">{h.tarde}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-stone-500">Domingo y lunes cerrado. Horarios de ejemplo.</p>
    </section>
  );
}
