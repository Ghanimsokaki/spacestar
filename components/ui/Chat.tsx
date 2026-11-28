"use client";

import { useEffect, useRef, useState } from "react";
import { useGame } from "../../lib/store";
import { net } from "../../lib/net";

export default function Chat({ onSend }: { onSend: (text: string) => void }) {
  const chat = useGame((s) => s.chat);
  const open = useGame((s) => s.chatOpen);
  const setOpen = useGame((s) => s.setChatOpen);
  const name = useGame((s) => s.playerName);
  const role = useGame((s) => s.role);
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [chat]);

  if (!open) {
    return (
      <div className="pointer-events-none absolute bottom-24 left-4 w-80 space-y-1">
        {chat.slice(-5).map((m) => (
          <div key={m.id} className="rounded bg-black/60 px-2.5 py-1 text-[11px] backdrop-blur">
            <span className="text-cyan">{m.name}: </span>
            <span className="text-white/85">{m.text}</span>
          </div>
        ))}
        {role !== "solo" && (
          <div className="text-[10px] text-white/30">press ENTER to chat</div>
        )}
      </div>
    );
  }

  return (
    <div className="absolute bottom-24 left-4 w-96">
      <div
        ref={listRef}
        className="mb-1.5 max-h-56 overflow-y-auto rounded border border-edge bg-black/75 p-2 backdrop-blur"
      >
        {chat.length === 0 && (
          <div className="py-3 text-center text-[11px] text-white/35">
            {role === "solo"
              ? "You're flying solo — create or join a server for multiplayer chat."
              : "Say hi to your wingmates 👋"}
          </div>
        )}
        {chat.map((m) => (
          <div key={m.id} className="px-1 py-0.5 text-[11.5px]">
            <span className="text-cyan">{m.name}: </span>
            <span className="text-white/85">{m.text}</span>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          ref={inputRef}
          value={text}
          maxLength={140}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") {
              const t = text.trim();
              if (t) {
                useGame.getState().pushChat(name, t);
                if (net.connectedCount > 0) net.send({ t: "chat", name, text: t });
                onSend(t);
              }
              setText("");
              setOpen(false);
              document.exitPointerLock?.();
              // hop straight back into the cockpit
              setTimeout(() => document.querySelector("canvas")?.requestPointerLock?.(), 30);
            }
            if (e.key === "Escape") {
              setText("");
              setOpen(false);
              setTimeout(() => document.querySelector("canvas")?.requestPointerLock?.(), 30);
            }
          }}
          placeholder={`message ${role === "solo" ? "(solo)" : "room " + (net.code ?? "")}…`}
          className="flex-1 rounded border border-cyan/50 bg-black/80 px-3 py-2 text-sm text-white outline-none focus:border-cyan"
        />
        <button
          onClick={() => {
            const t = text.trim();
            if (t) {
              useGame.getState().pushChat(name, t);
              if (net.connectedCount > 0) net.send({ t: "chat", name, text: t });
            }
            setText("");
            setOpen(false);
          }}
          className="rounded border border-cyan/60 bg-cyan/15 px-4 text-sm text-cyan hover:bg-cyan/25"
        >
          SEND
        </button>
      </div>
    </div>
  );
}
