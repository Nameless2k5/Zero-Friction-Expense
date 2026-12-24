import './style.css';
import { ExpenseApp } from './ui.ts';

const root = document.getElementById('app');
if (root) {
  new ExpenseApp(root);
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker registration failed silently
    });
  });
}
