import { Check } from "lucide-react";
import type { Assessment } from "../types";
/** Explain partial proficiency and separate optional requirements from missing ones. */
export function Evidence({ skills }: { skills: Assessment["skills"] }) {
  return (
    <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[#40303a] pt-4 text-xs empty:hidden">
      {skills.map((tag) => (
        <span
          key={tag.skill}
          className={
            "flex max-w-full items-center gap-1 rounded-md px-2 py-1 " +
            (tag.fit === 1
              ? "bg-[#17302f] text-[#92e8cf]"
              : "bg-[#412331] text-[#ffa4b1]")
          }
        >
          {!tag.matched ? (
            "Missing: "
          ) : tag.fit === 0 ? (
            "Below level: "
          ) : tag.fit === 0.5 ? (
            "Level unknown: "
          ) : (
            <Check className="size-3.5" />
          )}
          {tag.skill}
          {tag.priority === "preferred" && " (preferred)"}
        </span>
      ))}
    </div>
  );
}
