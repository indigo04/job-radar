"use client";

import { panel, primary } from "../../components/styles";
import { columns } from "./presentation";
import { SkillDialog } from "./skill-dialog";
import { SkillRow } from "./skill-row";
import { SkillToolbar } from "./skill-toolbar";
import type { ProfileSnapshot } from "./types";
import { memberships, skillKey } from "./skills";
import { Activity } from "./activity";
import { useProfile } from "./use-profile";

/** The list is read-only until a single add or edit dialog opens. */
export function Editor({
  initial,
  endpoint,
}: {
  initial: ProfileSnapshot;
  endpoint: string;
}) {
  const {
    snapshot,
    restore,
    discard,
    roles,
    track,
    setTrack,
    visible,
    required,
    search,
    setSearch,
    target,
    setTarget,
    catalog,
    apply,
    save,
    saving,
    dirty,
    status,
  } = useProfile(initial, endpoint);
  return (
    <>
      <button
        className={
          primary +
          " w-full tablet:w-auto" +
          (dirty ? " sticky top-3 z-20 shadow-lg" : "")
        }
        onClick={save}
        disabled={saving}
      >
        Save &amp; rescore
      </button>
      <p
        role="status"
        className="col-span-full text-sm text-muted empty:hidden"
      >
        <span>{status}</span>
        {dirty && !saving && (
          <span className="ml-1 text-bright">
            Use Save &amp; rescore before leaving this page.{" "}
            <button className="min-h-11 underline" onClick={discard}>
              Discard draft
            </button>
          </span>
        )}
      </p>
      <Activity
        key={snapshot.version}
        current={snapshot.profile}
        locked={dirty || saving}
        endpoint={endpoint}
        restore={restore}
      />
      <fieldset disabled={saving} className={panel + " col-span-full"}>
        <SkillToolbar
          roles={roles}
          track={track}
          onTrack={setTrack}
          search={search}
          onSearch={setSearch}
          onAdd={() => setTarget("")}
          count={visible.length}
        />
        <div
          aria-hidden
          className={
            columns +
            " hidden border-t border-edge bg-white/3 py-2.5 text-xs font-medium text-muted tablet:grid"
          }
        >
          <span>Skill</span>
          <span>Proficiency</span>
          <span>Assigned roles</span>
        </div>
        <ul aria-label="Skills">
          {visible.map((item) => (
            <SkillRow
              key={skillKey(item.skill)}
              skill={item.skill}
              roles={memberships(item, roles)}
              onEdit={() => setTarget(skillKey(item.skill))}
            />
          ))}
        </ul>
        {!visible.length && (
          <p className="border-t border-edge p-8 text-center text-sm text-muted">
            No skills match your search.
          </p>
        )}
      </fieldset>
      {target !== null && (
        <SkillDialog
          key={target}
          item={catalog.get(target)}
          catalog={catalog}
          roles={roles}
          track={track}
          required={required}
          onClose={() => setTarget(null)}
          onEdit={setTarget}
          onApply={apply}
        />
      )}
    </>
  );
}
