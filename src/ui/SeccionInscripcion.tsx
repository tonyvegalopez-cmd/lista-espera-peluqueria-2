import { useEffect, useMemo, useRef, useState } from 'react';
import type { ResultadoAccion } from '../app/servicioApp';
import { formatearDuracion, formatearPrecio, NOMBRE_DIA, NOMBRE_FRANJA } from '../dominio/catalogo';
import { buscarInscripcion, buscarServicio, emailYaAnotado, lugarEnFila, ocupadas, plazasRestantes, vigente } from '../dominio/consultas';
import { DIAS, FRANJAS, type DatosFormulario, type Dia, type Franja, type ResultadoComando } from '../dominio/tipos';
import { formularioVacio, LIMITES, normalizarEmail, validarFormulario, type ErroresCampos } from '../dominio/validacion';
import { CambioServicio } from './CambioServicio';
import { textoError } from './textos';
import { useServicio } from './useServicioApp';

export type Fase = 'formulario' | 'revision' | 'confirmada';

type Confirmacion = Extract<ResultadoComando, { tipo: 'INSCRIPCION_CONFIRMADA' }> & { email: string };

const ORDEN_CAMPOS: (keyof DatosFormulario)[] = ['nombre', 'email', 'servicioId', 'dias', 'franja', 'comentario'];

export function enfocarCampo(campo: keyof DatosFormulario) {
  const id = campo === 'dias' ? 'campo-dias-mar' : campo === 'franja' ? 'campo-franja-manana' : `campo-${campo}`;
  const el = document.getElementById(id);
  if (el) {
    el.scrollIntoView({ block: 'center' });
    (el as HTMLElement).focus({ preventScroll: true });
  }
}

