const tones = [
  "bg-[#172f4c] text-[#97cfff]",
  "bg-[#342556] text-[#ccb0ff]",
  "bg-[#442b22] text-[#ffbc81]",
  "bg-[#522032] text-[#ff8b9c]",
  "bg-[#113735] text-[#87e3d4]",
];

/** Use an initial instead of sending the owner's IP to a third-party logo host. */
export function CompanyMark({ company }: { company: string }) {
  return (
    <span
      aria-hidden="true"
      className={
        "grid aspect-square h-full shrink-0 place-items-center rounded-[.55em] font-bold " +
        tones[company.charCodeAt(0) % tones.length]
      }
    >
      {Array.from(company)[0].toUpperCase()}
    </span>
  );
}
