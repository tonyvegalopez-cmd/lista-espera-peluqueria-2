import { useState } from 'react';
import { buscarPorCodigo, resumen, vigente } from '../dominio/consultas';
import { normalizarEmail } from '../dominio/validacion';
import type { AnalisisCopia } from '../persistencia/copia';
import { CLAVES } from '../persistencia/repositorio';
import { CambioServicio } from './CambioServicio';
import { fechaHora } from './textos';
import { useInstancia, useServicio } from './useServicioApp';

/** Pie de la demo: indicadores, gestión por código, copia de seguridad y herramientas de prueba. Sin pantallas adicionales. */
export function PieDemo() {
  return (
    <footer className="mx-auto mt-12 max-w-5xl px-4 pb-16">
      <div className="rounded-2xl border border-dashed border-salon-300 bg-white/70 p-4 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-salon-700">Zona de demo</p>
        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Indicadores />
          <GestionPorCodigo />
          <CopiaSeguridad />
          <Herramientas />
        </div>
        <p className="mt-6 text-xs text-stone-500">
          Datos guardados en este navegador, clave <code className="rounded bg-stone-100 px-1">{CLAVES.estado}</code>. Todos los nombres y
          emails son ficticios (example.com). Precios de ejemplo.
        </p>
      </div>
    </footer>
  );
}

