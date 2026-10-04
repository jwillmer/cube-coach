// Small cross-panel requests: open the "What's wrong with your cube?" chooser in Patterns, or
// open My cube with its Set up section unfolded. A request is kept until the target panel takes
// it (it may not be mounted yet) and also announced as a window event (when it already is).
import { showTab } from '../shared';

const pending = { help: false, setup: false };
export const HELP_EVENT = 'cube:open-help';
export const SETUP_EVENT = 'cube:open-setup';

export function openHelp() {
  pending.help = true;
  showTab('patterns');
  window.dispatchEvent(new Event(HELP_EVENT));
}

export function openMyCubeSetup() {
  pending.setup = true;
  showTab('mycube');
  window.dispatchEvent(new Event(SETUP_EVENT));
}

/** True once per request. */
export function takeHelpRequest(): boolean {
  const r = pending.help;
  pending.help = false;
  return r;
}

export function takeSetupRequest(): boolean {
  const r = pending.setup;
  pending.setup = false;
  return r;
}
