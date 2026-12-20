import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import App from '../src/App';
import { crearServicioApp } from '../src/app/servicioApp';
import { almacenConFallos, almacenMemoria } from '../src/persistencia/repositorio';
import { ContextoApp, type Instancia } from '../src/ui/useServicioApp';
import { generadorIds, relojFijo } from './apoyo';

beforeAll(() => {
  // jsdom no implementa scroll ni requestAnimationFrame sincrónico.
  Element.prototype.scrollIntoView = () => {};
  globalThis.requestAnimationFrame = (f: FrameRequestCallback) => {
    f(0);
    return 0;
  };
});
afterEach(cleanup);

function montar() {
  const almacen = almacenConFallos(almacenMemoria());
  const servicio = crearServicioApp({ almacen, reloj: relojFijo(), generarId: generadorIds() });
  const instancia: Instancia = { servicio, almacen, sinLocalStorage: false };
  render(
    <ContextoApp.Provider value={instancia}>
      <App />
    </ContextoApp.Provider>,
  );
  return instancia;
}

function plazas(servicioId: string) {
  return within(screen.getByTestId(`servicio-${servicioId}`)).getByTestId('plazas').textContent;
}

function completarFormulario() {
  fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: 'Nora Vidal' } });
  fireEvent.change(screen.getByLabelText('Email *'), { target: { value: ' Nora@Example.com ' } });
  fireEvent.change(screen.getByLabelText('Servicio *'), { target: { value: 'reflejos' } });
  fireEvent.click(screen.getByLabelText('Viernes'));
  fireEvent.click(screen.getByLabelText('Tarde'));
}

describe('Interfaz', () => {
  it('muestra la grilla con lugares restantes y «Lista completa» deshabilitada en grilla y formulario', () => {
    montar();
    expect(plazas('color-completo')).toBe('Lista completa');
    expect(plazas('alisado')).toBe('Queda 1 lugar');
    expect(plazas('reflejos')).toBe('Quedan 5 lugares');
    const opcion = screen.getByRole('option', { name: /Color completo — Lista completa/ }) as HTMLOptionElement;
    expect(opcion.disabled).toBe(true);
    expect(within(screen.getByTestId('servicio-color-completo')).getByRole('button', { name: 'Elegir' })).toHaveProperty('disabled', true);
  });

  it('muestra el error debajo de cada campo inválido al intentar revisar', () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Revisar mi inscripción' }));
    expect(screen.getByText('Escribí tu nombre.')).toBeTruthy();
    expect(screen.getByText('Escribí tu email.')).toBeTruthy();
    expect(screen.getByText('Elegí un servicio.')).toBeTruthy();
    expect(screen.getByText('Marcá al menos un día (de martes a sábado).')).toBeTruthy();
    expect(screen.getByText('Elegí mañana o tarde.')).toBeTruthy();
  });

  it('recorrido completo: formulario → revisión → Volver conserva → Confirmar → código y lugar; la grilla baja', () => {
    montar();
    completarFormulario();
    fireEvent.change(screen.getByLabelText('Comentario (opcional)'), { target: { value: 'Hola' } });
    expect(screen.getByText('4/300')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Revisar mi inscripción' }));
    expect(screen.getByText('Revisá antes de confirmar')).toBeTruthy();
    expect(screen.getByText('nora@example.com')).toBeTruthy();
    expect(screen.getByText('$ 45.000 (no se cobra nada ahora)')).toBeTruthy();
    // Volver conserva el borrador
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect((screen.getByLabelText('Nombre *') as HTMLInputElement).value).toBe('Nora Vidal');
    fireEvent.click(screen.getByRole('button', { name: 'Revisar mi inscripción' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(screen.getByTestId('codigo-confirmacion').textContent).toBe('E-0010');
    expect(screen.getByTestId('lugar-confirmacion').textContent).toBe('2.º');
    expect(plazas('reflejos')).toBe('Quedan 4 lugares');
  });

  it('el mismo email no puede anotarse dos veces en el mismo servicio', () => {
    montar();
    fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: 'Otra Lucía' } });
    fireEvent.change(screen.getByLabelText('Email *'), { target: { value: 'VALENTINA.RUIZ @example.com' } });
    fireEvent.change(screen.getByLabelText('Servicio *'), { target: { value: 'reflejos' } });
    fireEvent.click(screen.getByLabelText('Martes'));
    fireEvent.click(screen.getByLabelText('Mañana'));
    fireEvent.click(screen.getByRole('button', { name: 'Revisar mi inscripción' }));
    expect(screen.getByText('Este email ya está en la lista de Reflejos.')).toBeTruthy();
  });

  it('si falla el guardado avisa sin perder lo escrito, y al reintentar confirma una sola vez', () => {
    const { almacen, servicio } = montar();
    completarFormulario();
    fireEvent.click(screen.getByRole('button', { name: 'Revisar mi inscripción' }));
    almacen.fallar = true;
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(screen.getByRole('alert').textContent).toContain('No se pudo guardar');
    expect(screen.getByText('Nora Vidal')).toBeTruthy(); // sigue en la revisión con los datos
    expect(servicio.obtenerEstado().inscripciones).toHaveLength(9);
    almacen.fallar = false;
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(screen.getByTestId('codigo-confirmacion').textContent).toBe('E-0010');
    expect(servicio.obtenerEstado().inscripciones).toHaveLength(10);
  });

  it('reto desde la interfaz: mover E-0002 de alisado a color completo se rechaza y no cambia los contadores', () => {
    montar();
    fireEvent.change(screen.getByPlaceholderText('E-0002'), { target: { value: 'e-0002' } });
    fireEvent.change(screen.getByPlaceholderText('tu@email.com'), { target: { value: 'martina.gomez@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    fireEvent.change(screen.getByLabelText('Pasar a otra lista'), { target: { value: 'color-completo' } });
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Cambiar de lista' }));
    });
    expect(screen.getByRole('alert').textContent).toContain('La lista de Color completo está completa');
    expect(plazas('color-completo')).toBe('Lista completa');
    expect(plazas('alisado')).toBe('Queda 1 lugar');
  });
});
