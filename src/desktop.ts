import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export const isDesktop = isTauri();

export function listenInWindow<T>(windowLabel: string, name: string, onEvent: (payload: T) => void) {
  let active = true;
  const subscription = listen<T>(name, ({ payload }) => {
    if (active) onEvent(payload);
  }, { target: windowLabel });
  void subscription.catch((error) => console.error(`Could not listen for ${name}`, error));

  return () => {
    active = false;
    // Strict Mode can clean up before Tauri has finished registering the listener.
    void subscription.then((unlisten) => unlisten()).catch(() => undefined);
  };
}
