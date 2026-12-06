export type ToastVariant = "error" | "info" | "success";

export type ToastOptions = {
  title: string;
  message: string;
  variant?: ToastVariant;
  duration?: number;
};

export function showToast(options: ToastOptions): void {
  window.dispatchEvent(
    new CustomEvent<ToastOptions>("solokit-toast", { detail: options }),
  );
}
