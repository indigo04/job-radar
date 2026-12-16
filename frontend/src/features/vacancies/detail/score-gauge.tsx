/** Keep the numeric score available independently of the decorative gauge. */
export function Gauge({ score }: { score: number }) {
  return (
    <div
      className="relative aspect-square w-20 shrink-0 rounded-full p-1.5 shadow-[0_0_1.7rem_#ff1d3928] @min-[33rem]:w-[6.3rem] before:absolute before:-inset-2 before:rounded-full before:bg-[repeating-conic-gradient(#ff5b757a_0deg_1deg,transparent_1deg_6deg)] before:[mask:radial-gradient(closest-side,transparent_94%,black_95%)]"
      style={{
        backgroundImage:
          "conic-gradient(var(--color-accent) " + score + "%, #383037 0)",
      }}
    >
      <strong className="grid h-full place-content-center rounded-full bg-[#1f141b] text-center text-3xl tracking-tighter">
        {score}
        <small className="font-mono text-xs tracking-normal text-muted">
          /100
        </small>
      </strong>
    </div>
  );
}
