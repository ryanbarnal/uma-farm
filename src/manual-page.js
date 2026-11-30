// The user manual page (manual/index.html): shared styles, the version number, and printing.
import './style.css';
import './manual.css';

/* global __APP_VERSION__ */
document.querySelectorAll('[data-version]').forEach((el) => (el.textContent = __APP_VERSION__));
document.querySelector('[data-print]')?.addEventListener('click', (e) => {
  e.preventDefault();
  if (window.desktop?.printToPdf) window.desktop.printToPdf('Uma Farm User Manual.pdf');
  else window.print();
});
