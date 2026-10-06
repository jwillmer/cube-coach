// Entry of the in-chat cube (MCP App). The host (Claude) renders cube-app.html in an iframe and
// talks to it over postMessage; a cube_* tool result carries a ChatView as structuredContent.
// Independent of the page: no app state, no i18n, no network.
import { createRoot } from 'react-dom/client';
import { App, type McpUiHostContext } from '@modelcontextprotocol/ext-apps';
import type { ChatView } from '@shared/chatView';
import { isFaceletString } from '@shared/cube';
import ChatCube from './ChatCube';
import './chat.css';

/** The tool result's structuredContent as a ChatView, or null if it isn't one. */
function toChatView(data: unknown): ChatView | null {
  if (!data || typeof data !== 'object') return null;
  const v = data as Partial<ChatView>;
  if (typeof v.facelets !== 'string' || !isFaceletString(v.facelets)) return null;
  if (!v.colours || typeof v.colours !== 'object') return null;
  return {
    ...v,
    facelets: v.facelets,
    colours: v.colours,
    names: v.names ?? {},
    body: typeof v.body === 'string' ? v.body : '#111',
    steps: Array.isArray(v.steps) ? v.steps.filter((s) => s && typeof s.moves === 'string') : undefined,
  };
}

const app = new App({ name: 'Cube Coach', version: '1.0.0' }, {}, { autoResize: true });
const root = createRoot(document.getElementById('root')!);
let view: ChatView | null = null;
let context: McpUiHostContext = {};

function applyTheme() {
  const theme = context.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

function render() {
  applyTheme();
  root.render(<ChatCube app={app} view={view} context={context} />);
}

// Handlers go in before connect() so no notification is missed.
app.ontoolresult = (result) => {
  const v = toChatView(result.structuredContent);
  if (!v) return;
  view = v;
  render();
};
app.onhostcontextchanged = (change) => {
  context = { ...context, ...(app.getHostContext() ?? change) };
  render();
};

render();
app
  .connect()
  .then(() => {
    context = { ...context, ...app.getHostContext() };
    render();
  })
  .catch((err: unknown) => console.warn('[cube-app] no host connection', err));
