// «Salir»: closes the session from any signed-in screen and keeps nothing in memory.
import { describe, expect, it, vi } from 'vitest';
import { Api, ApiError } from '../src/api.js';
import { DemoApp } from '../src/app.js';
import { EventQueue } from '../src/events.js';

async function open(logoutWorks: boolean): Promise<{ root: HTMLElement; click: (action: string) => Promise<void>; logout: ReturnType<typeof vi.fn> }> {
  const root = document.createElement('div');
  const api = new Api({ base: 'http://unused' });
  api.state = () => Promise.reject(new ApiError(404, 'no_demo', 'Sin reto'));
  const logout = vi.fn(() => (logoutWorks ? Promise.resolve({ authenticated: false as const }) : Promise.reject(new Error('offline'))));
  api.logout = logout;
  const app = new DemoApp(root, { api, events: new EventQueue(api), wait: async () => undefined, storage: null, origin: 'https://n0loss.com', loginUrl: '/cuenta?next=/reto' });
  await app.refresh();
  const click = async (action: string): Promise<void> => {
    root.querySelector<HTMLElement>(`[data-action="${action}"]`)?.click();
    await vi.waitFor(() => { expect(root.dataset.busy).toBe('false'); });
  };
  return { root, click, logout };
}

describe('Salir', () => {
  it('closes the session and offers to come back or go home', async () => {
    const { root, click, logout } = await open(true);
    await click('exit');
    expect(logout).toHaveBeenCalledTimes(1);
    expect(root.querySelector('h1')?.textContent).toBe('Has salido del reto');
    expect(root.querySelector('[data-action="login"]')?.getAttribute('href')).toBe('/cuenta?next=/reto');
    expect(root.querySelector('[data-action="home"]')?.getAttribute('href')).toBe('/');
    expect(root.querySelector('[data-action="exit"]')).toBeNull();
  });

  it('if it fails, says so and stays on the screen', async () => {
    const { root, click } = await open(false);
    await click('exit');
    expect(root.textContent).toContain('No se ha podido cerrar la sesión');
    expect(root.querySelector('[data-screen]')?.getAttribute('data-screen')).toBe('welcome');
  });
});
