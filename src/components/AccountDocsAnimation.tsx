import { useEffect, useState, type PointerEvent, type ReactElement } from "react";
import PrimaryCTA from "./PrimaryCTA";

const sections = [
  { title: "Comprehensive guides for every developer.", path: "guides" },
  { title: "Understand what your AI is shipping.", path: "ai" },
  { title: "Build faster with reusable components.", path: "components" },
  { title: "Get better results from every prompt.", path: "prompts" },
] as const;

const showcaseImages = import.meta.glob<string>("../assets/auth-slides/*/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

export default function AccountDocsAnimation(): ReactElement {
  const [paused, setPaused] = useState(false);
  const [controlsFocused, setControlsFocused] = useState(false);
  const [images, setImages] = useState<Record<string, "loaded" | "missing">>({});
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [slide, setSlide] = useState<{
    current: number;
    previous: number | null;
    direction: "forward" | "backward";
    revision: number;
  }>({ current: 0, previous: null, direction: "forward", revision: 0 });

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setReducedMotion(preference.matches);
    preference.addEventListener("change", updatePreference);
    return () => preference.removeEventListener("change", updatePreference);
  }, []);

  useEffect(() => {
    if (paused || controlsFocused || reducedMotion) return;
    const timer = window.setTimeout(() => {
      setSlide((previous) => ({
        current: (previous.current + 1) % sections.length,
        previous: previous.current,
        direction: "forward",
        revision: previous.revision + 1,
      }));
    }, 5600);
    return () => window.clearTimeout(timer);
  }, [paused, controlsFocused, reducedMotion, slide.revision]);

  function selectSection(index: number): void {
    setSlide((previous) => {
      if (previous.current === index) return previous;
      return {
        current: index,
        previous: paused || reducedMotion ? null : previous.current,
        direction: index > previous.current ? "forward" : "backward",
        revision: previous.revision + 1,
      };
    });
  }

  function moveGradient(event: PointerEvent<HTMLElement>): void {
    if (paused || event.pointerType === "touch") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const horizontal = (event.clientX - bounds.left) / bounds.width - 0.5;
    const vertical = (event.clientY - bounds.top) / bounds.height - 0.5;
    event.currentTarget.style.setProperty("--scene-shift-x", `${horizontal * 48}px`);
    event.currentTarget.style.setProperty("--scene-shift-y", `${vertical * 48}px`);
  }

  function updateImage(path: string, status: "loaded" | "missing"): void {
    setImages((current) => current[path] === status ? current : { ...current, [path]: status });
  }

  function renderImages(section: (typeof sections)[number]): ReactElement {
    return (
      <div aria-hidden="true" className={`account-showcase-grid account-showcase-grid--${section.path}`}>
        {[1, 2, 3, 4].map((number) => {
          const path = `../assets/auth-slides/${section.path}/${number}.webp`;
          const source = showcaseImages[path];
          return (
            <div className="account-showcase-item" key={path}>
              <div className="account-showcase-media">
                {(!source || images[path] !== "loaded") && <span>src/assets/auth-slides/{section.path}/{number}.webp</span>}
                {source && images[path] !== "missing" && (
                  <img
                    alt=""
                    className={images[path] === "loaded" ? "is-loaded" : ""}
                    decoding="async"
                    draggable={false}
                    onError={() => updateImage(path, "missing")}
                    onLoad={() => updateImage(path, "loaded")}
                    src={source}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <aside
      aria-label="Explore SoloKit"
      className={`account-scene${paused ? " is-paused" : ""}`}
      onPointerLeave={(event) => {
        if (paused) return;
        event.currentTarget.style.removeProperty("--scene-shift-x");
        event.currentTarget.style.removeProperty("--scene-shift-y");
      }}
      onPointerMove={moveGradient}
    >
      <div aria-hidden="true" className="account-scene-gradient" />
      <div aria-hidden="true" className="account-scene-grain" />
      <PrimaryCTA
        aria-label="Pause SoloKit animation"
        aria-pressed={paused}
        arrow={false}
        className="account-scene-toggle"
        onBlur={() => setControlsFocused(false)}
        onClick={() => setPaused((previous) => !previous)}
        onFocus={(event) =>
          setControlsFocused(event.currentTarget.matches(":focus-visible"))
        }
        title={paused ? "Resume animation" : "Pause animation"}
        variant="ghost"
      >
        <span className="sr-only">Pause SoloKit animation</span>
      </PrimaryCTA>
      <div className="account-scene-content">
        <div aria-live="off" className="account-carousel-viewport" id="account-carousel-panel">
          {slide.previous !== null && (
            <div
              aria-hidden="true"
              className={`account-carousel-slide is-previous is-${slide.direction}`}
              key={`previous-${slide.revision}`}
            >
              {renderImages(sections[slide.previous])}
              <span className="account-carousel-title">{sections[slide.previous].title}</span>
            </div>
          )}
          <div
            className={`account-carousel-slide is-current${slide.previous !== null ? ` is-${slide.direction}` : slide.revision > 0 ? " is-instant" : ""}`}
            key={`current-${slide.revision}`}
          >
            {renderImages(sections[slide.current])}
            <h2 className="account-carousel-title">{sections[slide.current].title}</h2>
          </div>
        </div>
        <nav
          aria-label="Choose a SoloKit feature"
          className="account-carousel-controls"
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setControlsFocused(false);
            }
          }}
          onFocusCapture={(event) =>
            setControlsFocused(event.target.matches(":focus-visible"))
          }
        >
          {sections.map((section, index) => (
            <PrimaryCTA
              aria-label={`Show: ${section.title}`}
              aria-controls="account-carousel-panel"
              aria-pressed={slide.current === index}
              arrow={false}
              className="account-carousel-tab"
              key={section.path}
              onClick={() => selectSection(index)}
              title={section.title}
              variant="ghost"
            >
              <span aria-hidden="true" className="account-carousel-progress-track">
                <span
                  className={`account-carousel-progress-fill${slide.current === index ? " is-active" : index < slide.current ? " is-complete" : ""}${paused || controlsFocused || reducedMotion ? " is-stopped" : ""}`}
                  key={`${slide.revision}-${paused}-${controlsFocused}-${reducedMotion}`}
                />
              </span>
            </PrimaryCTA>
          ))}
        </nav>
      </div>
    </aside>
  );
}