import { useEffect, useLayoutEffect, useState, type ReactElement } from "react";
import "./IntroLoader.css";

const SEEN_KEY = "solokit-intro-seen";

function shouldPlayIntro(): boolean {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  try {
    return window.sessionStorage.getItem(SEEN_KEY) === null;
  } catch (error) {
    console.warn("Could not check whether the intro already played.", error);
    return false;
  }
}

export default function IntroLoader(): ReactElement | null {
  const [isPlaying, setIsPlaying] = useState(shouldPlayIntro);

  // Holds page entrance animations until the curtain starts to lift.
  useLayoutEffect(() => {
    if (!isPlaying) return;
    document.documentElement.dataset.intro = "";
    return () => {
      delete document.documentElement.dataset.intro;
    };
  }, [isPlaying]);

  useEffect(() => {
    if (!isPlaying) return;
    try {
      window.sessionStorage.setItem(SEEN_KEY, "true");
    } catch (error) {
      console.warn("Could not remember that the intro played.", error);
    }
  }, [isPlaying]);

  if (!isPlaying) return null;

  return (
    <div
      aria-hidden="true"
      className="intro-loader"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) setIsPlaying(false);
      }}
      onAnimationStart={(event) => {
        if (event.target === event.currentTarget) delete document.documentElement.dataset.intro;
      }}
      onClick={() => setIsPlaying(false)}
    >
      <div className="intro-loader-brand">
        <img alt="" src="/logo.svg" />
        <span>SoloKit</span>
      </div>
      <div className="intro-loader-track">
        <div />
      </div>
    </div>
  );
}
