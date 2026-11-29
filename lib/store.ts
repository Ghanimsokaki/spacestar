"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { STARTER_LOADOUT, STARTER_PARTS } from "./parts";
import { idbStorage, migrateLocalToIDB } from "./idbsave";
import { deriveStats, xpForLevel } from "./stats";
import type {
  Loadout,
  NetRole,
  OutpostData,
  Toast,
  DerivedStats,
} from "./types";

export type PanelId =
  | "none"
  | "hangar"
  | "shop"
  | "map"
  | "pause"
  | "chat"
  | "menu";

interface ChatMsg {
  id: number;
  name: string;
  text: string;
}

export interface GameState {
  // --- identity ---
  playerName: string;
  setPlayerName: (n: string) => void;

  // --- RPG progression (persisted) ---
  credits: number;
  xp: number;
  level: number;
  kills: number;
  chestsOpened: number;
  openedChestIds: string[];
  claimedOutposts: string[];
  inventory: string[]; // owned part ids (in addition to equipped)
  loadout: Loadout;

  // --- session state (not persisted meaningfully) ---
  running: boolean;
  panel: PanelId;
  shopOutpost: string | null; // outpost id whose shop is open
  hull: number;
  shield: number;
  stats: DerivedStats;
  toasts: Toast[];
  chat: ChatMsg[];
  chatOpen: boolean;
  prompt: string | null; // contextual "Press E ..." prompt
  damageFlash: number;
  paused: boolean;

  // --- multiplayer ---
  role: NetRole;
  roomCode: string | null;
  peers: { id: string; name: string }[];
  netStatus: string;
  /** round-trip time to the host/server, ms (0 = unknown/solo) */
  ping: number;

  // --- world state shared in session ---
  outposts: Record<string, OutpostData>;

  // --- actions ---
  startGame: (role: NetRole, roomCode?: string | null) => void;
  stopGame: () => void;
  setPanel: (p: PanelId) => void;
  setShop: (id: string | null) => void;
  setHull: (v: number) => void;
  setShield: (v: number) => void;
  damageFlashNow: () => void;
  setPrompt: (p: string | null) => void;
  toast: (text: string, kind?: Toast["kind"]) => void;
  pushChat: (name: string, text: string) => void;
  setChatOpen: (b: boolean) => void;
  addCredits: (n: number) => void;
  addXp: (n: number) => void;
  addKill: (kind?: string) => void;
  addChest: () => void;
  claimOutpost: (id: string) => void;
  applyClaim: (id: string, by: string, byName: string) => void;
  unlockPart: (id: string, free?: boolean) => void;
  buyPart: (id: string, price: number) => boolean;
  equipPart: (id: string) => void;
  sellPart: (id: string) => number;
  markChestOpened: (id: string) => boolean;
  recomputeStats: () => void;
  setRole: (r: NetRole, code: string | null) => void;
  setPeers: (p: { id: string; name: string }[]) => void;
  setNetStatus: (s: string) => void;
  setPing: (ms: number) => void;
  setPaused: (b: boolean) => void;
}

let toastId = 1;
let chatId = 1;

const initialLoadout: Loadout = { ...STARTER_LOADOUT };

