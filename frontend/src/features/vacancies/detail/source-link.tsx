"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";

/** Keep native new-tab navigation even if the owner session expires or saving fails. */
export function SourceLink({
  id,
  publishedAt,
  url,
  opened,
  endpoint,
  className,
  children,
}: {
  id: string;
  publishedAt: string | null;
  url: string;
  opened?: boolean;
  endpoint: string;
  className: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  async function record() {
    if (opened) return;
    setFailed(false);
    try {
      const response = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        redirect: "error",
        keepalive: true,
        body: JSON.stringify({ jobId: id, publishedAt }),
      });
      if (!response.ok) throw new Error("Could not save the marker");
      router.refresh();
    } catch {
      setFailed(true);
    }
  }
  return (
    <div className="grid min-w-0 grow gap-1">
      <a
        className={className}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={record}
        onAuxClick={(event) => {
          if (event.button === 1) void record();
        }}
      >
        {children}
      </a>
      {opened ? (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300">
          <Check className="size-4" />
          Opened
        </span>
      ) : (
        failed && (
          <span role="status" className="text-xs text-bright">
            Could not save the opened label.
          </span>
        )
      )}
    </div>
  );
}
