import { Terminal } from "lucide-react";

import type { DemoEvent } from "../demo/model.js";

export function DemoEventLog({ events }: { events: readonly DemoEvent[] }) {
  return (
    <section className="demo-event-log">
      <div className="event-log-heading">
        <Terminal size={16} aria-hidden="true" />
        <strong>Protocol event stream</strong>
        <span>
          Local narration{" · "}live network reads
        </span>
      </div>
      <div className="event-list">
        {events.map((event) => (
          <div
            className={`event-row tone-${event.tone}`}
            key={event.id}
            data-tone={event.tone}
          >
            <time>
              {new Date(event.timestamp).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })}
            </time>
            <i />
            <strong>{event.title}</strong>
            <span>{event.detail}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
