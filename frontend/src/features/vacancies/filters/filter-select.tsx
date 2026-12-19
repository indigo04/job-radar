"use client";

import { useRef, useState } from "react";
import { SelectField, type Choice } from "../../../components/select-field";

/** Submit the new value synchronously with the current search text and sibling filters. */
export function FilterSelect({
  name,
  label,
  initial,
  options,
}: {
  name: string;
  label: string;
  initial: string;
  options: Choice[];
}) {
  const [value, setValue] = useState(initial);
  const field = useRef<HTMLInputElement>(null);
  return (
    <>
      <input type="hidden" name={name} value={value} ref={field} />
      <SelectField
        label={label}
        value={value}
        options={options}
        className={value ? "border-accent/60 text-bright" : ""}
        onChange={(next) => {
          // Next Form reads FormData before React commits a state update.
          const input = field.current!;
          input.value = next;
          setValue(next);
          input.form!.requestSubmit();
        }}
      />
    </>
  );
}
