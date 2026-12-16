/** Decorative signal rendered as static SVG outside the interactive form. */
export function Wave() {
  return (
    <svg
      className="hidden h-12 min-w-0 flex-1 fill-none stroke-accent opacity-90 [mask-image:linear-gradient(90deg,transparent,black_36%,black_70%,transparent)] drop-shadow-[0_0_4px_#ff1033] tablet:block wide:h-14"
      viewBox="0 -20 700 184"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {Array.from({ length: 25 }, (_, n) => (
        <path
          key={n}
          d={
            "M0 54 C150 " +
            (100 - n * 5) +
            " 210 " +
            (-50 + n * 5) +
            " 325 50 S480 " +
            (80 - n * 7) +
            " 545 " +
            (38 + n * 2) +
            " S645 40 700 50"
          }
        />
      ))}
    </svg>
  );
}
