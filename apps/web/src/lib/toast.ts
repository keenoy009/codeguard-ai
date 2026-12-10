// Tiny toast bus: any component can call toast.success("...") and the <Toaster/> in the root
// layout shows it. No context provider needed.

export type ToastTone = "success" | "error" | "info";

export interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

export const TOAST_EVENT = "codeguard:toast";

let nextId = 1;

function emit(tone: ToastTone, title: string, description?: string) {
  if (typeof window === "undefined") return;
  const detail: ToastItem = { id: nextId++, tone, title, description };
  window.dispatchEvent(new CustomEvent<ToastItem>(TOAST_EVENT, { detail }));
}

export const toast = {
  success: (title: string, description?: string) => emit("success", title, description),
  error: (title: string, description?: string) => emit("error", title, description),
  info: (title: string, description?: string) => emit("info", title, description),
};
