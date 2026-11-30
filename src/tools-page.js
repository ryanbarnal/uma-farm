// The standalone farm tools page (tools/index.html), for visitors who don't use the app.
import './style.css';
import { prefs, options } from './util.js';
import { useFarmFormat, guessCurrency, guessUnits, currencies } from './format.js';
import { renderTools, TOOLS } from './tools/tools.js';

const settings = () => ({ currency: prefs.get('tools:currency', guessCurrency()), units: prefs.get('tools:units', guessUnits()) });
const units = document.getElementById('units');
const cur = document.getElementById('currency');
cur.innerHTML = options(currencies(), settings().currency);
units.value = settings().units;

function render() {
  useFarmFormat(settings());
  const id = location.hash.replace(/^#\/?/, '');
  renderTools(document.getElementById('view'), TOOLS.some((x) => x.id === id) ? id : '', (x) => (x ? `#${x}` : '#'));
  const tool = TOOLS.find((x) => x.id === id);
  document.title = tool ? `${tool.title} · Farm Tools · Uma Farm` : 'Farm Tools · Uma Farm';
}
units.addEventListener('change', () => {
  prefs.set('tools:units', units.value);
  render();
});
cur.addEventListener('change', () => {
  prefs.set('tools:currency', cur.value);
  render();
});
window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});
render();
