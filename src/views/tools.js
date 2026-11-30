// Farm tools inside the app, at #/tools and #/tools/<tool>.
import { renderTools } from '../tools/tools.js';

export default function tools(el, arg) {
  renderTools(el, arg, (id) => (id ? `#/tools/${id}` : '#/tools'));
}
