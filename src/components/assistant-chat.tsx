"use client";

import { type FormEvent, useRef, useState } from "react";

import { buttonClass, inputClass, secondaryButtonClass } from "@/components/ui";

interface Step {
  label: string;
  status: "started" | "done" | "failed";
  detail?: string;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  steps: Step[];
}

type StreamEvent =
  | { type: "step"; id: string; label: string; status: Step["status"]; detail?: string }
  | { type: "text"; text: string }
  | { type: "done" };

const SUGGESTIONS = [
  "Where do things stand?",
  "Find me remote jobs that fit my resume",
  "Show my best matches",
  "Apply to the ones that qualify",
];

function StepRow({ step }: { step: Step }) {
  return (
    <li className="flex gap-2.5 py-1" data-status={step.status}>
      {step.status === "started" ? (
        <span
          aria-label="In progress"
          className="mt-0.5 inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-hairline-strong border-t-primary"
        />
      ) : (
        <span
          aria-label={step.status === "done" ? "Done" : "Failed"}
          className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${
            step.status === "done" ? "bg-success" : "bg-danger"
          }`}
        >
          {step.status === "done" ? "✓" : "✕"}
        </span>
      )}
      <span className="text-sm">
        <span className="text-ink">{step.label}</span>
        {step.detail ? <span className="text-ink-subtle"> · {step.detail}</span> : null}
      </span>
    </li>
  );
}

export function AssistantChat({ initial }: { initial: Message[] }) {
  const [messages, setMessages] = useState(initial);
  const [draft, setDraft] = useState("");
  const [working, setWorking] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const scroll = () => requestAnimationFrame(() => end.current?.scrollIntoView({ block: "end" }));

  async function send(text: string) {
    const message = text.trim();
    if (!message || working) return;
    setDraft("");
    setWorking(true);
    const replyId = `reply-${Date.now()}`;
    setMessages((all) => [
      ...all,
      { id: `you-${Date.now()}`, role: "user", content: message, steps: [] },
      { id: replyId, role: "assistant", content: "", steps: [] },
    ]);
    scroll();

    const update = (change: (reply: Message) => Message) =>
      setMessages((all) => all.map((item) => (item.id === replyId ? change(item) : item)));

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message }),
      });
      if (!response.ok || !response.body) throw new Error("The assistant did not answer.");

      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      const order: string[] = [];
      const steps = new Map<string, Step>();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as StreamEvent;
          if (event.type === "step") {
            if (!steps.has(event.id)) order.push(event.id);
            steps.set(event.id, {
              label: event.label,
              status: event.status,
              ...(event.detail ? { detail: event.detail } : {}),
            });
            const list = order.flatMap((id) => steps.get(id) ?? []);
            update((reply) => ({ ...reply, steps: list }));
          } else if (event.type === "text") {
            update((reply) => ({ ...reply, content: event.text }));
          }
          scroll();
        }
      }
    } catch (error) {
      update((reply) => ({
        ...reply,
        content: error instanceof Error ? error.message : "Something went wrong.",
      }));
    } finally {
      setWorking(false);
      scroll();
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void send(draft);
  }

  return (
    <div className="flex flex-col gap-4">
      {messages.length === 0 ? (
        <p className="text-sm text-ink-muted">
          Ask me to find jobs, change what you are looking for, or start applying. I show each step
          as I go.
        </p>
      ) : null}

      <ol className="flex flex-col gap-4" data-testid="chat">
        {messages.map((item) =>
          item.role === "user" ? (
            <li
              key={item.id}
              className="self-end rounded-xl bg-primary px-4 py-2.5 text-sm text-white"
            >
              {item.content}
            </li>
          ) : (
            <li
              key={item.id}
              className="max-w-[44rem] rounded-xl border border-hairline bg-surface-1 px-4 py-3"
              data-testid="assistant-reply"
            >
              {item.steps.length > 0 ? (
                <ol className="mb-2 border-b border-hairline pb-2" data-testid="steps">
                  {item.steps.map((step, index) => (
                    <StepRow key={`${item.id}-${index}`} step={step} />
                  ))}
                </ol>
              ) : null}
              {item.content ? (
                <p className="whitespace-pre-wrap text-sm leading-6 text-ink">{item.content}</p>
              ) : (
                <p className="text-sm text-ink-tertiary">Working…</p>
              )}
            </li>
          ),
        )}
      </ol>
      <div ref={end} />

      <div className="flex flex-wrap gap-2">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className={secondaryButtonClass}
            disabled={working}
            onClick={() => void send(suggestion)}
          >
            {suggestion}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="flex gap-2">
        <label htmlFor="assistant-message" className="sr-only">
          Message
        </label>
        <input
          id="assistant-message"
          className={`${inputClass} flex-1`}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="For example: only remote jobs open to Uganda"
          maxLength={2000}
          disabled={working}
        />
        <button type="submit" className={buttonClass} disabled={working || !draft.trim()}>
          {working ? "Working…" : "Send"}
        </button>
      </form>
    </div>
  );
}
