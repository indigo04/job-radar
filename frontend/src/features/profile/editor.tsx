"use client";

import { field, panel, primary } from "../../components/styles";
import { AddSkill } from "./add-skill";
import { SkillRow } from "./skill-row";
import type { ProfileSnapshot } from "./types";
import { skillKey } from "./skills";
import { useProfile } from "./use-profile";

const labels: Record<string, string> = {
  FRONTEND: "Frontend",
  FULLSTACK: "Full-stack",
  BLOCKCHAIN: "Blockchain",
  BACKEND: "Backend",
};

/** This client boundary belongs only to the profile route. Inputs share one versioned draft. */
export function Editor({
  initial,
  endpoint,
}: {
  initial: ProfileSnapshot;
  endpoint: string;
}) {
  const {
    roles,
    track,
    setTrack,
    visible,
    required,
    change,
    assign,
    add,
    save,
    saving,
    status,
  } = useProfile(initial, endpoint);
  return (
    <>
      <button
        className={primary + " w-full tablet:w-auto"}
        onClick={save}
        disabled={saving}
      >
        Save &amp; rescore
      </button>
      <p role="status" className="col-span-full text-muted empty:hidden">
        {status}
      </p>
      <fieldset
        disabled={saving}
        className={
          panel +
          " col-span-full grid grid-cols-1 gap-4 p-3 phone:p-4 split:grid-cols-[auto_minmax(0,1fr)] split:p-6"
        }
      >
        <label className="flex items-center gap-2 font-medium">
          Skills for
          <select
            className={field + " flex-1"}
            value={track}
            onChange={(event) => setTrack(event.target.value)}
          >
            <option value="">All roles</option>
            {roles.map((role) => (
              <option key={role} value={role}>
                {labels[role]}
              </option>
            ))}
          </select>
        </label>
        <AddSkill key={track} add={add} />
        <p className="col-span-full text-sm text-muted">
          <strong className="text-ink">{visible.length} skills</strong> · One
          level applies across roles. Select a role below a skill to change its
          assignment.
          {track
            ? " Remove affects only this role."
            : " Add and remove apply to all roles."}
        </p>
        <div className="col-span-full grid grid-cols-[repeat(auto-fit,minmax(min(24rem,100%),1fr))] gap-x-8">
          {visible.map((item) => (
            <SkillRow
              key={skillKey(item.skill)}
              item={item}
              roles={roles}
              labels={labels}
              track={track}
              required={required}
              onChange={(skill) => change(item, skill)}
              onAssign={(nextRoles) => assign(item, nextRoles)}
            />
          ))}
        </div>
      </fieldset>
    </>
  );
}
