import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { ContextoApp, crearInstanciaNavegador } from './ui/useServicioApp';

const instancia = crearInstanciaNavegador();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ContextoApp.Provider value={instancia}>
      <App />
    </ContextoApp.Provider>
  </StrictMode>,
);
