import { useEffect, useRef, type ReactElement } from "react";
import { showToast } from "../../../components/toast";

export function StatusMessage({
  error,
  message,
}: {
  error?: string;
  message?: string;
}): ReactElement | null {
  const lastError = useRef("");
  const lastMessage = useRef("");

  useEffect(() => {
    if (error !== lastError.current) {
      lastError.current = error ?? "";
      if (error) {
        showToast({ title: "Error", message: error, variant: "error" });
      }
    }

    if (message !== lastMessage.current) {
      lastMessage.current = message ?? "";
      if (message && !error) {
        showToast({ title: "Success", message, variant: "success" });
      }
    }
  }, [error, message]);

  return null;
}
