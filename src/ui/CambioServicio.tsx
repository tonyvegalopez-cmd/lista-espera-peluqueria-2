import { useState } from 'react';
import { buscarServicio, plazasRestantes, vigente } from '../dominio/consultas';
import type { Inscripcion } from '../dominio/tipos';
import { useServicio } from './useServicioApp';
import { textoError } from './textos';

/**
 * Cambio de lista de una inscripción confirmada. Envía UN comando: el motor revalida los dos cupos
 * y confirma o rechaza la operación entera. Un rechazo deja la inscripción como estaba.
 */
export function CambioServicio({ inscripcion, email }: { inscripcion: Inscripcion; email: string }) {
  const app = useServicio();
  const estado = app.obtenerEstado();
  const v = vigente(inscripcion);
  const [destino, setDestino] = useState('');
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [comandoId, setComandoId] = useState(() => 'cmd-cambio-' + Math.random().toString(36).slice(2, 10));
  const [revisionBase, setRevisionBase] = useState(estado.revision);

  if (v.estado !== 'activa') return <p className="text-sm text-stone-600">Esta inscripción está cancelada.</p>;

  function enviar() {
    if (!destino) {
      setMensaje({ tipo: 'error', texto: 'Elegí la lista a la que querés pasar.' });
      return;
    }
    const r = app.ejecutarComando({
      tipo: 'CAMBIAR_SERVICIO',
      comandoId,
      revisionEsperada: revisionBase,
      inscripcionId: inscripcion.id,
      servicioDestinoId: destino,
      solicitadoPor: email,
    });
    if (r.ok) {
      const res = r.resultado;
      if (res.tipo === 'SERVICIO_CAMBIADO') {
        const nombre = buscarServicio(app.obtenerEstado(), res.servicioDestinoId)?.nombre;
        setMensaje({ tipo: 'ok', texto: `Listo: ${res.codigo} pasó a ${nombre}. Tu lugar en la fila es el ${res.lugarEnFila}.` });
      }
      setDestino('');
      setComandoId('cmd-cambio-' + Math.random().toString(36).slice(2, 10));
      setRevisionBase(app.obtenerEstado().revision);
    } else {
      setMensaje({ tipo: 'error', texto: textoError(r) });
      // Nueva base para un próximo intento con los datos actuales (el rechazo no consumió el id).
      setRevisionBase(app.obtenerEstado().revision);
    }
  }

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium" htmlFor={`destino-${inscripcion.id}`}>
        Pasar a otra lista
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <select
          id={`destino-${inscripcion.id}`}
          className="campo sm:flex-1"
          value={destino}
          onChange={(e) => {
            setDestino(e.target.value);
            setMensaje(null);
          }}
        >
          <option value="">Elegí un servicio…</option>
          {estado.catalogo.servicios
            .filter((s) => s.id !== v.servicioId)
            .map((s) => {
              const q = plazasRestantes(estado, s.id);
              // Las listas llenas se muestran pero no se deshabilitan aquí: así se puede ver el rechazo del motor.
              return (
                <option key={s.id} value={s.id}>
                  {s.nombre} — {q === 0 ? 'Lista completa' : `quedan ${q}`}
                </option>
              );
            })}
        </select>
        <button type="button" className="btn-secundario" onClick={enviar}>
          Cambiar de lista
        </button>
      </div>
      {mensaje && (
        <p role={mensaje.tipo === 'error' ? 'alert' : 'status'} className={mensaje.tipo === 'error' ? 'text-sm text-red-700' : 'text-sm text-emerald-800'}>
          {mensaje.texto}
        </p>
      )}
    </div>
  );
}
