import "./TermsCheckbox.css";

interface TermsCheckboxProps {
  termsAccepted: boolean;
  setTermsAccepted: (value: boolean) => void;
}

export default function TermsCheckbox({
  termsAccepted,
  setTermsAccepted,
}: TermsCheckboxProps) {
  return (
    <div className="terms-checkbox">
      <label className="checkbox-control">
        <input
          type="checkbox"
          checked={termsAccepted}
          onChange={(event) => setTermsAccepted(event.target.checked)}
          required
        />

        <span className="custom-check" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path
              d="M5 12.5L10 17L19 7"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </label>

      <div className="terms-text">
        I agree to the{" "}
        <a href="/terms" target="_blank" rel="noopener noreferrer">
          Terms of Service
        </a>
        {" "}and{" "}
        <a href="/privacy" target="_blank" rel="noopener noreferrer">
          Privacy Policy
        </a>.
      </div>
    </div>
  );
}
