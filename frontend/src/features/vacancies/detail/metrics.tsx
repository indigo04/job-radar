import type { Assessment } from "../types";
const names: Record<string, string> = {
  skills: "Skills",
  role: "Role",
  work: "Work format",
  english: "English",
  experience: "Experience",
  salary: "Salary",
};

/** Show the assessed fraction and distinguish neutral criteria without relying on color alone. */
export function Metrics({ criteria }: { criteria: Assessment["criteria"] }) {
  return (
    <div className="grid w-full min-w-0 flex-1 gap-x-[6%] gap-y-3 text-xs @min-[20rem]:grid-cols-2">
      {Object.entries(criteria).map(([key, criterion]) => (
        <div key={key}>
          <div className="flex justify-between gap-1">
            <span>
              {names[key]}
              {!criterion.assessed && " *"}
            </span>
            <b className="font-mono font-medium text-[#ffc4cd]">
              {Number(criterion.points.toFixed(1))}/{criterion.weight}
            </b>
          </div>
          <div
            className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#3b3039]"
            aria-hidden="true"
          >
            <div
              className={
                criterion.assessed
                  ? "h-full bg-linear-to-r from-[#fa163c] to-[#ff6275]"
                  : "h-full bg-[#897782]"
              }
              style={{
                width: (100 * criterion.points) / criterion.weight + "%",
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
