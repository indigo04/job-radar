import { useState } from "react";
import { Plus } from "lucide-react";
import { field, primary } from "../../components/styles";

/** Keep the pending name local and clear it only after the editor accepts it. */
export function AddSkill({ add }: { add: (name: string) => boolean }) {
  const [draft, setDraft] = useState("");
  return (
    <form
      className="flex min-w-0 items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const name = draft.trim();
        if (name && add(name)) setDraft("");
      }}
    >
      <input
        className={field + " flex-1"}
        aria-label="New skill"
        placeholder="New skill"
        maxLength={128}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <button className={primary} disabled={!draft.trim()}>
        <Plus className="max-phone:hidden" />
        Add skill
      </button>
    </form>
  );
}
