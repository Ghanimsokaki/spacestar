"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useGame } from "../lib/store";
import MainMenu from "../components/ui/MainMenu";
import Hangar from "../components/ui/Hangar";

const GameClient = dynamic(() => import("../components/game/GameClient"), {
  ssr: false,
  loading: () => (
    <div className="flex h-screen items-center justify-center bg-void">
      <div className="text-center">
        <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-2 border-cyan border-t-transparent" />
        <div className="text-xs tracking-[0.4em] text-cyan">
          WARMING ENGINES…
        </div>
      </div>
    </div>
  ),
});

export default function Home() {
  const running = useGame((s) => s.running);
  const startGame = useGame((s) => s.startGame);
  const [hangarOpen, setHangarOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  // block browser scroll keys while playing
  useEffect(() => {
    const block = (e: KeyboardEvent) => {
      if (["Tab", " "].includes(e.key) && running) e.preventDefault();
    };
    window.addEventListener("keydown", block);
    return () => window.removeEventListener("keydown", block);
  }, [running]);

  if (!mounted) {
    return (
      <div className="flex h-screen items-center justify-center bg-void">
        <div className="text-xs tracking-[0.4em] text-cyan/70">
          LOADING SAVE…
        </div>
      </div>
    );
  }

  if (running) {
    return <GameClient />;
  }

  return (
    <>
      <MainMenu
        onPlay={(role, code) => {
          startGame(role, code);
        }}
        onHangar={() => setHangarOpen(true)}
      />
      {hangarOpen && <Hangar onClose={() => setHangarOpen(false)} />}
    </>
  );
}
