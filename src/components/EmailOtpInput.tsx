import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent, type ReactElement } from "react";

type EmailOtpInputProps = {
  disabled?: boolean;
  onChange: (value: string) => void;
  onComplete: (value: string) => void;
  status?: "idle" | "error" | "success";
  value: string;
};

export default function EmailOtpInput({
  disabled = false,
  onChange,
  onComplete,
  status = "idle",
  value,
}: EmailOtpInputProps): ReactElement {
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (status === "error" && !disabled) inputs.current[0]?.focus();
  }, [status, disabled]);

  function updateFrom(index: number, input: string): void {
    const digits = input.replace(/\D/g, "");
    if (!digits) {
      const next = value.padEnd(6, " ").split("");
      next[index] = " ";
      onChange(next.join(""));
      return;
    }
    const startIndex = digits.length === 6 ? 0 : index;
    const clippedDigits = digits.slice(0, 6 - startIndex);
    const next = value.padEnd(6, " ").split("");
    for (let offset = 0; offset < clippedDigits.length; offset += 1) {
      next[startIndex + offset] = clippedDigits[offset];
    }
    const nextValue = next.join("");
    onChange(nextValue);
    const nextIndex = Math.min(startIndex + clippedDigits.length, 5);
    inputs.current[nextIndex]?.focus();
    if (/^\d{6}$/.test(nextValue)) onComplete(nextValue);
  }

  function handleKeyDown(
    event: KeyboardEvent<HTMLInputElement>,
    index: number,
  ): void {
    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      inputs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < 5) {
      event.preventDefault();
      inputs.current[index + 1]?.focus();
    } else if (event.key === "Backspace") {
      event.preventDefault();
      const next = value.padEnd(6, " ").split("");
      const deleteIndex = next[index]?.trim() || index === 0 ? index : index - 1;
      next[deleteIndex] = " ";
      onChange(next.join(""));
      inputs.current[Math.max(index - 1, 0)]?.focus();
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>, index: number): void {
    event.preventDefault();
    updateFrom(index, event.clipboardData.getData("text"));
  }

  return (
    <fieldset className="email-otp-fieldset">
      <div aria-label="Verification code digits" className={`email-otp-inputs is-${status}`} role="group">
        {Array.from({ length: 6 }, (_, index) => (
          <input
            aria-label={`Digit ${index + 1} of 6`}
            aria-invalid={status === "error" || undefined}
            autoComplete={index === 0 ? "one-time-code" : "off"}
            autoFocus={index === 0}
            disabled={disabled}
            inputMode="numeric"
            key={index}
            maxLength={6}
            onChange={(event) => updateFrom(index, event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            onKeyDown={(event) => handleKeyDown(event, index)}
            onPaste={(event) => handlePaste(event, index)}
            pattern="[0-9]*"
            required
            ref={(element) => {
              inputs.current[index] = element;
            }}
            type="text"
            value={value[index]?.trim() ?? ""}
          />
        ))}
        {status === "success" && (
          <span aria-live="polite" className="email-otp-success" role="status">
            <span aria-hidden="true">&#10003;</span>
            <span className="sr-only">Code verified</span>
          </span>
        )}
      </div>
    </fieldset>
  );
}
