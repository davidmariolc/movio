import { useSyncExternalStore } from "react";

export const offlineMessage =
  "Estás sin conexión. Podrás volver a guardar cuando recuperes la conexión.";

const subscribe = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};

const getOnline = () => navigator.onLine;

export const useBoardOnline = () => useSyncExternalStore(subscribe, getOnline);
