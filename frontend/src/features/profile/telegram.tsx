import { useState } from "react";

export type Receipt = {
  id: string;
  updatedAt: string;
  title: string;
  company: string;
  status: string;
  reason: string | null;
  attempts: number;
  retried: boolean;
};

/** An unknown acknowledgement can still mean success. Require a separate confirmation per message. */
function ReceiptRow({ item, url }: { item: Receipt; url: string }) {
  const [state, setState] = useState<
    "idle" | "confirm" | "sending" | "queued" | "unknown"
  >("idle");
  async function send() {
    setState("sending");
    try {
      const response = await fetch(url, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          updatedAt: item.updatedAt,
          confirmedMissing: true,
        }),
      });
      if (!response.ok) throw Error();
      setState("queued");
    } catch {
      setState("unknown");
    }
  }
  return (
    <li className="grid gap-1 border-t border-edge py-3">
      <strong className="text-ink">
        {item.company} · {item.title}
      </strong>
      <p>
        {new Date(item.updatedAt).toLocaleString()} · {item.attempts} attempts ·{" "}
        {item.status}
      </p>
      {item.reason && <p className="text-bright">{item.reason}</p>}
      {item.retried && <p>Manual retry used</p>}
      {item.status === "FAILED" && !item.retried && (
        <div>
          {state === "idle" && (
            <button
              className="min-h-11 text-bright"
              onClick={() => setState("confirm")}
            >
              Review retry
            </button>
          )}
          {state === "confirm" && (
            <>
              <p>
                Check the bot chat first. The message may already be there. Send
                one more copy only if it is missing.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  className="min-h-11 font-semibold text-bright"
                  onClick={send}
                >
                  Missing, retry once
                </button>
                <button className="min-h-11" onClick={() => setState("idle")}>
                  Cancel
                </button>
              </div>
            </>
          )}
          {state === "sending" && <span>Requesting retry…</span>}
          {state === "queued" && (
            <span>Retry queued. Reopen this panel to check delivery.</span>
          )}
          {state === "unknown" && (
            <span>
              Retry unconfirmed. Reopen this panel to check the latest status.
            </span>
          )}
        </div>
      )}
    </li>
  );
}

/** Show recent API acknowledgements without displaying bot credentials or private chat IDs. */
export function Telegram({ items, url }: { items: Receipt[]; url: string }) {
  return items.length ? (
    <>
      <p>
        Recent Telegram attempts. Sent means Telegram acknowledged the message.
      </p>
      <ul>
        {items.map((item) => (
          <ReceiptRow key={item.id} item={item} url={url} />
        ))}
      </ul>
    </>
  ) : (
    <p>No Telegram deliveries yet.</p>
  );
}
