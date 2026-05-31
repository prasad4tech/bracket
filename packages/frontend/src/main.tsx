import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { getDevHeaders } from './lib/dev-auth';

// In dev mode, intercept all fetch calls to add X-Dev-User header
if (import.meta.env.VITE_DEV_AUTH === 'true') {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const devHeaders = getDevHeaders();
    const existingHeaders: Record<string, string> = {};
    if (init?.headers) {
      if (init.headers instanceof Headers) {
        init.headers.forEach((v, k) => { existingHeaders[k] = v; });
      } else if (Array.isArray(init.headers)) {
        for (const [k, v] of init.headers) existingHeaders[k] = v;
      } else {
        Object.assign(existingHeaders, init.headers);
      }
    }
    return originalFetch(input, {
      ...init,
      headers: { ...existingHeaders, ...devHeaders },
    });
  };
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
