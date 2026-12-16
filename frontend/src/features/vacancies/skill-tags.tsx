/** Preserve source spelling and show how many tags are hidden on compact cards. */
export function SkillTags({
  skills,
  limit = skills.length,
}: {
  skills: { name: string }[];
  limit?: number;
}) {
  return (
    <span className="flex flex-wrap gap-1.5 text-xs text-[#d2cfdb] empty:hidden [&>span]:max-w-full [&>span]:rounded-md [&>span]:bg-[#24242d] [&>span]:px-2 [&>span]:py-1">
      {skills.slice(0, limit).map(({ name }) => (
        <span key={name}>{name}</span>
      ))}
      {skills.length > limit && <span>+{skills.length - limit}</span>}
    </span>
  );
}