export function SeccionInscripcion({ fase, setFase }: { fase: Fase; setFase: (f: Fase) => void }) {
  const app = useServicio();
  const estado = app.obtenerEstado();
  const borrador = app.obtenerBorrador();
  const datos = borrador?.datos ?? formularioVacio();

  const [tocados, setTocados] = useState<Set<string>>(new Set());
  const [intentado, setIntentado] = useState(false);
  const [erroresMotor, setErroresMotor] = useState<ErroresCampos>({});
  const [aviso, setAviso] = useState<{ texto: string; reintentarBase?: boolean } | null>(null);
  // Lleva el aviso a la vista: si falla el guardado al pulsar Confirmar (abajo),
  // el aviso aparece arriba de la tarjeta y sin esto quedaba fuera de pantalla.
  const refAviso = useRef<HTMLDivElement | HTMLParagraphElement | null>(null);
  useEffect(() => {
    if (!aviso || !refAviso.current) return;
    refAviso.current.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    refAviso.current.focus?.({ preventScroll: true });
  }, [aviso]);
  const [confirmacion, setConfirmacion] = useState<Confirmacion | null>(null);
  const [enviando, setEnviando] = useState(false);

  const errores = useMemo(() => {
    const { errores: e } = validarFormulario(datos, estado.catalogo);
    if (!e.servicioId && datos.servicioId && plazasRestantes(estado, datos.servicioId) === 0) e.servicioId = 'Lista completa: elegí otro servicio.';
    const em = normalizarEmail(datos.email);
    if (!e.email && !e.servicioId && datos.servicioId && emailYaAnotado(estado, datos.servicioId, em)) {
      e.email = `Este email ya está en la lista de ${buscarServicio(estado, datos.servicioId)?.nombre}.`;
    }
    return { ...e, ...erroresMotor };
  }, [datos, estado, erroresMotor]);

  const visible = (c: keyof DatosFormulario) => (intentado || tocados.has(c) || c in erroresMotor ? errores[c] : undefined);

  function cambiar<K extends keyof DatosFormulario>(campo: K, valor: DatosFormulario[K]) {
    app.editarBorrador({ ...datos, [campo]: valor });
    if (campo in erroresMotor) {
      const { [campo]: _quitado, ...resto } = erroresMotor;
      setErroresMotor(resto);
    }
    setAviso(null);
  }

  const tocar = (c: string) => setTocados((t) => new Set(t).add(c));

  function irARevision(e: React.FormEvent) {
    e.preventDefault();
    setIntentado(true);
    const primero = ORDEN_CAMPOS.find((c) => errores[c]);
    if (primero) {
      enfocarCampo(primero);
      return;
    }
    app.prepararRevision();
    setAviso(null);
    setFase('revision');
    requestAnimationFrame(() => document.getElementById('formulario')?.scrollIntoView({ block: 'start' }));
  }

  function confirmar() {
    if (enviando) return;
    setEnviando(true);
    const email = normalizarEmail(datos.email);
    let r: ResultadoAccion;
    try {
      r = app.confirmarBorrador();
    } finally {
      setEnviando(false);
    }
    if (r.ok) {
      if (r.resultado.tipo === 'INSCRIPCION_CONFIRMADA') setConfirmacion({ ...r.resultado, email });
      setIntentado(false);
      setTocados(new Set());
      setErroresMotor({});
      setAviso(null);
      setFase('confirmada');
      return;
    }
    if (r.tipo === 'rechazo' && r.rechazo.campos) {
      setErroresMotor(r.rechazo.campos as ErroresCampos);
      setAviso({ texto: r.rechazo.mensaje });
      setFase('formulario');
      const primero = ORDEN_CAMPOS.find((c) => r.tipo === 'rechazo' && r.rechazo.campos?.[c]);
      if (primero) requestAnimationFrame(() => enfocarCampo(primero));
      return;
    }
    const reintentarBase = r.tipo === 'rechazo' && (r.rechazo.codigo === 'REVISION_DESACTUALIZADA' || r.rechazo.codigo === 'CATALOGO_DESACTUALIZADO');
    setAviso({ texto: textoError(r), reintentarBase });
  }

  const servicio = buscarServicio(estado, datos.servicioId);

  return (
    <section id="formulario" aria-labelledby="titulo-form" className="mx-auto max-w-5xl scroll-mt-20 px-4 pt-10">
      <div className="tarjeta">
        {fase === 'formulario' && (
          <form noValidate onSubmit={irARevision} aria-labelledby="titulo-form">
            <h2 id="titulo-form" className="text-xl font-bold text-salon-900">
              Anotarme en la lista de espera
            </h2>
            <p className="mt-1 text-sm text-stone-600">Los campos con * son obligatorios. Lo que escribís se guarda como borrador en este navegador.</p>
            {aviso && (
              <p ref={refAviso as React.RefObject<HTMLParagraphElement>} tabIndex={-1} role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 focus:outline-none">
                {aviso.texto}
              </p>
            )}

            <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Campo id="campo-nombre" etiqueta="Nombre *" error={visible('nombre')}>
                <input
                  id="campo-nombre"
                  className={'campo ' + (visible('nombre') ? 'campo-error' : '')}
                  value={datos.nombre}
                  maxLength={80}
                  autoComplete="name"
                  aria-invalid={!!visible('nombre')}
                  aria-describedby={visible('nombre') ? 'campo-nombre-error' : undefined}
                  onChange={(e) => cambiar('nombre', e.target.value)}
                  onBlur={() => tocar('nombre')}
                />
              </Campo>
              <Campo id="campo-email" etiqueta="Email *" error={visible('email')}>
                <input
                  id="campo-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  className={'campo ' + (visible('email') ? 'campo-error' : '')}
                  value={datos.email}
                  aria-invalid={!!visible('email')}
                  aria-describedby={visible('email') ? 'campo-email-error' : undefined}
                  onChange={(e) => cambiar('email', e.target.value)}
                  onBlur={() => tocar('email')}
                />
              </Campo>

              <Campo id="campo-servicioId" etiqueta="Servicio *" error={visible('servicioId')} ancho>
                <select
                  id="campo-servicioId"
                  className={'campo ' + (visible('servicioId') ? 'campo-error' : '')}
                  value={datos.servicioId}
                  aria-invalid={!!visible('servicioId')}
                  aria-describedby={visible('servicioId') ? 'campo-servicioId-error' : undefined}
                  onChange={(e) => cambiar('servicioId', e.target.value)}
                  onBlur={() => tocar('servicioId')}
                >
                  <option value="">Elegí un servicio…</option>
                  {estado.catalogo.servicios.map((s) => {
                    const q = plazasRestantes(estado, s.id);
                    return (
                      <option key={s.id} value={s.id} disabled={q === 0}>
                        {s.nombre} — {q === 0 ? 'Lista completa' : q === 1 ? 'queda 1 lugar' : `quedan ${q} lugares`}
                      </option>
                    );
                  })}
                </select>
              </Campo>

              <fieldset className="sm:col-span-2" aria-describedby={visible('dias') ? 'campo-dias-error' : undefined}>
                <legend className="text-sm font-medium">Días que te sirven * <span className="font-normal text-stone-500">(al menos uno)</span></legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {DIAS.map((d) => {
                    const marcado = datos.dias.includes(d);
                    return (
                      <label
                        key={d}
                        className={
                          'flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ' +
                          (marcado ? 'border-salon-500 bg-salon-50 font-semibold text-salon-900' : 'border-stone-300 bg-white')
                        }
                      >
                        <input
                          id={`campo-dias-${d}`}
                          type="checkbox"
                          className="h-4 w-4 accent-salon-700"
                          checked={marcado}
                          onChange={() => {
                            const nuevos = marcado ? datos.dias.filter((x) => x !== d) : DIAS.filter((x) => x === d || datos.dias.includes(x));
                            cambiar('dias', nuevos);
                            tocar('dias');
                          }}
                        />
                        {NOMBRE_DIA[d as Dia]}
                      </label>
                    );
                  })}
                </div>
                {visible('dias') && <p id="campo-dias-error" className="error-campo">{visible('dias')}</p>}
              </fieldset>

              <fieldset className="sm:col-span-2" aria-describedby={visible('franja') ? 'campo-franja-error' : undefined}>
                <legend className="text-sm font-medium">Franja *</legend>
                <div className="mt-2 flex gap-2">
                  {FRANJAS.map((f) => (
                    <label
                      key={f}
                      className={
                        'flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-sm ' +
                        (datos.franja === f ? 'border-salon-500 bg-salon-50 font-semibold text-salon-900' : 'border-stone-300 bg-white')
                      }
                    >
                      <input
                        id={`campo-franja-${f}`}
                        type="radio"
                        name="franja"
                        className="h-4 w-4 accent-salon-700"
                        checked={datos.franja === f}
                        onChange={() => {
                          cambiar('franja', f);
                          tocar('franja');
                        }}
                      />
                      {NOMBRE_FRANJA[f as Franja]}
                    </label>
                  ))}
                </div>
                {visible('franja') && <p id="campo-franja-error" className="error-campo">{visible('franja')}</p>}
              </fieldset>

              <Campo id="campo-comentario" etiqueta="Comentario (opcional)" error={visible('comentario')} ancho>
                <textarea
                  id="campo-comentario"
                  rows={3}
                  className={'campo ' + (visible('comentario') ? 'campo-error' : '')}
                  value={datos.comentario}
                  aria-invalid={!!visible('comentario')}
                  aria-describedby={'campo-comentario-contador' + (visible('comentario') ? ' campo-comentario-error' : '')}
                  onChange={(e) => cambiar('comentario', e.target.value)}
                  onBlur={() => tocar('comentario')}
                />
                <p id="campo-comentario-contador" className={'mt-1 text-right text-xs ' + (datos.comentario.length > LIMITES.comentarioMax ? 'font-semibold text-red-700' : 'text-stone-500')}>
                  {datos.comentario.length}/{LIMITES.comentarioMax}
                </p>
              </Campo>
            </div>

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {borrador && (
                <button
                  type="button"
                  className="btn-texto self-center sm:mr-auto"
                  onClick={() => {
                    app.descartarBorrador();
                    setIntentado(false);
                    setTocados(new Set());
                    setErroresMotor({});
                    setAviso(null);
                  }}
                >
                  Borrar lo escrito
                </button>
              )}
              <button type="submit" className="btn-primario">
                Revisar mi inscripción
              </button>
            </div>
          </form>
        )}

        {fase === 'revision' && (
          <div aria-labelledby="titulo-revision">
            <h2 id="titulo-revision" className="text-xl font-bold text-salon-900">
              Revisá antes de confirmar
            </h2>
            <p className="mt-1 text-sm text-stone-600">Todavía no ocupaste ningún lugar. Al confirmar se guarda una sola vez.</p>
            {aviso && (
              <div ref={refAviso as React.RefObject<HTMLDivElement>} tabIndex={-1} role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 focus:outline-none">
                <p>{aviso.texto}</p>
                {aviso.reintentarBase && (
                  <button
                    type="button"
                    className="btn-texto mt-2"
                    onClick={() => {
                      app.prepararRevision();
                      setAviso(null);
                    }}
                  >
                    Actualizar con los datos actuales
                  </button>
                )}
              </div>
            )}
            <dl className="mt-4 divide-y divide-salon-100 rounded-xl border border-salon-100">
              <Fila etiqueta="Nombre" valor={datos.nombre.trim()} campo="nombre" onEditar={(c) => volverAlCampo(c)} />
              <Fila etiqueta="Email" valor={normalizarEmail(datos.email)} campo="email" onEditar={(c) => volverAlCampo(c)} />
              <Fila
                etiqueta="Servicio"
                valor={servicio ? `${servicio.nombre} · ${formatearDuracion(servicio.duracionMin)}` : '—'}
                campo="servicioId"
                onEditar={(c) => volverAlCampo(c)}
              />
              <Fila etiqueta="Días" valor={DIAS.filter((d) => datos.dias.includes(d)).map((d) => NOMBRE_DIA[d]).join(', ')} campo="dias" onEditar={(c) => volverAlCampo(c)} />
              <Fila etiqueta="Franja" valor={NOMBRE_FRANJA[datos.franja as Franja] ?? '—'} campo="franja" onEditar={(c) => volverAlCampo(c)} />
              {datos.comentario.trim() && <Fila etiqueta="Comentario" valor={datos.comentario.trim()} campo="comentario" onEditar={(c) => volverAlCampo(c)} />}
              {servicio && (
                <>
                  <Fila etiqueta="Importe de ejemplo" valor={`${formatearPrecio(servicio.precioEjemplo)} (no se cobra nada ahora)`} />
                  <Fila
                    etiqueta="Tu lugar si confirmás"
                    valor={plazasRestantes(estado, servicio.id) === 0 ? 'Lista completa' : `${ocupadas(estado, servicio.id) + 1}.º en la fila · quedan ${plazasRestantes(estado, servicio.id)}`}
                  />
                </>
              )}
            </dl>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn-secundario" onClick={() => volverAlCampo(null)}>
                Volver
              </button>
              <button type="button" className="btn-primario" disabled={enviando} onClick={confirmar}>
                Confirmar
              </button>
            </div>
          </div>
        )}

        {fase === 'confirmada' && confirmacion && (
          <PanelConfirmacion confirmacion={confirmacion} onOtra={() => setFase('formulario')} />
        )}
        {fase === 'confirmada' && !confirmacion && (
          <div>
            <p>No hay una confirmación reciente.</p>
            <button type="button" className="btn-primario mt-3" onClick={() => setFase('formulario')}>
              Anotarme
            </button>
          </div>
        )}
      </div>
    </section>
  );

  function volverAlCampo(campo: keyof DatosFormulario | null) {
    setAviso(null);
    setFase('formulario');
    if (campo) requestAnimationFrame(() => enfocarCampo(campo));
  }
}

