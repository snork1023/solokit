import { useRef, type ClipboardEvent, type KeyboardEvent, type ReactElement } from "react";

type EmailOtpInputProps = {
  disabled?: boolean;
  onChange: (value: string) => void;
  onComplete: (value: string) => void;
  value: string;
};

export default function EmailOtpInput({
  disabled = false,
  onChange,
  onComplete,
  value,
}: EmailOtpInputProps): ReactElement {
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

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
    } else if (
      event.key === "Backspace" &&
      !value[index] &&
      index > 0
    ) {
      event.preventDefault();
      inputs.current[index - 1]?.focus();
      const next = value.padEnd(6, " ").split("");
      next[index - 1] = " ";
      onChange(next.join(""));
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>, index: number): void {
    event.preventDefault();
    updateFrom(index, event.clipboardData.getData("text"));
  }

  return (
    <fieldset className="email-otp-fieldset">
      <legend>6-digit email verification code</legend>
      <div aria-label="Verification code digits" className="email-otp-inputs" role="group">
        {Array.from({ length: 6 }, (_, index) => (
          <input
            aria-label={`Digit ${index + 1} of 6`}
            autoComplete={index === 0 ? "one-time-code" : "off"}
            autoFocus={index === 0}
            disabled={disabled}
            inputMode="numeric"
            key={index}
            maxLength={6}
            onChange={(event) => updateFrom(index, event.target.value)}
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
      </div>
    </fieldset>
  );
}
