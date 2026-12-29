import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/fira-sans/400.css';
import '@fontsource/fira-sans/500.css';
import '@fontsource/fira-sans/600.css';
import '@fontsource/fira-sans/700.css';
import '@fontsource/fira-code/400.css';
import '@fontsource/fira-code/500.css';
import './index.css';
import { applyLang } from './static-t';
import { initAppearance } from './theme';
import { AuthGate } from './auth';
import { getState } from './api';
import { ErrorBoundary } from './error-boundary';

initAppearance();
applyLang();

// Only reachable in debug mode, therefore loaded as a separate chunk
const Styleguide = lazy(() => import('./ui/Styleguide'));
// The editor (forms, catalog, preview) is a chunk of its own, so the sign-in page loads without it
const HomepageConfigEditor = lazy(() => import('./Editor'));

const root = createRoot(document.getElementById('root')!);
const app = <ErrorBoundary><AuthGate><Suspense fallback={null}><HomepageConfigEditor /></Suspense></AuthGate></ErrorBoundary>;

// Development aid: ?styleguide shows all building blocks in both themes, but only if the server runs in developer mode
if (new URLSearchParams(location.search).has('styleguide')) {
  getState().then((s) => root.render(s?.debug ? <Suspense fallback={null}><Styleguide /></Suspense> : app), () => root.render(app));
} else {
  root.render(app);
}