export const useGame = create<GameState>()(
  persist(
    (set, get) => ({
      playerName: "Pilot-" + Math.floor(1000 + Math.random() * 9000),
      setPlayerName: (n) => set({ playerName: n.slice(0, 18) || "Pilot" }),

      credits: 500,
      xp: 0,
      level: 1,
      kills: 0,
      chestsOpened: 0,
      openedChestIds: [],
      claimedOutposts: [],
      inventory: [...STARTER_PARTS],
      loadout: { ...initialLoadout },

      running: false,
      panel: "none",
      shopOutpost: null,
      hull: 160,
      shield: 70,
      stats: deriveStats(initialLoadout, 1),
      toasts: [],
      chat: [],
      chatOpen: false,
      prompt: null,
      damageFlash: 0,
      paused: false,

      role: "solo",
      roomCode: null,
      peers: [],
      netStatus: "",
      ping: 0,

      outposts: {
        out_cinder: { claimedBy: null, claimedByName: null },
        out_verdan: { claimedBy: null, claimedByName: null },
        out_aridis: { claimedBy: null, claimedByName: null },
        out_ferrum: { claimedBy: null, claimedByName: null },
        out_glacia: { claimedBy: null, claimedByName: null },
        out_mirage: { claimedBy: null, claimedByName: null },
        out_zyphos: { claimedBy: null, claimedByName: null },
        out_nyx: { claimedBy: null, claimedByName: null },
      },

      startGame: (role, roomCode) => {
        const st = get();
        const stats = deriveStats(st.loadout, st.level);
        set({
          running: true,
          panel: "none",
          paused: false,
          role,
          roomCode: roomCode ?? null,
          stats,
          // fresh session launch = fully repaired ship
          hull: stats.maxHull,
          shield: stats.maxShield,
          toasts: [],
          chat: [],
        });
      },
      stopGame: () =>
        set({
          running: false,
          panel: "menu",
          paused: false,
          chatOpen: false,
          prompt: null,
        }),
      setPanel: (p) => set({ panel: p }),
      setShop: (id) => set({ shopOutpost: id, panel: id ? "shop" : "none" }),
      setHull: (v) => set({ hull: v }),
      setShield: (v) => set({ shield: v }),
      damageFlashNow: () => set({ damageFlash: Date.now() }),
      setPrompt: (p) => {
        if (get().prompt !== p) set({ prompt: p });
      },
      toast: (text, kind = "info") => {
        const id = toastId++;
        set({ toasts: [...get().toasts, { id, text, kind }] });
        setTimeout(() => {
          set({ toasts: get().toasts.filter((t) => t.id !== id) });
        }, 4200);
      },
      pushChat: (name, text) =>
        set({
          chat: [...get().chat, { id: chatId++, name, text }].slice(-60),
        }),
      setChatOpen: (b) => set({ chatOpen: b }),
      addCredits: (n) => set({ credits: Math.max(0, get().credits + n) }),
      addXp: (n) => {
        let { xp, level } = get();
        xp += n;
        let needed = xpForLevel(level);
        while (xp >= needed) {
          xp -= needed;
          level += 1;
          needed = xpForLevel(level);
          const stats = deriveStats(get().loadout, level);
          set({
            level,
            stats,
            hull: stats.maxHull,
            shield: stats.maxShield,
          });
          get().toast(`LEVEL UP — You are now level ${level}!`, "good");
        }
        set({ xp });
      },
      addKill: () => set({ kills: get().kills + 1 }),
      addChest: () => set({ chestsOpened: get().chestsOpened + 1 }),
      markChestOpened: (id) => {
        const st = get();
        if (st.openedChestIds.includes(id)) return false;
        set({
          openedChestIds: [...st.openedChestIds, id],
          chestsOpened: st.chestsOpened + 1,
        });
        return true;
      },
      claimOutpost: (id) => {
        const st = get();
        if (st.claimedOutposts.includes(id)) return;
        set({ claimedOutposts: [...st.claimedOutposts, id] });
      },
      applyClaim: (id, by, byName) => {
        const outposts = {
          ...get().outposts,
          [id]: { claimedBy: by, claimedByName: byName },
        };
        set({ outposts });
      },
      unlockPart: (id, free) => {
        const st = get();
        if (st.inventory.includes(id)) return;
        set({ inventory: [...st.inventory, id] });
        if (!free) get().toast(`New part acquired`, "loot");
      },
      buyPart: (id, price) => {
        const st = get();
        if (st.credits < price) {
          get().toast("Not enough credits", "bad");
          return false;
        }
        if (st.inventory.includes(id)) {
          get().toast("Already owned", "info");
          return false;
        }
        set({
          credits: st.credits - price,
          inventory: [...st.inventory, id],
        });
        get().toast(`Purchased & stored in hangar`, "good");
        return true;
      },
      equipPart: (id) => {
        const st = get();
        const part = id;
        // find category by elimination
        const cats: (keyof Loadout)[] = [
          "hull",
          "engine",
          "weapon",
          "shield",
          "cockpit",
          "wing",
          "utility",
        ];
        // import avoided for circularity: match by prefix
        const cat = categoryOfPart(part);
        if (!cat) return;
        if (!st.inventory.includes(part)) {
          get().toast("You don't own this part", "bad");
          return;
        }
        const loadout = { ...st.loadout, [cat]: part } as Loadout;
        const stats = deriveStats(loadout, st.level);
        set({
          loadout,
          stats,
          hull: Math.min(st.hull, stats.maxHull) || stats.maxHull,
          shield: Math.min(st.shield, stats.maxShield) || stats.maxShield,
        });
        void cats;
        get().toast(`Equipped`, "good");
      },
      sellPart: (id) => {
        const st = get();
        const equipped = Object.values(st.loadout).includes(id);
        if (equipped) {
          get().toast("Unequip it first", "bad");
          return 0;
        }
        const idx = st.inventory.indexOf(id);
        if (idx === -1) return 0;
        // price-based sell handled by caller
        return 1;
      },
      recomputeStats: () => {
        const st = get();
        set({ stats: deriveStats(st.loadout, st.level) });
      },
      setRole: (r, code) => set({ role: r, roomCode: code }),
      setPeers: (p) => set({ peers: p }),
      setNetStatus: (s) => set({ netStatus: s }),
      setPing: (ms) => set({ ping: ms }),
      setPaused: (b) => set({ paused: b }),
    }),
    {
      name: "spacestar-save-v1",
      // IndexedDB (async) with automatic localStorage migration; see lib/idbsave.ts
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => ({
        playerName: s.playerName,
        credits: s.credits,
        xp: s.xp,
        level: s.level,
        kills: s.kills,
        chestsOpened: s.chestsOpened,
        openedChestIds: s.openedChestIds,
        claimedOutposts: s.claimedOutposts,
        inventory: s.inventory,
        loadout: s.loadout,
      }),
    }
  )
);

/** part id prefix → category (avoids import cycles / serialization) */
export function categoryOfPart(
  id: string
): "hull" | "engine" | "weapon" | "shield" | "cockpit" | "wing" | "utility" | null {
  if (id.startsWith("hull_")) return "hull";
  if (id.startsWith("eng_")) return "engine";
  if (id.startsWith("wep_")) return "weapon";
  if (id.startsWith("shd_")) return "shield";
  if (id.startsWith("cpk_")) return "cockpit";
  if (id.startsWith("wing_")) return "wing";
  if (id.startsWith("utl_")) return "utility";
  return null;
}

// one-time migration of any old localStorage save into IndexedDB
void migrateLocalToIDB();