function Indicadores() {
  const app = useServicio();
  const r = resumen(app.obtenerEstado());
  return (
    <section aria-labelledby="t-ind">
      <h3 id="t-ind" className="font-semibold text-salon-900">Resumen de las listas</h3>
      <table className="mt-2 w-full text-sm">
        <thead>
          <tr className="text-left text-stone-500">
            <th className="py-1 font-medium">Servicio</th>
            <th className="py-1 text-right font-medium">Anotadas</th>
            <th className="py-1 text-right font-medium">Ocupación</th>
          </tr>
        </thead>
        <tbody>
          {r.porServicio.map((s) => (
            <tr key={s.servicioId} className="border-t border-stone-100">
              <td className="py-1">{s.nombre}</td>
              <td className="py-1 text-right tabular-nums">
                {s.activas} de {s.tope}
              </td>
              <td className="py-1 text-right tabular-nums">{s.ocupacionPct === null ? <span className="text-stone-400">Sin inscripciones</span> : `${s.ocupacionPct} %`}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-stone-300 font-semibold">
            <td className="py-1">Total activas</td>
            <td className="py-1 text-right tabular-nums">{r.totalActivas}</td>
            <td />
          </tr>
        </tfoot>
      </table>
      <p className="mt-1 text-xs text-stone-500">
        Último código: {r.ultimoCodigo ?? '—'} · canceladas: {r.totalCanceladas} · revisión {r.revision}
      </p>
    </section>
  );
}

function GestionPorCodigo() {
  const app = useServicio();
  const [codigo, setCodigo] = useState('');
  const [email, setEmail] = useState('');
  const [encontrada, setEncontrada] = useState<{ id: string; email: string } | null>(null);
  const [error, setError] = useState('');

  function buscar(e: React.FormEvent) {
    e.preventDefault();
    const ins = buscarPorCodigo(app.obtenerEstado(), codigo);
    if (!ins || vigente(ins).emailNormalizado !== normalizarEmail(email)) {
      setEncontrada(null);
      setError('No encontramos una inscripción con ese código y ese email.');
      return;
    }
    setError('');
    setEncontrada({ id: ins.id, email: normalizarEmail(email) });
  }

  const ins = encontrada ? app.buscarInscripcion(encontrada.id) : undefined;
  const v = ins ? vigente(ins) : undefined;

  return (
    <section aria-labelledby="t-ges">
      <h3 id="t-ges" className="font-semibold text-salon-900">Cambiar de lista con tu código</h3>
      <form onSubmit={buscar} className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[8rem_1fr_auto]">
        <label className="sr-only" htmlFor="ges-codigo">Código</label>
        <input id="ges-codigo" className="campo mt-0" placeholder="E-0002" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
        <label className="sr-only" htmlFor="ges-email">Email</label>
        <input id="ges-email" className="campo mt-0" type="email" placeholder="tu@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn-secundario" type="submit">Buscar</button>
      </form>
      {error && <p role="alert" className="error-campo">{error}</p>}
      {ins && v && encontrada && (
        <div className="mt-3 rounded-xl bg-salon-50 p-3 text-sm">
          <p>
            <strong>{ins.codigo}</strong> · {v.nombre} · {app.obtenerEstado().catalogo.servicios.find((s) => s.id === v.servicioId)?.nombre} · versión {ins.versiones.length}
          </p>
          <div className="mt-2">
            <CambioServicio key={ins.id} inscripcion={ins} email={encontrada.email} />
          </div>
        </div>
      )}
      <p className="mt-2 text-xs text-stone-500">Prueba del reto: E-0002 / martina.gomez@example.com → Color completo.</p>
    </section>
  );
}

function CopiaSeguridad() {
  const app = useServicio();
  const [texto, setTexto] = useState('');
  const [analisis, setAnalisis] = useState<AnalisisCopia | null>(null);
  const [mensaje, setMensaje] = useState('');

  function exportar() {
    const json = app.exportar();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lista-espera-copia-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMensaje('Copia descargada. También podés copiarla desde «Ver JSON».');
    setTexto('');
  }

  async function leerArchivo(f: File | undefined) {
    if (!f) return;
    const t = await f.text();
    setTexto(t);
    setAnalisis(app.analizarRestauracion(t));
    setMensaje('');
  }

  return (
    <section aria-labelledby="t-copia">
      <h3 id="t-copia" className="font-semibold text-salon-900">Copia de seguridad (JSON)</h3>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="btn-secundario" onClick={exportar}>Exportar copia</button>
        <button type="button" className="btn-texto" onClick={() => setTexto(app.exportar())}>Ver JSON</button>
      </div>
      <label className="mt-3 block text-sm font-medium" htmlFor="copia-archivo">Restaurar desde un archivo o pegando el JSON</label>
      <input id="copia-archivo" type="file" accept="application/json,.json" className="mt-1 block w-full text-sm" onChange={(e) => leerArchivo(e.target.files?.[0])} />
      <textarea
        aria-label="JSON de la copia"
        className="campo mt-2 font-mono text-xs"
        rows={4}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          setAnalisis(null);
        }}
        placeholder='{"formato": "kodarvia.lista-espera.copia", …}'
      />
      <button type="button" className="btn-secundario mt-2" disabled={!texto.trim()} onClick={() => setAnalisis(app.analizarRestauracion(texto))}>
        Validar copia
      </button>
      {analisis && !analisis.ok && (
        <div role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p className="font-semibold">Copia rechazada. No se restauró nada.</p>
          <ul className="mt-1 list-disc pl-5">
            {analisis.errores.slice(0, 6).map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {analisis && analisis.ok && (
        <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <p className="font-semibold">Copia válida{analisis.origen === 'estado_v1' ? ' (formato v1, se migrará)' : ''}.</p>
          <p>
            Se restaurarán {analisis.resumen.totalInscripciones} inscripciones ({analisis.resumen.totalActivas} activas). Último código: {analisis.resumen.ultimoCodigo ?? '—'}. Reemplaza los datos actuales.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="btn-primario"
              onClick={() => {
                const r = app.confirmarRestauracion(analisis);
                setMensaje(r.ok ? 'Copia restaurada.' : r.mensaje);
                setAnalisis(null);
                if (r.ok) setTexto('');
              }}
            >
              Confirmar restauración
            </button>
            <button type="button" className="btn-secundario" onClick={() => setAnalisis(null)}>Cancelar</button>
          </div>
        </div>
      )}
      {mensaje && <p role="status" className="mt-2 text-sm text-stone-700">{mensaje}</p>}
    </section>
  );
}

function Herramientas() {
  const app = useServicio();
  const { almacen } = useInstancia();
  const [servicioId, setServicioId] = useState('alisado');
  const [fallo, setFallo] = useState(almacen.fallar);
  const [msg, setMsg] = useState('');
  const [confirmarReinicio, setConfirmarReinicio] = useState(false);
  const servicios = app.obtenerEstado().catalogo.servicios;

  return (
    <section aria-labelledby="t-herr">
      <h3 id="t-herr" className="font-semibold text-salon-900">Herramientas de prueba</h3>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="herr-servicio">Servicio</label>
        <select id="herr-servicio" className="campo mt-0 sm:flex-1" value={servicioId} onChange={(e) => setServicioId(e.target.value)}>
          {servicios.map((s) => (
            <option key={s.id} value={s.id}>{s.nombre}</option>
          ))}
        </select>
        <button type="button" className="btn-secundario" onClick={() => setMsg(`Se cancelaron ${app.vaciarLista(servicioId)} inscripciones (quedan en el historial).`)}>
          Vaciar lista
        </button>
        <button type="button" className="btn-secundario" onClick={() => setMsg(`Se agregaron ${app.llenarLista(servicioId)} inscripciones de prueba.`)}>
          Llenar lista
        </button>
      </div>
      <label className="mt-3 flex min-h-[44px] items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="h-4 w-4 accent-salon-700"
          checked={fallo}
          onChange={(e) => {
            almacen.fallar = e.target.checked;
            setFallo(e.target.checked);
          }}
        />
        Simular fallo de guardado (localStorage lleno)
      </label>
      <div className="mt-2">
        {!confirmarReinicio ? (
          <button type="button" className="btn-texto" onClick={() => setConfirmarReinicio(true)}>Reiniciar demo…</button>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Se borran solo las claves de esta app y vuelven los 9 datos de ejemplo.</span>
            <button
              type="button"
              className="btn-primario"
              onClick={() => {
                app.reiniciarDemo();
                setConfirmarReinicio(false);
                setMsg('Demo reiniciada.');
              }}
            >
              Reiniciar
            </button>
            <button type="button" className="btn-secundario" onClick={() => setConfirmarReinicio(false)}>Cancelar</button>
          </div>
        )}
      </div>
      {msg && <p role="status" className="mt-2 text-sm text-stone-700">{msg}</p>}
      <UltimosMovimientos />
    </section>
  );
}

function UltimosMovimientos() {
  const app = useServicio();
  const ev = app.obtenerEstado().eventos.slice(-4).reverse();
  if (ev.length === 0) return null;
  return (
    <details className="mt-3 text-xs text-stone-600">
      <summary className="cursor-pointer font-medium">Últimos movimientos</summary>
      <ul className="mt-1 space-y-1">
        {ev.map((e) => (
          <li key={e.id}>
            {fechaHora(e.en)} · {e.tipo} · rev. {e.revision}
          </li>
        ))}
      </ul>
    </details>
  );
}
