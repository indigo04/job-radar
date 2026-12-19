/** Reuse the same order and names for the read-only list and the edit dialog. */
export const proficiency = [
  { value: null, label: "Unspecified" },
  { value: "basic", label: "Basic" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
  { value: "expert", label: "Expert" },
];

export const roleLabels: Record<string, string> = {
  FRONTEND: "Frontend",
  FULLSTACK: "Full-stack",
  BLOCKCHAIN: "Blockchain",
  BACKEND: "Backend",
};

export const columns =
  "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 tablet:grid-cols-[minmax(0,1fr)_8.5rem_minmax(14.5rem,1.55fr)_4.5rem] split:grid-cols-[minmax(0,1fr)_11rem_minmax(0,1.4fr)_5rem] split:px-6";
