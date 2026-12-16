/** The shared scanner mark inherits its size from the surrounding layout. */
export function Radar() {
  return (
    <svg
      viewBox="0 0 40 40"
      aria-hidden="true"
      className="size-full text-accent drop-shadow-[0_0_7px_#ff153a88]"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
    >
      <circle cx="20" cy="20" r="18" fill="#320c18" />
      <path
        d="M20 20 32 6A18 18 0 0 0 4 12Z"
        fill="currentColor"
        opacity=".65"
      />
      <circle cx="20" cy="20" r="6" />
      <path d="M20 20 33 7" />
      <circle cx="33" cy="7" r="3.5" fill="white" stroke="none" />
      <circle cx="20" cy="20" r="2.5" fill="white" stroke="none" />
    </svg>
  );
}
