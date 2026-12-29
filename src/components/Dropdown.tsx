import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
} from "react";
import { ChevronDown } from "lucide-react";

export type DropdownOption = { label: string; value: string };

export default function Dropdown({
  id,
  label,
  invalid = false,
  options,
  onChange,
  placeholder,
  value,
  className = "",
  disabled = false,
  emptyText = "No matches",
}: {
  id: string;
  label: string;
  invalid?: boolean;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder: string;
  value: string;
  className?: string;
  disabled?: boolean;
  emptyText?: string;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<"up" | "down">("down");
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovering, setIsHovering] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const instantRef = useRef(true);

  const selectedOption = options.find((option) => option.value === value);
  const filteredOptions = options.filter((option) =>
    option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const listboxId = `${id}-listbox`;

  function getNextPlacement(optionCount: number): "up" | "down" {
    const bounds = rootRef.current?.getBoundingClientRect();
    if (!bounds) return "down";
    const estimatedHeight = Math.min(224, optionCount * 34 + 10);
    const spaceBelow = window.innerHeight - bounds.bottom - 8;
    const spaceAbove = bounds.top - 8;
    return spaceBelow < estimatedHeight && spaceAbove > spaceBelow
      ? "up"
      : "down";
  }

  function updatePlacement(): void {
    setPlacement(getNextPlacement(filteredOptions.length));
  }

  useEffect(() => {
    if (!open) return;
    function closeOnOutsideClick(event: MouseEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) {
        closeDropdown();
      }
    }
    document.addEventListener("mousedown", closeOnOutsideClick);
    window.addEventListener("resize", updatePlacement, { passive: true });
    window.addEventListener("scroll", updatePlacement, {
      capture: true,
      passive: true,
    });
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [filteredOptions.length, open]);

  useEffect(() => {
    if (!open || filteredOptions.length === 0) return;
    const activeOption = document.getElementById(`${id}-option-${activeIndex}`);
    activeOption?.scrollIntoView({ behavior: "auto", block: "nearest" });
  }, [activeIndex, filteredOptions.length, id, open]);

  function openDropdown(initialQuery = ""): void {
    if (disabled) return;
    const selectedIndex = options.findIndex((option) => option.value === value);
    const nextFilteredCount = initialQuery
      ? options.filter((option) =>
          option.label
            .toLocaleLowerCase()
            .includes(initialQuery.trim().toLocaleLowerCase()),
        ).length
      : options.length;

    setPlacement(getNextPlacement(nextFilteredCount));
    instantRef.current = true;
    setQuery(initialQuery);
    setActiveIndex(initialQuery ? 0 : Math.max(0, selectedIndex));
    setIsHovering(true);
    setOpen(true);
  }

  function closeDropdown(): void {
    setOpen(false);
    setQuery("");
    setIsHovering(false);
  }

  function selectOption(option: DropdownOption): void {
    onChange(option.value);
    closeDropdown();
  }

  function handleKeyboard(event: ReactKeyboardEvent<HTMLElement>): void {
    if (disabled) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        openDropdown();
        return;
      }
      if (filteredOptions.length === 0) return;
      instantRef.current = false;
      setIsHovering(true);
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
      instantRef.current = false;
      setQuery((currentQuery) => currentQuery.slice(0, -1));
      setActiveIndex(0);
    } else if (event.key === "Home" && open) {
      event.preventDefault();
      instantRef.current = false;
      setIsHovering(true);
      setActiveIndex(0);
    } else if (event.key === "End" && open && filteredOptions.length > 0) {
      event.preventDefault();
      instantRef.current = false;
      setIsHovering(true);
      setActiveIndex(filteredOptions.length - 1);
    } else if (
      event.key.length === 1 &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      event.key !== " "
    ) {
      event.preventDefault();
      if (!open) openDropdown(event.key);
      else {
        instantRef.current = false;
        setQuery((currentQuery) => currentQuery + event.key);
        setIsHovering(true);
        setActiveIndex(0);
      }
    }
  }

  return (
    <div
      className={`birthday-dropdown${className ? ` ${className}` : ""}`}
      ref={rootRef}
    >
      <button
        aria-activedescendant={
          open && filteredOptions.length > 0
            ? `${id}-option-${activeIndex}`
            : undefined
        }
        aria-controls={listboxId}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-invalid={invalid}
        aria-label={query ? `${label}, filtering by ${query}` : label}
        className={
          selectedOption
            ? "birthday-dropdown-trigger"
            : "birthday-dropdown-trigger is-placeholder"
        }
        disabled={disabled}
        onClick={() => (open ? closeDropdown() : openDropdown())}
        onKeyDown={handleKeyboard}
        type="button"
      >
        <span>{selectedOption?.label ?? placeholder}</span>
        <ChevronDown aria-hidden="true" size={16} />
      </button>
      {open && (
        <div className={`birthday-dropdown-menu is-${placement}`}>
          <div
            aria-label={label}
            className="birthday-dropdown-options"
            data-live={isHovering && filteredOptions.length > 0 ? "true" : undefined}
            id={listboxId}
            onPointerEnter={() => setIsHovering(true)}
            onPointerLeave={() => setIsHovering(false)}
            role="listbox"
          >
            {filteredOptions.length > 0 && (
              <span
                aria-hidden="true"
                className={`birthday-dropdown-indicator${isHovering ? " is-visible" : ""}`}
                style={{
                  transform: `translate3d(0, ${activeIndex * 34}px, 0)`,
                  transitionDuration: instantRef.current ? "0ms" : undefined,
                }}
              />
            )}
            {filteredOptions.map((option, index) => (
              <button
                aria-selected={option.value === value}
                className={index === activeIndex ? "is-active" : undefined}
                id={`${id}-option-${index}`}
                key={option.value}
                onClick={() => selectOption(option)}
                onMouseEnter={() => {
                  instantRef.current = false;
                  setIsHovering(true);
                  setActiveIndex(index);
                }}
                role="option"
                tabIndex={-1}
                type="button"
              >
                {option.label}
              </button>
            ))}
            {filteredOptions.length === 0 && (
              <p className="birthday-dropdown-empty">{emptyText}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}