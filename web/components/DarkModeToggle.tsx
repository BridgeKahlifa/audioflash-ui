"use client";

import { useTheme } from "./ThemeProvider";

type DarkModeToggleProps = {
  className?: string;
};

export function DarkModeToggle({ className }: DarkModeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const currentLabel = isDark ? "Dark Mode" : "Light";
  const buttonClassName = [
    "matrix-panel inline-flex items-center gap-2 rounded-full border border-border bg-card/90 py-1.5 pl-3 pr-2 text-xs uppercase tracking-[0.28em] text-foreground backdrop-blur sm:gap-4 sm:py-2 sm:pl-5 sm:pr-3",
    isDark ? "font-mono" : "font-sans",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={isDark}
      className={buttonClassName}
    >
      <span className="matrix-text-glow hidden min-w-[10ch] text-left sm:inline">{currentLabel}</span>
      <span className="relative h-6 w-11 rounded-full border border-border/80 bg-secondary/90 sm:h-7 sm:w-14">
        <span
          className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-primary transition-[left] duration-200 sm:h-5 sm:w-5 ${
            isDark ? "left-6 sm:left-8" : "left-1"
          }`}
        />
      </span>
    </button>
  );
}
