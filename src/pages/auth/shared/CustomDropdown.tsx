import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactElement } from "react";
import { ChevronDown } from "lucide-react";

type DropdownOption = { label: string; value: string };

export default function CustomDropdown({
  id,
  label,
  invalid,
  options,
  onChange,
  placeholder,
  value,
}: {
  id: string;
  label: string;
  invalid: boolean;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder: string;
  value: string;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<"up" | "down">("down");
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const selectedOption = options.find((option) => option.value === value);
  const filteredOptions = options.filter((option) =>
    option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const listboxId = `${id}-listbox`;

  function updatePlacement(): void {
    const bounds = rootRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const estimatedHeight = Math.min(224, filteredOptions.length * 34 + 10);
    const spaceBelow = window.innerHeight - bounds.bottom - 8;
    const spaceAbove = bounds.top - 8;
    setPlacement(
      spaceBelow < estimatedHeight && spaceAbove > spaceBelow ? "up" : "down",
    );
  }

  useEffect(() => {
    if (!open) return;
    function closeOnOutsideClick(event: MouseEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    updatePlacement();
    document.addEventListener("mousedown", closeOnOutsideClick);
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [filteredOptions.length, open]);

  useEffect(() => {
    if (!open || filteredOptions.length === 0) return;
    const activeOption = document.getElementById(`${id}-option-${activeIndex}`);
    activeOption?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [activeIndex, filteredOptions.length, id, open]);

  function openDropdown(initialQuery = ""): void {
    const selectedIndex = options.findIndex((option) => option.value === value);
    setQuery(initialQuery);
    setActiveIndex(initialQuery ? 0 : Math.max(0, selectedIndex));
    setOpen(true);
  }

  function closeDropdown(): void {
    setOpen(false);
    setQuery("");
  }

  function selectOption(option: DropdownOption): void {
    onChange(option.value);
    closeDropdown();
  }

  function handleKeyboard(event: ReactKeyboardEvent<HTMLElement>): void {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        openDropdown();
        return;
      }
      if (filteredOptions.length === 0) return;
      setActiveIndex((index) =>
        event.key === "ArrowDown"
          ? (index + 1) % filteredOptions.length
          : (index - 1 + filteredOptions.length) % filteredOptions.length,
      );
    } else if (event.key === "Enter") {
      if (open && filteredOptions[activeIndex]) {
        event.preventDefault();
        selectOption(filteredOptions[activeIndex]);
      }
    } else if (event.key === "Escape" || event.key === "Tab") {
      if (open) closeDropdown();
    } else if (event.key === "Backspace" && open) {
      event.preventDefault();
      setQuery((currentQuery) => currentQuery.slice(0, -1));
      setActiveIndex(0);
    } else if (event.key === "Home" && open) {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End" && open && filteredOptions.length > 0) {
      event.preventDefault();
      setActiveIndex(filteredOptions.length - 1);
    } else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey && event.key !== " ") {
      event.preventDefault();
      if (!open) openDropdown(event.key);
      else {
        setQuery((currentQuery) => currentQuery + event.key);
        setActiveIndex(0);
      }
    }
  }

  return (
    <div className="birthday-dropdown" ref={rootRef}>
      <button
        aria-activedescendant={open && filteredOptions.length > 0 ? `${id}-option-${activeIndex}` : undefined}
        aria-controls={listboxId}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-invalid={invalid}
        aria-label={query ? `${label}, filtering by ${query}` : label}
        className={selectedOption ? "birthday-dropdown-trigger" : "birthday-dropdown-trigger is-placeholder"}
        onClick={() => open ? closeDropdown() : openDropdown()}
        onKeyDown={handleKeyboard}
        type="button"
      >
        <span>{selectedOption?.label ?? placeholder}</span>
        <ChevronDown aria-hidden="true" size={16} />
      </button>
      {open && (
        <div className={`birthday-dropdown-menu is-${placement}`}>
          <div aria-label={label} className="birthday-dropdown-options" id={listboxId} role="listbox">
            {filteredOptions.length > 0 && (
              <span
                aria-hidden="true"
                className="birthday-dropdown-indicator"
                style={{ transform: `translateY(${activeIndex * 34}px)` }}
              />
            )}
            {filteredOptions.map((option, index) => (
              <button
                aria-selected={option.value === value}
                className={index === activeIndex ? "is-active" : undefined}
                id={`${id}-option-${index}`}
                key={option.value}
                onClick={() => selectOption(option)}
                onMouseEnter={() => setActiveIndex(index)}
                role="option"
                tabIndex={-1}
                type="button"
              >
                {option.label}
              </button>
            ))}
            {filteredOptions.length === 0 && (
              <p className="birthday-dropdown-empty">No matches</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
