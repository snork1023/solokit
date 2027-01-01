export const MIN_TEXT_SIZE = 80;
export const MAX_TEXT_SIZE = 140;
export const TEXT_SIZE_STEP = 10;

export function readTextSize(): number {
  const saved = window.localStorage.getItem("solokit-text-size");
  if (saved !== null) {
    const size = Number(saved);
    if (Number.isInteger(size) && size >= MIN_TEXT_SIZE && size <= MAX_TEXT_SIZE && size % TEXT_SIZE_STEP === 0) {
      return size;
    }
  }
  return window.localStorage.getItem("solokit-text-scale") === "large" ? 110 : 100;
}

export function applyDisplayPreferences(): void {
  try {
    const root = document.documentElement;
    const textSize = readTextSize();
    root.style.fontSize = `${textSize}%`;
    root.style.setProperty("--text-scale-factor", String(textSize / 100));
    root.dataset.underlineLinks = String(window.localStorage.getItem("solokit-underline-links") === "true");
    root.dataset.strongFocus = String(window.localStorage.getItem("solokit-strong-focus") === "true");
  } catch (error) {
    console.warn("Could not apply saved display preferences.", error);
  }
}