function PanelConfirmacion({ confirmacion, onOtra }: { confirmacion: Confirmacion; onOtra: () => void }) {
  const app = useServicio();
  const estado = app.obtenerEstado();
  const ins = buscarInscripcion(estado, confirmacion.inscripcionId);
  const servicioActual = ins ? buscarServicio(estado, vigente(ins).servicioId) : undefined;
  const lugar = ins ? lugarEnFila(estado, ins.id) : confirmacion.lugarEnFila;

  return (
    <div role="status" aria-labelledby="titulo-confirmacion">
      <h2 id="titulo-confirmacion" className="text-xl font-bold text-salon-900">
        ¡Listo! Ya estás en la lista
      </h2>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Dato etiqueta="Tu código" valor={confirmacion.codigo} grande testid="codigo-confirmacion" />
        <Dato etiqueta="Lugar en la fila" valor={`${lugar}.º`} grande testid="lugar-confirmacion" />
        <Dato etiqueta="Servicio" valor={servicioActual?.nombre ?? '—'} />
      </div>
      <p className="mt-4 text-sm text-stone-600">
        Guardá el código. Cuando se libere un turno de ese servicio, avisamos en el orden de la fila.
      </p>
      {ins && (
        <div className="mt-5 rounded-xl border border-salon-100 bg-salon-50 p-4">
          <p className="mb-2 text-sm font-semibold text-salon-900">¿Te equivocaste de servicio?</p>
          <CambioServicio inscripcion={ins} email={confirmacion.email} />
        </div>
      )}
      <div className="mt-6 flex justify-end">
        <button type="button" className="btn-secundario" onClick={onOtra}>
          Anotar a otra persona
        </button>
      </div>
    </div>
  );
}

