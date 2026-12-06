import {
  type ButtonHTMLAttributes,
  type MouseEventHandler,
  type ReactNode,
} from "react";
import { Link, type LinkProps } from "react-router-dom";

type SharedProps = {
  arrow?: boolean;
  children: ReactNode;
  className?: string;
  loading?: boolean;
  size?: "default" | "large" | "small";
  variant?: "danger" | "ghost" | "primary" | "secondary";
};

type LinkPropsWithCTA = SharedProps &
  Omit<LinkProps, "children" | "className" | "onClick"> & {
    disabled?: boolean;
    onClick?: MouseEventHandler<HTMLAnchorElement>;
  };

type ButtonPropsWithCTA = SharedProps &
  Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    "children" | "className" | "size"
  > & {
    to?: never;
  };

export type PrimaryCTAProps = LinkPropsWithCTA | ButtonPropsWithCTA;

function ArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      className="primary-cta-arrow"
      fill="none"
      height="16"
      viewBox="0 0 20 20"
      width="16"
    >
      <path
        d="M4.25 10h11.5m-5-5 5 5-5 5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.6"
      />
    </svg>
  );
}

function LoadingSpinner() {
  return <span aria-hidden="true" className="primary-cta-spinner" />;
}

function PrimaryCTA(props: PrimaryCTAProps) {
  const {
    arrow,
    children,
    className = "",
    loading = false,
    size = "default",
    variant = "primary",
  } = props;
  const showArrow = arrow ?? variant !== "ghost";
  const classes = [
    "primary-cta",
    `primary-cta--${variant}`,
    size !== "default" ? `primary-cta--${size}` : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  const contents = (
    <>
      <span className="primary-cta-label">{children}</span>
      {loading ? <LoadingSpinner /> : showArrow ? <ArrowIcon /> : null}
    </>
  );

  if ("to" in props && props.to !== undefined) {
    const {
      arrow: _arrow,
      children: _children,
      className: _className,
      loading: _loading,
      size: _size,
      variant: _variant,
      disabled = false,
      onClick,
      ...linkProps
    } = props;
    const unavailable = disabled || loading;

    return (
      <Link
        {...linkProps}
        aria-busy={loading || undefined}
        aria-disabled={unavailable || undefined}
        className={classes}
        onClick={(event) => {
          if (unavailable) {
            event.preventDefault();
            return;
          }
          onClick?.(event);
        }}
        tabIndex={unavailable ? -1 : linkProps.tabIndex}
        to={linkProps.to}
      >
        {contents}
      </Link>
    );
  }

  const {
    arrow: _arrow,
    children: _children,
    className: _className,
    loading: _loading,
    size: _size,
    variant: _variant,
    disabled = false,
    ...buttonProps
  } = props;
  return (
    <button
      {...buttonProps}
      aria-busy={loading || undefined}
      className={classes}
      disabled={disabled || loading}
      type={buttonProps.type ?? "button"}
    >
      {contents}
    </button>
  );
}

export default PrimaryCTA;
