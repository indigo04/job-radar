"use client";

import { field, panel, primary } from "../../components/styles";
import { AddSkill } from "./add-skill";
import { SkillRow } from "./skill-row";
import { skillName, type ProfileSnapshot } from "./types";
import { useProfile } from "./use-profile";

const roles: Record<string, string> = {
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
    profile,
    track,
    setTrack,
    skills,
    replace,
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
            {profile.tracks.map((item) => (
              <option key={item.role} value={item.role}>
                {roles[item.role]}
              </option>
            ))}
          </select>
        </label>
        <AddSkill key={track} add={add} />
        <div className="col-span-full grid grid-cols-[repeat(auto-fit,minmax(min(22rem,100%),1fr))] gap-x-8">
          {skills.map((skill, index) => (
            <SkillRow
              key={skillName(skill) + index}
              skill={skill}
              required={Boolean(track) && skills.length === 1}
              onChange={(next) =>
                replace(skills.map((item, i) => (i === index ? next : item)))
              }
              onRemove={() => replace(skills.filter((_, i) => i !== index))}
            />
          ))}
        </div>
      </fieldset>
    </>
  );
}
