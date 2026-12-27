import type { residentOptions } from '../pet/residency';
type Appearance = ReturnType<typeof residentOptions>;

interface DesktopBridge {
  core: { invoke: (command: string, args?: Record<string, unknown>) => Promise<void> };
  window: { getCurrentWindow: () => { startDragging: () => Promise<void>; isVisible: () => Promise<boolean> } };
  event: { listen: <T>(name: string, callback: (event: { payload: T }) => void) => Promise<() => void> };
}
const bridge = (window as Window & { __TAURI__?: DesktopBridge }).__TAURI__;
const surface = new URLSearchParams(location.search).get('surface');
export const desktopPet = !!bridge && surface === 'pet';
export const desktopPanel = !!bridge && surface === 'panel';
export const panel = (close: boolean) => bridge?.core.invoke('toggle_panel', { close });
export const desktopReady = (options: Appearance) => bridge?.core.invoke('desktop_ready', { options });
export const syncPet = (options: Appearance) => bridge?.core.invoke('sync_pet', { options });
export const editorOpen = (editing: boolean) => bridge?.core.invoke('editor_open', { editing });
export const isPetVisible = () => bridge?.window.getCurrentWindow().isVisible();
export async function dragPet() {
  await bridge?.core.invoke('begin_drag');
  await bridge?.window.getCurrentWindow().startDragging();
}
export const setStartup = (enabled: boolean) => bridge?.core.invoke('set_startup', { enabled });
export const openPetMenu = () => bridge?.core.invoke('open_pet_menu');
export const onDesktopEvent = <T>(name: string, callback: (value: T) => void) =>
  bridge?.event.listen<T>(name, event => callback(event.payload));
