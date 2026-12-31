// Entry point of the demo web app in the browser.
import './styles.css';
import { Api } from './api.js';
import { DemoApp } from './app.js';
import { EventQueue } from './events.js';

const root = document.getElementById('app');
if (root) {
  const api = new Api({ base: '/api' });
  const events = new EventQueue(api);
  const params = new URLSearchParams(location.search);
  let storage: Storage | null = null;
  try {
    storage = window.localStorage;
  } catch {
    storage = null;
  }
  const utm: { source?: string; campaign?: string } = {};
  const source = params.get('utm_source');
  const campaign = params.get('utm_campaign');
  if (source) utm.source = source;
  if (campaign) utm.campaign = campaign;
  const app = new DemoApp(root, {
    api,
    events,
    wait: ms => new Promise(resolve => setTimeout(resolve, ms)),
    storage,
    origin: location.origin,
    loginUrl: `/cuenta?next=${encodeURIComponent(location.pathname)}`,
    utm,
  });
  void app.refresh();
  // Send pending metric events when the page is hidden or closed.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void events.flush();
    else void app.resume();
  });
}
