import { useState } from 'react';
import { GrillaServicios } from './ui/GrillaServicios';
import { PieDemo } from './ui/Pie';
import { Encabezado, FranjaHorarios, PresentacionSalon } from './ui/Presentacion';
import { enfocarCampo, SeccionInscripcion, type Fase } from './ui/SeccionInscripcion';
import { useInstancia, useServicio, useSincronizarPestanas } from './ui/useServicioApp';
import { formularioVacio } from './dominio/validacion';

export default function App() {
  const app = useServicio();
  const { sinLocalStorage } = useInstancia();
  const [fase, setFase] = useState<Fase>('formulario');
  useSincronizarPestanas();

  const carga = app.obtenerCarga();

  function irAlFormulario(servicioId?: string) {
    if (servicioId) app.editarBorrador({ ...(app.obtenerBorrador()?.datos ?? formularioVacio()), servicioId });
    setFase('formulario');
    requestAnimationFrame(() => enfocarCampo('nombre'));
  }

  return (
    <>
      <Encabezado onAnotarme={() => irAlFormulario()} />
      <main>
        {(carga.avisos.length > 0 || sinLocalStorage) && (
          <div role="alert" className="mx-auto mt-4 max-w-5xl px-4">
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              {sinLocalStorage && <p>Este navegador no permite guardar datos: la demo funciona, pero se pierde al recargar.</p>}
              {carga.avisos.map((a, i) => (
                <p key={i}>{a}</p>
              ))}
            </div>
          </div>
        )}
        <PresentacionSalon />
        <GrillaServicios onElegir={(id) => irAlFormulario(id)} />
        <FranjaHorarios />
        <SeccionInscripcion fase={fase} setFase={setFase} />
      </main>
      <PieDemo />
    </>
  );
}
