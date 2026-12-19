import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";

export type Choice = { value: string | null; label: string };

/**
 * A controlled, single-choice field shared by both interactive routes.
 * A null option clears the filter or skill level. Keep the API's empty string
 * at the boundary and render the selected label even before hydration.
 */
export function SelectField({
  label,
  value,
  options,
  onChange,
  className = "",
}: {
  label: string;
  value: string;
  options: Choice[];
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <Select.Root
      items={options}
      value={value || null}
      onValueChange={(next) => onChange(next ?? "")}
      modal={false}
    >
      <Select.Trigger
        aria-label={label}
        value={value}
        type="button"
        className={
          "group inline-flex h-11 min-w-0 items-center justify-between gap-2 rounded-lg border border-edge bg-control px-3.5 text-left text-sm font-medium hover:border-muted/60 focus-visible:border-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30 data-popup-open:border-accent data-popup-open:shadow-[0_0_0_3px_#ff304b1a] " +
          className
        }
      >
        <Select.Value className="truncate" />
        <Select.Icon className="text-muted group-data-popup-open:rotate-180 group-data-popup-open:text-bright motion-safe:transition-transform">
          <ChevronDown className="size-4" aria-hidden />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner
          alignItemWithTrigger={false}
          align="start"
          sideOffset={7}
          collisionPadding={8}
          className="z-50"
        >
          <Select.Popup className="w-max min-w-(--anchor-width) max-w-(--available-width) overflow-hidden rounded-xl border border-white/15 bg-linear-to-b from-[#22212b] to-[#16161e] text-sm font-medium text-ink shadow-[0_12px_36px_#000a,inset_0_1px_0_#ffffff08] outline-none motion-safe:transition-opacity motion-safe:duration-100 motion-safe:data-starting-style:opacity-0">
            <Select.List className="max-h-[min(21rem,calc(var(--available-height)-2px))] overflow-y-auto overscroll-contain space-y-0.5 p-1.5 outline-none [scrollbar-width:thin] [scrollbar-color:var(--color-edge)_transparent]">
              {options.map((item) => (
                <Select.Item
                  key={item.value}
                  value={item.value}
                  className="flex min-h-10 cursor-pointer items-center justify-between gap-4 rounded-lg px-2.5 py-2 outline-none select-none data-highlighted:bg-white/9 data-selected:bg-accent/13 data-selected:text-bright data-selected:data-highlighted:bg-accent/20 pointer-coarse:min-h-11"
                >
                  <Select.ItemText>{item.label}</Select.ItemText>
                  <span className="size-4 shrink-0">
                    <Select.ItemIndicator>
                      <Check className="size-4" strokeWidth={2.5} aria-hidden />
                    </Select.ItemIndicator>
                  </span>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
