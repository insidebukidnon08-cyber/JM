import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

function renderBootFallback(reason: string) {
  const root = document.getElementById('root');
  if (!root || root.hasChildNodes()) return;

  const wrapper = document.createElement('div');
  wrapper.className = 'min-h-screen bg-[#FFF9FC] flex items-center justify-center p-6';

  const card = document.createElement('div');
  card.className = 'max-w-md w-full rounded-3xl bg-white border border-[#FCE4EC] p-8 text-center shadow-lg';

  const title = document.createElement('h1');
  title.className = 'text-xl font-semibold text-[#29232A]';
  title.textContent = 'Page Needs a Quick Refresh';

  const desc = document.createElement('p');
  desc.className = 'mt-2 text-sm text-[#89818A] leading-relaxed';
  desc.textContent = reason || 'A temporary loading issue occurred. Please reload the page.';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mt-6 px-6 py-2.5 rounded-full bg-[#F43F78] text-white text-sm font-medium cursor-pointer';
  btn.textContent = 'Reload Page';
  btn.onclick = () => window.location.reload();

  card.appendChild(title);
  card.appendChild(desc);
  card.appendChild(btn);
  wrapper.appendChild(card);
  root.appendChild(wrapper);
}

window.addEventListener('error', (event) => {
  const root = document.getElementById('root');
  if (root && !root.hasChildNodes()) {
    renderBootFallback(event.message || 'Unable to finish loading the app.');
  }
});

window.addEventListener('unhandledrejection', () => {
  const root = document.getElementById('root');
  if (root && !root.hasChildNodes()) {
    renderBootFallback('A startup request failed. Please reload the page.');
  }
});

try {
  const rootEl = document.getElementById('root');
  if (rootEl) {
    createRoot(rootEl).render(<App />);
  }
} catch (err) {
  renderBootFallback(err instanceof Error ? err.message : 'Unable to start the application.');
}