function Campo({ id, etiqueta, error, ancho, children }: { id: string; etiqueta: string; error?: string; ancho?: boolean; children: React.ReactNode }) {
  return (
    <div className={ancho ? 'sm:col-span-2' : ''}>
      <label htmlFor={id} className="text-sm font-medium">
        {etiqueta}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="error-campo">
          {error}
        </p>
      )}
    </div>
  );
}

function Fila({ etiqueta, valor, campo, onEditar }: { etiqueta: string; valor: string; campo?: keyof DatosFormulario; onEditar?: (c: keyof DatosFormulario) => void }) {
  return (
    <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
      <dt className="text-sm text-stone-500 sm:w-48">{etiqueta}</dt>
      <dd className="flex-1 break-words font-medium">{valor}</dd>
      {campo && onEditar && (
        <button type="button" className="btn-texto self-start sm:self-auto" onClick={() => onEditar(campo)} aria-label={`Editar ${etiqueta.toLowerCase()}`}>
          Editar
        </button>
      )}
    </div>
  );
}

function Dato({ etiqueta, valor, grande, testid }: { etiqueta: string; valor: string; grande?: boolean; testid?: string }) {
  return (
    <div className="rounded-xl border border-salon-100 bg-white p-3">
      <p className="text-xs uppercase tracking-wide text-stone-500">{etiqueta}</p>
      <p data-testid={testid} className={grande ? 'text-2xl font-bold text-salon-900' : 'font-semibold'}>
        {valor}
      </p>
    </div>
  );
}
