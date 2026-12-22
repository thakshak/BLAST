/* BLAST! — Showdown on Ring-9 rules engine.
 * Pure deterministic rules + room state, zero DOM/networking dependencies.
 * Runs in browser (window.BlastEngine) and in Node (module.exports) for tests.
 */
(function (root) {
  "use strict";

  const MIN_PLAYERS = 4;
  const MAX_PLAYERS = 7;
  const LOG_LIMIT = 80;
  const EVENT_LIMIT = 30;

  const DEFAULTS = {
    variant: "standard", // standard | beginner_standard | beginner_classic
    carry_over: false,
    presence_timeout_ms: 20000,
    rng: null,
  };

  const ROLES = {
    "role.marshal": {
      id: "role.marshal",
      name: "Sector Marshal",
      short: "Marshal",
      badge: "role_badge_marshal.png",
      color: "#FFB800",
      goal: "Space all Syndicate Raiders and the Lone Ghost.",
    },
    "role.agent": {
      id: "role.agent",
      name: "Undercover Agent",
      short: "Agent",
      badge: "role_badge_agent.png",
      color: "#00F0FF",
      goal: "Protect the Sector Marshal and share the Law victory.",
    },
    "role.raider": {
      id: "role.raider",
      name: "Syndicate Raider",
      short: "Raider",
      badge: "role_badge_raider.png",
      color: "#FF2E97",
      goal: "Space the Sector Marshal (unless Lone Ghost is the sole survivor).",
    },
    "role.ghost": {
      id: "role.ghost",
      name: "Lone Ghost",
      short: "Ghost",
      badge: "role_badge_ghost.png",
      color: "#8B5CF6",
      goal: "Be the sole survivor by spacing the Sector Marshal last.",
    },
  };

  const ROLE_DIST = {
    4: ["role.marshal", "role.ghost", "role.raider", "role.raider"],
    5: ["role.marshal", "role.ghost", "role.raider", "role.raider", "role.agent"],
    6: ["role.marshal", "role.ghost", "role.raider", "role.raider", "role.raider", "role.agent"],
    7: ["role.marshal", "role.ghost", "role.raider", "role.raider", "role.raider", "role.agent", "role.agent"],
  };

  const CHANNELS = {
    "channel.pulse": { id: "channel.pulse", name: "PULSE", icon: "icon_channel_pulse.png", color: "#FF2E97", warm: true },
    "channel.credit": { id: "channel.credit", name: "CREDIT", icon: "icon_channel_credit.png", color: "#FFB800", warm: true },
    "channel.void": { id: "channel.void", name: "VOID", icon: "icon_channel_void.png", color: "#00F0FF", warm: false },
    "channel.circuit": { id: "channel.circuit", name: "CIRCUIT", icon: "icon_channel_circuit.png", color: "#8B5CF6", warm: false },
  };

  const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const ANTIMATTER_RANKS = new Set(["2", "3", "4", "5", "6", "7", "8", "9"]);

  const CHARACTERS = [
    {
      id: "char.jax_vance",
      name: 'Jax "Scrapper" Vance',
      base_hp: 4,
      sprite: "char_jax_vance_idle.png",
      summary: "When you lose Power Cells and survive, draw that many cards.",
    },
    {
      id: "char.nova_reyes",
      name: 'Nova "Double-Down" Reyes',
      base_hp: 4,
      sprite: "char_nova_reyes_idle.png",
      summary: "Reveal your 2nd Phase 1 draw; if PULSE or CREDIT, draw a 3rd card.",
    },
    {
      id: "char.vex_korr",
      name: 'Vex "Switchblade" Korr',
      base_hp: 4,
      sprite: "char_vex_korr_idle.png",
      summary: "Use BLAST! as DODGE! and DODGE! as BLAST! (still counts for 1/turn).",
    },
    {
      id: "char.kael_solis",
      name: 'Kael "Pickpocket" Solis',
      base_hp: 3,
      sprite: "char_kael_solis_idle.png",
      summary: "When damaged by another player and you survive, steal 1 random card per damage.",
    },
    {
      id: "char.sable_cross",
      name: 'Sable "Siphon" Cross',
      base_hp: 4,
      sprite: "char_sable_cross_idle.png",
      summary: "Phase 1: may take 1st card randomly from another player's hand.",
    },
    {
      id: "char.mirage_7",
      name: "Mirage-7",
      base_hp: 4,
      sprite: "char_mirage_7_idle.png",
      summary: "Innate Holo-Decoy. Stacks with a real Holo-Decoy for 2 scans.",
    },
    {
      id: "char.orin_pike",
      name: 'Orin "Stargazer" Pike',
      base_hp: 4,
      sprite: "char_orin_pike_idle.png",
      summary: "Phase 1: look at top 3 cards, keep 2, return 1 on top of Draw Pile.",
    },
    {
      id: "char.ace_bellamy",
      name: 'Ace "Quantum" Bellamy',
      base_hp: 4,
      sprite: "char_ace_bellamy_idle.png",
      summary: 'Whenever you "Scan!", flip 2 cards, choose preferred result, discard both.',
    },
    {
      id: "char.drift_sato",
      name: 'Drift "Ghost-Line" Sato',
      base_hp: 3,
      sprite: "char_drift_sato_idle.png",
      summary: "Innate Grav-Bike (+1 distance others see you). Stacks with Grav-Bike.",
    },
    {
      id: "char.rico_dax",
      name: 'Rico "Junkyard" Dax',
      base_hp: 4,
      sprite: "char_rico_dax_idle.png",
      summary: "Phase 1: may take 1st card from top of Discard Pile.",
    },
    {
      id: "char.lyra_chen",
      name: 'Lyra "Hawkeye" Chen',
      base_hp: 4,
      sprite: "char_lyra_chen_idle.png",
      summary: "Innate Cyber-Optic (-1 distance to others, min 1). Stacks with Cyber-Optic.",
    },
    {
      id: "char.doc_mercer",
      name: 'Doc "Patchwork" Mercer',
      base_hp: 4,
      sprite: "char_doc_mercer_idle.png",
      summary: "Discard 2 hand cards to restore +1 Power Cell (works on lethal & 2p).",
    },
    {
      id: "char.brutus_hale",
      name: 'Brutus "Twin-Core" Hale',
      base_hp: 4,
      sprite: "char_brutus_hale_idle.png",
      summary: "Targets need 2 DODGE! effects to cancel your BLAST! cards (not Turret Sweep).",
    },
    {
      id: "char.echo_vale",
      name: 'Echo "Fast-Hands" Vale',
      base_hp: 4,
      sprite: "char_echo_vale_idle.png",
      summary: "Whenever your hand is empty (after resolution finishes), draw 1 card.",
    },
    {
      id: "char.valkor",
      name: "Valkor the Scavenger",
      base_hp: 4,
      sprite: "char_valkor_idle.png",
      summary: "Collect all remaining hand & in-play cards of any other spaced player.",
    },
    {
      id: "char.kidd_zero",
      name: 'Kidd "Trigger-Loop" Zero',
      base_hp: 4,
      sprite: "char_kidd_zero_idle.png",
      summary: "May play any number of BLAST! cards per turn at full weapon range.",
    },
  ];
  const CHAR_BY_ID = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));

  const CARD_DEFS = {
    // Blue-bordered Gear, Weapons & Hazards (10 types, 17 copies)
    "card.holo_decoy": {
      id: "card.holo_decoy",
      name: "Holo-Decoy",
      color: "blue",
      subtype: "gear",
      icon: "fx_holo_decoy_idle.png",
      is_sprite: true,
      target: "self",
      summary: 'Scan on BLAST! icon: PULSE counts as 1 DODGE!.',
    },
    "card.antimatter_charge": {
      id: "card.antimatter_charge",
      name: "Antimatter Charge",
      color: "blue",
      subtype: "hazard",
      icon: "fx_antimatter_orb_idle.png",
      is_sprite: true,
      target: "self",
      summary: "Start of turn scan: 2–9 VOID = 3 dmg; else pass clockwise.",
    },
    "card.cryo_lock": {
      id: "card.cryo_lock",
      name: "Cryo-Lock",
      color: "blue",
      subtype: "status",
      icon: "fx_cryo_cage_idle.png",
      is_sprite: true,
      target: "other_not_marshal",
      summary: "Lock non-Marshal. Scan PULSE to thaw or skip turn.",
    },
    "card.grav_bike": {
      id: "card.grav_bike",
      name: "Grav-Bike",
      color: "blue",
      subtype: "gear",
      icon: "icon_grav_bike.png",
      is_sprite: false,
      target: "self",
      summary: "Others see you at +1 bay distance.",
    },
    "card.cyber_optic": {
      id: "card.cyber_optic",
      name: "Cyber-Optic",
      color: "blue",
      subtype: "gear",
      icon: "icon_cyber_optic.png",
      is_sprite: false,
      target: "self",
      summary: "You see others at -1 bay distance (min 1).",
    },
    "card.pulse_smg": {
      id: "card.pulse_smg",
      name: "Pulse SMG",
      color: "blue",
      subtype: "weapon",
      weapon_range: 1,
      unlimited_blast: true,
      icon: "icon_weapon_smg.png",
      is_sprite: false,
      target: "self",
      summary: "Range 1. Unlimited BLAST! cards per turn.",
    },
    "card.plasma_pistol": {
      id: "card.plasma_pistol",
      name: "Plasma Pistol",
      color: "blue",
      subtype: "weapon",
      weapon_range: 2,
      icon: "icon_weapon_sidearm.png",
      is_sprite: false,
      target: "self",
      summary: "Range 2 weapon.",
    },
    "card.ion_carbine": {
      id: "card.ion_carbine",
      name: "Ion Carbine",
      color: "blue",
      subtype: "weapon",
      weapon_range: 3,
      icon: "icon_weapon_rifle.png",
      is_sprite: false,
      target: "self",
      summary: "Range 3 weapon.",
    },
    "card.gauss_rifle": {
      id: "card.gauss_rifle",
      name: "Gauss Rifle",
      color: "blue",
      subtype: "weapon",
      weapon_range: 4,
      icon: "icon_weapon_rifle.png",
      is_sprite: false,
      target: "self",
      summary: "Range 4 weapon.",
    },
    "card.rail_sniper": {
      id: "card.rail_sniper",
      name: "Rail-Sniper",
      color: "blue",
      subtype: "weapon",
      weapon_range: 5,
      icon: "icon_weapon_rifle.png",
      is_sprite: false,
      target: "self",
      summary: "Range 5 weapon.",
    },

    // Brown-bordered Action Cards (12 types, 63 copies)
    "card.blast": {
      id: "card.blast",
      name: "BLAST!",
      color: "brown",
      subtype: "attack",
      icon: "fx_plasma_blast_idle.png",
      is_sprite: true,
      target: "weapon_range",
      summary: "1 dmg attack within weapon range. Max 1/turn.",
    },
    "card.dodge": {
      id: "card.dodge",
      name: "DODGE!",
      color: "brown",
      subtype: "defense",
      icon: "fx_dodge_shield_idle.png",
      is_sprite: true,
      target: "response",
      summary: "Cancel 1 BLAST! icon aimed at you.",
    },
    "card.synth_brew": {
      id: "card.synth_brew",
      name: "Synth-Brew",
      color: "brown",
      subtype: "heal",
      icon: "icon_power_cell_idle.png",
      is_sprite: true,
      target: "self",
      summary: "+1 Power Cell (no effect at 2 players alive).",
    },
    "card.cantina_round": {
      id: "card.cantina_round",
      name: "Cantina Round",
      color: "brown",
      subtype: "heal",
      icon: "icon_power_cell_idle.png",
      is_sprite: true,
      target: "all",
      summary: "All living players regain +1 Power Cell.",
    },
    "card.cargo_shuttle": {
      id: "card.cargo_shuttle",
      name: "Cargo Shuttle",
      color: "brown",
      subtype: "draw",
      icon: "card_back_ring9.png",
      is_sprite: false,
      target: "self",
      summary: "Draw 2 cards.",
    },
    "card.smugglers_haul": {
      id: "card.smugglers_haul",
      name: "Smuggler's Haul",
      color: "brown",
      subtype: "draw",
      icon: "card_back_ring9.png",
      is_sprite: false,
      target: "self",
      summary: "Draw 3 cards.",
    },
    "card.black_market": {
      id: "card.black_market",
      name: "Black Market",
      color: "brown",
      subtype: "draft",
      icon: "icon_channel_credit.png",
      is_sprite: false,
      target: "all",
      summary: "Reveal 1 card per living player; draft clockwise.",
    },
    "card.mag_snatch": {
      id: "card.mag_snatch",
      name: "Mag-Snatch",
      color: "brown",
      subtype: "control",
      icon: "icon_grav_bike.png",
      is_sprite: false,
      target: "distance_1",
      summary: "Steal 1 card from a player at distance ≤ 1.",
    },
    "card.sabotage": {
      id: "card.sabotage",
      name: "Sabotage",
      color: "brown",
      subtype: "control",
      icon: "icon_channel_circuit.png",
      is_sprite: false,
      target: "any_player",
      summary: "Force any player to discard 1 card.",
    },
    "card.turret_sweep": {
      id: "card.turret_sweep",
      name: "Turret Sweep",
      color: "brown",
      subtype: "aoe",
      icon: "fx_plasma_blast_idle.png",
      is_sprite: true,
      target: "others",
      summary: "BLAST! icon attack at all other living players.",
    },
    "card.drone_raid": {
      id: "card.drone_raid",
      name: "Drone Raid",
      color: "brown",
      subtype: "aoe",
      icon: "icon_channel_void.png",
      is_sprite: false,
      target: "others",
      summary: "Others must discard BLAST! or take 1 dmg.",
    },
    "card.quickdraw": {
      id: "card.quickdraw",
      name: "Quickdraw",
      color: "brown",
      subtype: "duel",
      icon: "icon_weapon_sidearm.png",
      is_sprite: false,
      target: "other",
      summary: "Target then caster alternate discarding BLAST!; loser takes 1 dmg.",
    },
  };

  const MANIFEST_SPECS = [
    // Blue (17)
    ["card.holo_decoy", "Q", "channel.void"],
    ["card.holo_decoy", "K", "channel.void"],
    ["card.antimatter_charge", "2", "channel.pulse"],
    ["card.cryo_lock", "4", "channel.pulse"],
    ["card.cryo_lock", "10", "channel.void"],
    ["card.cryo_lock", "J", "channel.void"],
    ["card.grav_bike", "8", "channel.pulse"],
    ["card.grav_bike", "9", "channel.pulse"],
    ["card.cyber_optic", "A", "channel.void"],
    ["card.pulse_smg", "10", "channel.void"],
    ["card.pulse_smg", "10", "channel.circuit"],
    ["card.plasma_pistol", "J", "channel.circuit"],
    ["card.plasma_pistol", "Q", "channel.circuit"],
    ["card.plasma_pistol", "K", "channel.void"],
    ["card.ion_carbine", "K", "channel.circuit"],
    ["card.gauss_rifle", "A", "channel.circuit"],
    ["card.rail_sniper", "8", "channel.void"],
    // Brown (63)
    ["card.blast", "A", "channel.void"],
    ...RANKS.map((r) => ["card.blast", r, "channel.credit"]),
    ...["2", "3", "4", "5", "6", "7", "8", "9"].map((r) => ["card.blast", r, "channel.circuit"]),
    ...["Q", "K", "A"].map((r) => ["card.blast", r, "channel.pulse"]),
    ...["10", "J", "Q", "K", "A"].map((r) => ["card.dodge", r, "channel.circuit"]),
    ...["2", "3", "4", "5", "6", "7", "8"].map((r) => ["card.dodge", r, "channel.void"]),
    ...["6", "7", "8", "9", "10", "J"].map((r) => ["card.synth_brew", r, "channel.pulse"]),
    ["card.sabotage", "K", "channel.pulse"],
    ["card.sabotage", "9", "channel.credit"],
    ["card.sabotage", "10", "channel.credit"],
    ["card.sabotage", "J", "channel.credit"],
    ["card.mag_snatch", "J", "channel.pulse"],
    ["card.mag_snatch", "Q", "channel.pulse"],
    ["card.mag_snatch", "A", "channel.pulse"],
    ["card.mag_snatch", "8", "channel.credit"],
    ["card.quickdraw", "Q", "channel.credit"],
    ["card.quickdraw", "J", "channel.void"],
    ["card.quickdraw", "8", "channel.circuit"],
    ["card.black_market", "9", "channel.circuit"],
    ["card.black_market", "Q", "channel.void"],
    ["card.drone_raid", "K", "channel.credit"],
    ["card.drone_raid", "A", "channel.credit"],
    ["card.cargo_shuttle", "9", "channel.void"],
    ["card.cargo_shuttle", "9", "channel.void"],
    ["card.turret_sweep", "10", "channel.pulse"],
    ["card.cantina_round", "5", "channel.pulse"],
    ["card.smugglers_haul", "3", "channel.pulse"],
  ];

  const BEGINNER_STANDARD_REMOVE = new Set([
    "card.black_market",
    "card.quickdraw",
    "card.drone_raid",
    "card.cryo_lock",
    "card.antimatter_charge",
  ]);
  const BEGINNER_CLASSIC_REMOVE = new Set([...BEGINNER_STANDARD_REMOVE, "card.pulse_smg"]);

  function buildDeck(variant = "standard") {
    const removeSet =
      variant === "beginner_classic"
        ? BEGINNER_CLASSIC_REMOVE
        : variant === "beginner_standard"
        ? BEGINNER_STANDARD_REMOVE
        : null;
    const out = [];
    let i = 1;
    for (const [def_id, rank, channel] of MANIFEST_SPECS) {
      if (removeSet && removeSet.has(def_id)) continue;
      out.push({ uid: `c_${i++}`, def_id, rank, channel });
    }
    return out;
  }

  function cardDef(cardOrId) {
    const id = typeof cardOrId === "string" ? cardOrId : cardOrId && cardOrId.def_id;
    return CARD_DEFS[id] || null;
  }

  function isScanMatch(card, rule) {
    if (!card) return false;
    if (rule === "pulse") return card.channel === "channel.pulse";
    if (rule === "2_9_void") return card.channel === "channel.void" && ANTIMATTER_RANKS.has(card.rank);
    if (rule === "warm") return card.channel === "channel.pulse" || card.channel === "channel.credit";
    return false;
  }

  function weaponRange(player) {
    if (player && player.weapon) {
      const def = CARD_DEFS[player.weapon.def_id];
      return def && def.weapon_range ? def.weapon_range : 1;
    }
    return 1; // innate Sidearm Mk.I
  }

  function canUnlimitedBlast(player) {
    if (!player) return false;
    if (player.char_id === "char.kidd_zero") return true;
    return !!(player.weapon && player.weapon.def_id === "card.pulse_smg");
  }

  function bayDistance(aliveIds, aId, bId) {
    const m = aliveIds.length;
    if (m <= 1 || aId === bId) return 0;
    const ia = aliveIds.indexOf(aId);
    const ib = aliveIds.indexOf(bId);
    if (ia < 0 || ib < 0) return Infinity;
    return Math.min((ib - ia + m) % m, (ia - ib + m) % m);
  }

  function hasInPlay(player, defId) {
    return !!(player && player.in_play.some((c) => c.def_id === defId));
  }

  function effectiveDistance(state, aId, bId) {
    const aliveIds = state.players.filter((p) => p.alive).map((p) => p.id);
    if (aId === bId) return 0;
    const raw = bayDistance(aliveIds, aId, bId);
    if (!Number.isFinite(raw)) return Infinity;
    const a = state.players.find((p) => p.id === aId);
    const b = state.players.find((p) => p.id === bId);
    if (!a || !b) return Infinity;
    const gravBonus = (hasInPlay(b, "card.grav_bike") ? 1 : 0) + (b.char_id === "char.drift_sato" ? 1 : 0);
    const opticBonus = (hasInPlay(a, "card.cyber_optic") ? 1 : 0) + (a.char_id === "char.lyra_chen" ? 1 : 0);
    return Math.max(1, raw + gravBonus - opticBonus);
  }

  function cryptoRandInt(max) {
    const c = root.crypto || (typeof require === "function" ? require("crypto").webcrypto : null);
    const limit = Math.floor(0x100000000 / max) * max;
    const buf = new Uint32Array(1);
    do c.getRandomValues(buf);
    while (buf[0] >= limit);
    return buf[0] % max;
  }

  const clean = (s, max) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, max);

  function clone(obj) {
    return obj == null ? obj : JSON.parse(JSON.stringify(obj));
  }

  function cardLabel(card) {
    if (!card) return "Unknown";
    const def = CARD_DEFS[card.def_id];
    const ch = CHANNELS[card.channel];
    return `${def ? def.name : card.def_id} (${card.rank} ${ch ? ch.name : card.channel})`;
  }

  function cardCountAll(p) {
    return p.hand.length + p.in_play.length + (p.weapon ? 1 : 0);
  }

  function isBlastLike(player, card) {
    if (!card) return false;
    if (card.def_id === "card.blast") return true;
    return player && player.char_id === "char.vex_korr" && card.def_id === "card.dodge";
  }

  function isDodgeLike(player, card) {
    if (!card) return false;
    if (card.def_id === "card.dodge") return true;
    return player && player.char_id === "char.vex_korr" && card.def_id === "card.blast";
  }

  class BlastEngine {
    constructor(roomCode, opts = {}) {
      this.cfg = Object.assign({}, DEFAULTS, opts);
      this.s = {
        room_code: roomCode,
        version: 1,
        phase: "lobby", // lobby | playing | finished | aborted
        round: 0,
        host_id: null,
        settings: {
          variant: this.cfg.variant,
          carry_over: !!this.cfg.carry_over,
        },
        players: [], // seated clockwise order
        draw_pile: [],
        discard_pile: [],
        resolving_card: null,
        turn: { active_id: null, stage: "idle", turn_number: 0 },
        stack: [],
        pending: null,
        frame_result: null,
        eliminated_count: 0,
        winner: null, // { faction, label, winner_ids }
        abort_reason: null, // { dropped_id, dropped_name, cause }
        final_roster: null,
        log: [],
        events: [],
        next_event_seq: 1,
      };
    }

    // ---- randomness ----
    randInt(max) {
      if (max <= 1) return 0;
      if (typeof this.cfg.rng === "function") return Math.floor(this.cfg.rng() * max) % max;
      return cryptoRandInt(max);
    }
    shuffle(arr) {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = this.randInt(i + 1);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    }

    // ---- persistence (host refresh restore) ----
    exportState() {
      return JSON.stringify(this.s);
    }
    static importState(json, opts) {
      const s = JSON.parse(json);
      if (!s || typeof s.room_code !== "string" || !Array.isArray(s.players)) {
        throw new Error("Bad snapshot.");
      }
      const e = new BlastEngine(s.room_code, opts);
      e.s = s;
      // Give every guest a fresh presence grace window after host refresh.
      const now = Date.now();
      for (const p of e.s.players) {
        p.last_seen = now;
        if (p.id !== e.s.host_id) p.connected = false;
      }
      e.bump();
      return e;
    }

    // ---- core helpers ----
    bump() {
      this.s.version += 1;
    }
    player(id) {
      return this.s.players.find((p) => p.id === id) || null;
    }
    playerIds() {
      return this.s.players.map((p) => p.id);
    }
    alivePlayers() {
      return this.s.players.filter((p) => p.alive);
    }
    aliveIds() {
      return this.s.players.filter((p) => p.alive).map((p) => p.id);
    }
    aliveCount() {
      let n = 0;
      for (const p of this.s.players) if (p.alive) n += 1;
      return n;
    }
    nextAliveId(fromId) {
      const list = this.s.players;
      const n = list.length;
      const idx = list.findIndex((p) => p.id === fromId);
      if (idx < 0) return null;
      for (let step = 1; step <= n; step++) {
        const cand = list[(idx + step) % n];
        if (cand.alive) return cand.id;
      }
      return null;
    }
    aliveOthersClockwise(fromId) {
      const list = this.s.players;
      const n = list.length;
      const idx = list.findIndex((p) => p.id === fromId);
      if (idx < 0) return [];
      const out = [];
      for (let step = 1; step < n; step++) {
        const cand = list[(idx + step) % n];
        if (cand.alive) out.push(cand.id);
      }
      return out;
    }
    isHost(id) {
      return id === this.s.host_id;
    }
    requireHost(id) {
      if (!this.isHost(id)) throw new Error("Only the host can do that.");
    }
    note(text, from = null) {
      this.s.log.push({ from, text, at: Date.now() });
      if (this.s.log.length > LOG_LIMIT) this.s.log.shift();
    }
    emit(type, data = {}) {
      this.s.events.push({ seq: this.s.next_event_seq++, type, at: Date.now(), ...data });
      if (this.s.events.length > EVENT_LIMIT) this.s.events.shift();
    }

    // ---- deck operations ----
    _reshuffleDiscardIfNeeded(heldAsideUids = null) {
      if (this.s.draw_pile.length > 0) return;
      if (this.s.discard_pile.length === 0) return;
      const pool = heldAsideUids
        ? this.s.discard_pile.filter((c) => !heldAsideUids.has(c.uid))
        : this.s.discard_pile;
      if (pool.length === 0) return;
      this.s.draw_pile = this.shuffle(pool);
      this.s.discard_pile = heldAsideUids
        ? this.s.discard_pile.filter((c) => heldAsideUids.has(c.uid))
        : [];
      this.note("Draw Pile exhausted — Discard Pile reshuffled.");
      this.emit("deck_reshuffle");
    }

    _drawOne(heldAsideUids = null) {
      this._reshuffleDiscardIfNeeded(heldAsideUids);
      if (this.s.draw_pile.length === 0) return null;
      return this.s.draw_pile.pop();
    }

    _drawMany(count) {
      const out = [];
      for (let i = 0; i < count; i++) {
        const c = this._drawOne();
        if (!c) break;
        out.push(c);
      }
      return out;
    }

    _giveCards(player, cards) {
      for (const c of cards) if (c) player.hand.push(c);
    }

    _removeFromHand(player, uid) {
      const idx = player.hand.findIndex((c) => c.uid === uid);
      if (idx < 0) return null;
      return player.hand.splice(idx, 1)[0];
    }

    _removeFromBoard(player, uid) {
      if (player.weapon && player.weapon.uid === uid) {
        const w = player.weapon;
        player.weapon = null;
        return w;
      }
      const idx = player.in_play.findIndex((c) => c.uid === uid);
      if (idx >= 0) return player.in_play.splice(idx, 1)[0];
      return null;
    }

    _discardCard(card) {
      if (card) this.s.discard_pile.push(card);
    }

    _takeRandomHandCard(player) {
      if (!player || player.hand.length === 0) return null;
      const idx = this.randInt(player.hand.length);
      return player.hand.splice(idx, 1)[0];
    }

    _buildRosterSnapshot(droppedPlayer = null) {
      const roster = this.s.players.map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        char_id: p.char_id,
        alive: p.alive,
        hp: p.hp,
        max_hp: p.max_hp,
        connected: p.connected,
        eliminated_order: p.eliminated_order || 0,
        dropped: !!(droppedPlayer && p.id === droppedPlayer.id),
      }));
      if (droppedPlayer && !roster.some((r) => r.id === droppedPlayer.id)) {
        roster.push({
          id: droppedPlayer.id,
          name: droppedPlayer.name,
          role: droppedPlayer.role,
          char_id: droppedPlayer.char_id,
          alive: droppedPlayer.alive,
          hp: droppedPlayer.hp,
          max_hp: droppedPlayer.max_hp,
          connected: false,
          eliminated_order: droppedPlayer.eliminated_order || 0,
          dropped: true,
        });
      }
      return roster;
    }

    // ---- command dispatch ----
    dispatch(senderId, cmd, now = Date.now()) {
      try {
        const changed = this._run(senderId, cmd || {}, now);
        if (changed !== false) this.bump();
        return { ok: true, changed: changed !== false };
      } catch (err) {
        return { ok: false, out: err.message };
      }
    }

    _run(id, cmd, now) {
      const s = this.s;
      switch (cmd.type) {
        case "join":
          return this._join(cmd.player_id, cmd.display_name, now);
        case "ping": {
          const p = this.player(id);
          if (!p) throw new Error("You are no longer at this table.");
          p.last_seen = now;
          if (!p.connected) {
            p.connected = true;
            this.note(`${p.name} reconnected.`);
            return true;
          }
          return false;
        }
        case "leave":
          return this._remove(id, "left");
        case "kick_player":
          this.requireHost(id);
          if (s.phase === "playing") throw new Error("End the match first before removing a player.");
          if (cmd.target_id === id || !this.player(cmd.target_id)) {
            throw new Error("Cannot remove that player.");
          }
          return this._remove(cmd.target_id, "removed");
        case "end_game":
          return this._endGame(id);
        case "update_settings":
          this.requireHost(id);
          if (s.phase === "playing") throw new Error("Cannot change settings mid-match.");
          this._applySettings(cmd);
          return true;
        case "start_game":
          return this._startGame(id, cmd, now);
        case "back_to_lobby":
          return this._backToLobby(id);
        case "chat": {
          const p = this.player(id);
          if (!p) throw new Error("You are not at this table.");
          const text = clean(cmd.text, 200);
          if (!text) return false;
          this.note(text, p.name);
          return true;
        }
        case "play_card":
          return this._playCard(id, cmd);
        case "doc_heal":
          return this._docHealPhase2(id, cmd);
        case "end_turn":
          return this._endTurn(id);
        case "respond":
          return this._handleRespond(id, cmd);
        default:
          throw new Error("Unknown command.");
      }
    }

    _applySettings(cmd) {
      if (cmd.variant !== undefined) {
        if (!["standard", "beginner_standard", "beginner_classic"].includes(cmd.variant)) {
          throw new Error("Unknown variant.");
        }
        this.s.settings.variant = cmd.variant;
      }
      if (cmd.carry_over !== undefined) {
        this.s.settings.carry_over = !!cmd.carry_over;
      }
    }

    _join(pid, name, now) {
      const s = this.s;
      pid = clean(pid, 40);
      if (!/^p_[a-z0-9]{3,40}$/i.test(pid)) throw new Error("Bad player id.");
      name = clean(name, 20) || "Pilot";
      const existing = this.player(pid);
      if (existing) {
        existing.last_seen = now;
        const was = existing.connected;
        existing.connected = true;
        if (
          s.phase !== "playing" &&
          name &&
          name !== existing.name &&
          !s.players.some((p) => p.id !== pid && p.name.toLowerCase() === name.toLowerCase())
        ) {
          existing.name = name;
        }
        if (!was) this.note(`${existing.name} reconnected.`);
        return true;
      }
      if (s.phase === "playing") {
        throw new Error("Match already in progress. Open the watch link to spectate.");
      }
      if (s.players.length >= MAX_PLAYERS) throw new Error("This station table is full (7/7 bays).");
      if (s.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
        throw new Error("That callsign is already taken at this table.");
      }
      s.players.push({
        id: pid,
        name,
        connected: true,
        last_seen: now,
        role: null,
        role_revealed: false,
        char_id: null,
        max_hp: 0,
        hp: 0,
        alive: false,
        hand: [],
        in_play: [],
        weapon: null,
        blasts_played_this_turn: 0,
        eliminated_order: 0,
      });
      if (!s.host_id) s.host_id = pid;
      this.note(`${name} docked at Ring-9.`);
      return true;
    }

    _endGame(id) {
      this.requireHost(id);
      if (this.s.phase !== "playing") throw new Error("No match in progress.");
      this._abortMatch(this.player(id), "host_ended");
      return true;
    }

    _abortMatch(actor, cause) {
      const s = this.s;
      if (s.phase !== "playing") return;
      const hostEnded = cause === "host_ended";
      s.final_roster = this._buildRosterSnapshot(hostEnded ? null : actor);
      for (const p of s.players) p.role_revealed = true;
      s.phase = "aborted";
      s.abort_reason = hostEnded
        ? {
            ended_by_id: actor ? actor.id : null,
            ended_by_name: actor ? actor.name : "Host",
            cause: "host_ended",
          }
        : {
            dropped_id: actor.id,
            dropped_name: actor.name,
            cause,
          };
      s.stack = [];
      s.pending = null;
      s.resolving_card = null;
      const msg = hostEnded
        ? "Host ended the showdown — all roles revealed."
        : cause === "left"
        ? `${actor.name} left the match — showdown aborted.`
        : cause === "removed"
        ? `${actor.name} was removed by the host — showdown aborted.`
        : `${actor.name} lost connection — showdown aborted.`;
      this.note(msg);
      this.emit("match_aborted", { player_name: actor ? actor.name : "Host", cause });
    }

    _remove(pid, cause) {
      const s = this.s;
      const p = this.player(pid);
      if (!p) return false;
      if (s.phase === "playing") {
        if (pid === s.host_id) {
          this._abortMatch(p, "host_ended");
          s.players = s.players.filter((x) => x.id !== pid);
          s.host_id = null;
          return true;
        }
        // Keep disconnected/leaving guest's seat so they can reconnect unless the host ends the match.
        p.connected = false;
        this.note(`${p.name} left the table (seat held for reconnect until host ends match).`);
        return true;
      }
      this.note(cause === "removed" ? `${p.name} was removed by the host.` : `${p.name} undocked.`);
      s.players = s.players.filter((x) => x.id !== pid);
      if (pid === s.host_id) s.host_id = null;
      return true;
    }

    _backToLobby(id) {
      this.requireHost(id);
      const s = this.s;
      s.phase = "lobby";
      s.draw_pile = [];
      s.discard_pile = [];
      s.resolving_card = null;
      s.turn = { active_id: null, stage: "idle", turn_number: 0 };
      s.stack = [];
      s.pending = null;
      s.frame_result = null;
      s.eliminated_count = 0;
      s.winner = null;
      s.abort_reason = null;
      s.final_roster = null;
      for (const p of s.players) {
        p.role = null;
        p.role_revealed = false;
        p.char_id = null;
        p.max_hp = 0;
        p.hp = 0;
        p.alive = false;
        p.hand = [];
        p.in_play = [];
        p.weapon = null;
        p.blasts_played_this_turn = 0;
        p.eliminated_order = 0;
      }
      this.note("Host returned the table to the lobby.");
      return true;
    }

    _startGame(id, cmd, now) {
      this.requireHost(id);
      const s = this.s;
      if (s.phase === "playing") throw new Error("A match is already in progress.");
      this._applySettings(cmd);
      const n = s.players.length;
      if (n < MIN_PLAYERS) throw new Error(`Need at least ${MIN_PLAYERS} human players to launch (currently ${n}).`);
      if (n > MAX_PLAYERS) throw new Error(`Maximum ${MAX_PLAYERS} players allowed.`);
      const offline = s.players.find((p) => !p.connected);
      if (offline) throw new Error(`Waiting for ${offline.name} to reconnect before launching.`);

      const wasFinished = s.phase === "finished";
      if (cmd.shuffle_seats !== false) {
        s.players = this.shuffle(s.players);
      }

      // Assign roles
      const roles = this.shuffle(ROLE_DIST[n]);

      // Assign characters (support Multi-Match Carry-Over if previous match finished normally)
      const keepMap = new Map();
      const keptCharIds = new Set();
      if (s.settings.carry_over && wasFinished) {
        for (const p of s.players) {
          if (p.alive && p.char_id && CHAR_BY_ID[p.char_id]) {
            keepMap.set(p.id, p.char_id);
            keptCharIds.add(p.char_id);
          }
        }
      }
      const availableChars = this.shuffle(CHARACTERS.map((c) => c.id).filter((cid) => !keptCharIds.has(cid)));
      let charCursor = 0;

      // Build & shuffle deck
      s.draw_pile = this.shuffle(buildDeck(s.settings.variant));
      s.discard_pile = [];
      s.resolving_card = null;
      s.stack = [];
      s.pending = null;
      s.frame_result = null;
      s.eliminated_count = 0;
      s.winner = null;
      s.abort_reason = null;
      s.final_roster = null;
      s.round += 1;
      s.phase = "playing";
      s.turn = { active_id: null, stage: "pre_turn", turn_number: 0 };

      let marshalId = null;
      s.players.forEach((p, idx) => {
        p.last_seen = now;
        p.role = roles[idx];
        p.role_revealed = p.role === "role.marshal";
        if (p.role === "role.marshal") marshalId = p.id;
        p.char_id = keepMap.has(p.id) ? keepMap.get(p.id) : availableChars[charCursor++];
        const ch = CHAR_BY_ID[p.char_id];
        p.max_hp = ch.base_hp + (p.role === "role.marshal" ? 1 : 0);
        p.hp = p.max_hp;
        p.alive = true;
        p.hand = [];
        p.in_play = [];
        p.weapon = null;
        p.blasts_played_this_turn = 0;
        p.eliminated_order = 0;
      });

      for (const p of s.players) {
        this._giveCards(p, this._drawMany(p.max_hp));
      }

      const marshal = this.player(marshalId);
      this.note(`Showdown #${s.round} launched! ${marshal.name} is the Sector Marshal and acts first.`);
      this.emit("match_start", { round: s.round, marshal_id: marshalId });
      this._beginTurn(marshalId);
      return true;
    }

    // ---- time-driven presence check ----
    tick(now = Date.now()) {
      const s = this.s;
      let changed = false;
      for (const p of s.players) {
        if (p.id !== s.host_id && p.connected && now - p.last_seen > this.cfg.presence_timeout_ms) {
          p.connected = false;
          this.note(
            s.phase === "playing"
              ? `${p.name} lost connection (waiting to reconnect).`
              : `${p.name} went offline.`
          );
          changed = true;
        }
      }
      if (changed) this.bump();
      return changed;
    }

    // ---- turn & stack machine ----
    _beginTurn(pid) {
      const s = this.s;
      const p = this.player(pid);
      if (!p || !p.alive || s.phase !== "playing") return;
      p.blasts_played_this_turn = 0;
      s.turn = {
        active_id: pid,
        stage: "pre_turn",
        turn_number: s.turn.turn_number + 1,
      };
      s.stack = [
        { kind: "start_phase1", player_id: pid },
        { kind: "check_cryo_lock", player_id: pid },
        { kind: "check_antimatter", player_id: pid },
      ];
      s.pending = null;
      this.note(`— Turn ${s.turn.turn_number}: ${p.name} —`);
      this.emit("turn_start", { player_id: pid, turn_number: s.turn.turn_number });
      this._advance();
    }

    _nextTurn() {
      const s = this.s;
      if (s.phase !== "playing") return;
      const nextId = this.nextAliveId(s.turn.active_id);
      if (!nextId) return;
      this._beginTurn(nextId);
    }

    _clearTurnFrames() {
      this.s.stack = this.s.stack.filter(
        (f) => f.kind !== "check_cryo_lock" && f.kind !== "start_phase1" && f.kind !== "check_antimatter"
      );
    }

    _checkEchoTrigger() {
      const s = this.s;
      if (s.phase !== "playing") return;
      // Generalized R22 / §14.4: defer until resolving brown card completes.
      if (s.resolving_card !== null) return;
      const echo = s.players.find((p) => p.alive && p.char_id === "char.echo_vale");
      if (!echo || echo.hand.length !== 0) return;
      const c = this._drawOne();
      if (!c) return;
      echo.hand.push(c);
      this.note(`${echo.name} (Echo) drew 1 card on an empty hand.`);
      this.emit("echo_draw", { player_id: echo.id });
    }

    _checkWinConditions() {
      const s = this.s;
      const marshal = s.players.find((p) => p.role === "role.marshal");
      const raidersAlive = s.players.some((p) => p.role === "role.raider" && p.alive);
      const ghostAlive = s.players.some((p) => p.role === "role.ghost" && p.alive);
      const alive = this.alivePlayers();

      let win = null;
      if (!raidersAlive && !ghostAlive && marshal && marshal.alive) {
        win = {
          faction: "law",
          label: "Sector Marshal & Undercover Agents Win!",
          winner_ids: s.players
            .filter((p) => p.role === "role.marshal" || p.role === "role.agent")
            .map((p) => p.id),
        };
      } else if (marshal && !marshal.alive) {
        if (alive.length === 1 && alive[0].role === "role.ghost") {
          win = {
            faction: "ghost",
            label: "Lone Ghost Wins!",
            winner_ids: [alive[0].id],
          };
        } else {
          win = {
            faction: "raiders",
            label: "Syndicate Raiders Win!",
            winner_ids: s.players.filter((p) => p.role === "role.raider").map((p) => p.id),
          };
        }
      }

      if (win) {
        s.final_roster = this._buildRosterSnapshot(null);
        for (const p of s.players) p.role_revealed = true;
        s.winner = win;
        s.phase = "finished";
        s.stack = [];
        s.pending = null;
        s.resolving_card = null;
        this.note(`SHOWDOWN OVER — ${win.label}`);
        this.emit("match_won", { faction: win.faction, label: win.label });
        return true;
      }
      return false;
    }

    _advance() {
      const s = this.s;
      let guard = 0;
      while (s.phase === "playing" && !s.pending && s.stack.length > 0) {
        if (++guard > 300) throw new Error("Resolution loop guard triggered.");
        const frame = s.stack.pop();
        this._execFrame(frame);
      }
    }

    _execFrame(frame) {
      const s = this.s;
      switch (frame.kind) {
        case "check_antimatter": {
          const p = this.player(frame.player_id);
          if (!p || !p.alive || !hasInPlay(p, "card.antimatter_charge")) return;
          s.stack.push({ kind: "after_antimatter_scan", player_id: p.id });
          s.stack.push({ kind: "perform_scan", player_id: p.id, reason: "antimatter", rule: "2_9_void" });
          return;
        }
        case "after_antimatter_scan": {
          const p = this.player(frame.player_id);
          const res = s.frame_result || { matched: false, card: null };
          s.frame_result = null;
          if (!p || !p.alive) return;
          const idx = p.in_play.findIndex((c) => c.def_id === "card.antimatter_charge");
          if (idx < 0) return;
          if (res.matched) {
            // R14: discard detonated Antimatter Charge BEFORE damage/spacing.
            const [bomb] = p.in_play.splice(idx, 1);
            this._discardCard(bomb);
            this.note(`${p.name}'s Antimatter Charge DETONATED (3 damage)!`);
            this.emit("fx_antimatter_explode", { target_id: p.id, card: res.card });
            s.stack.push({ kind: "after_antimatter_damage", player_id: p.id });
            s.stack.push({
              kind: "damage_pipeline",
              stage: "apply",
              target_id: p.id,
              source_id: null,
              dmg: 3,
              is_blast_icon: false,
              required_dodge: 0,
            });
          } else {
            const [bomb] = p.in_play.splice(idx, 1);
            const nextId = this.nextAliveId(p.id);
            const nextP = this.player(nextId);
            if (nextP) {
              nextP.in_play.push(bomb);
              this.note(`Antimatter Charge passed safely from ${p.name} to ${nextP.name}.`);
              this.emit("fx_antimatter_pass", { from_id: p.id, target_id: nextP.id });
            } else {
              this._discardCard(bomb);
            }
          }
          return;
        }
        case "after_antimatter_damage": {
          const p = this.player(frame.player_id);
          if (!p || !p.alive) {
            this._clearTurnFrames();
            this._nextTurn();
          }
          return;
        }
        case "check_cryo_lock": {
          const p = this.player(frame.player_id);
          if (!p || !p.alive || !hasInPlay(p, "card.cryo_lock")) return;
          s.stack.push({ kind: "after_cryo_scan", player_id: p.id });
          s.stack.push({ kind: "perform_scan", player_id: p.id, reason: "cryo_lock", rule: "pulse" });
          return;
        }
        case "after_cryo_scan": {
          const p = this.player(frame.player_id);
          const res = s.frame_result || { matched: false, card: null };
          s.frame_result = null;
          if (!p || !p.alive) return;
          const idx = p.in_play.findIndex((c) => c.def_id === "card.cryo_lock");
          if (idx >= 0) {
            const [lock] = p.in_play.splice(idx, 1);
            this._discardCard(lock);
          }
          this.emit("fx_cryo_result", { target_id: p.id, thawed: res.matched, card: res.card });
          if (res.matched) {
            this.note(`${p.name} thawed out of Cryo-Lock!`);
          } else {
            this.note(`${p.name} stays frozen — skipping turn!`);
            this._clearTurnFrames();
            this._nextTurn();
          }
          return;
        }
        case "perform_scan": {
          const p = this.player(frame.player_id);
          if (p && p.char_id === "char.ace_bellamy") {
            const c1 = this._drawOne();
            const held = c1 ? new Set([c1.uid]) : null;
            // §14.3: hold 1st flipped card aside while reshuffling discard for 2nd flip
            const c2 = this._drawOne(held);
            if (c1 && c2) {
              const m1 = isScanMatch(c1, frame.rule);
              const m2 = isScanMatch(c2, frame.rule);
              s.pending = {
                kind: "ace_scan_choice",
                player_id: p.id,
                reason: frame.reason,
                rule: frame.rule,
                cards: [c1, c2],
                matches: [m1, m2],
              };
              return;
            }
            const only = c1 || c2;
            if (!only) {
              s.frame_result = { matched: false, card: null };
              this.note(`${p.name} scanned an empty deck (fail).`);
              return;
            }
            const matched = isScanMatch(only, frame.rule);
            this._discardCard(only);
            s.frame_result = { matched, card: only };
            this._logScan(p, frame.reason, only, matched);
            return;
          }
          const c = this._drawOne();
          if (!c) {
            s.frame_result = { matched: false, card: null };
            this.note(`${p ? p.name : "Player"} scanned an empty deck (fail).`);
            return;
          }
          const matched = isScanMatch(c, frame.rule);
          this._discardCard(c);
          s.frame_result = { matched, card: c };
          this._logScan(p, frame.reason, c, matched);
          return;
        }
        case "start_phase1": {
          const p = this.player(frame.player_id);
          if (!p || !p.alive) {
            this._nextTurn();
            return;
          }
          s.turn.stage = "phase1";
          if (p.char_id === "char.nova_reyes") {
            const c1 = this._drawOne();
            const c2 = this._drawOne();
            if (c1) p.hand.push(c1);
            if (c2) {
              p.hand.push(c2);
              const warm = isScanMatch(c2, "warm");
              this.note(
                `${p.name} (Nova) revealed 2nd draw: ${cardLabel(c2)} — ${
                  warm ? "WARM! Drawing a 3rd card." : "cool signal."
                }`
              );
              this.emit("nova_reveal", { player_id: p.id, card: c2, warm });
              if (warm) {
                const c3 = this._drawOne();
                if (c3) p.hand.push(c3);
              }
            }
            s.turn.stage = "phase2";
            return;
          }
          if (p.char_id === "char.sable_cross") {
            const valid = this.aliveOthersClockwise(p.id).filter((oid) => this.player(oid).hand.length > 0);
            if (valid.length > 0) {
              s.pending = { kind: "sable_phase1", player_id: p.id, valid_targets: valid };
              return;
            }
            this._giveCards(p, this._drawMany(2));
            s.turn.stage = "phase2";
            return;
          }
          if (p.char_id === "char.rico_dax") {
            if (s.discard_pile.length > 0) {
              s.pending = {
                kind: "rico_phase1",
                player_id: p.id,
                top_discard: s.discard_pile[s.discard_pile.length - 1],
              };
              return;
            }
            this._giveCards(p, this._drawMany(2));
            s.turn.stage = "phase2";
            return;
          }
          if (p.char_id === "char.orin_pike") {
            const cards = this._drawMany(3);
            if (cards.length === 3) {
              s.pending = { kind: "orin_phase1", player_id: p.id, cards };
              return;
            }
            this._giveCards(p, cards);
            s.turn.stage = "phase2";
            return;
          }
          this._giveCards(p, this._drawMany(2));
          s.turn.stage = "phase2";
          return;
        }
        case "finish_card_resolution": {
          if (s.resolving_card) {
            this._discardCard(s.resolving_card);
            s.resolving_card = null;
          }
          this._checkEchoTrigger();
          const active = this.player(s.turn.active_id);
          if (s.phase === "playing" && (!active || !active.alive)) {
            this._nextTurn();
          }
          return;
        }
        case "multi_target_loop": {
          while (frame.targets.length > 0) {
            const tid = frame.targets.shift();
            const t = this.player(tid);
            if (!t || !t.alive) continue;
            s.stack.push(frame);
            if (frame.mode === "turret_sweep") {
              s.stack.push({
                kind: "damage_pipeline",
                stage: "defense",
                target_id: tid,
                source_id: frame.source_id,
                dmg: 1,
                is_blast_icon: true,
                required_dodge: 1, // R19: always 1 even from Brutus
                holo_used: false,
                mirage_used: false,
                attack_name: "Turret Sweep",
              });
            } else if (frame.mode === "drone_raid") {
              s.pending = {
                kind: "drone_raid_response",
                player_id: tid,
                source_id: frame.source_id,
              };
            }
            return;
          }
          return;
        }
        case "black_market_loop": {
          while (frame.offered.length > 0 && frame.players.length > 0) {
            const pid = frame.players.shift();
            const p = this.player(pid);
            if (!p || !p.alive) continue;
            if (frame.offered.length === 1) {
              const last = frame.offered.pop();
              p.hand.push(last);
              this.note(`${p.name} received ${cardLabel(last)} from Black Market.`);
              this.emit("black_market_pick", { player_id: pid, card: last });
              continue;
            }
            s.stack.push({
              kind: "black_market_loop",
              offered: frame.offered,
              players: frame.players,
            });
            s.pending = {
              kind: "black_market_pick",
              player_id: pid,
              offered: frame.offered.slice(),
            };
            return;
          }
          // Discard any leftover revealed cards (if someone died mid-draft, shouldn't happen normally)
          while (frame.offered.length > 0) this._discardCard(frame.offered.pop());
          return;
        }
        case "damage_pipeline":
          this._execDamagePipeline(frame);
          return;
        case "after_defense_scan": {
          const parent = frame.parent;
          const res = s.frame_result || { matched: false, card: null };
          s.frame_result = null;
          const target = this.player(parent.target_id);
          if (res.matched) {
            parent.required_dodge = Math.max(0, parent.required_dodge - 1);
            this.note(`${target.name}'s ${frame.label} blocked 1 hit!`);
            this.emit("fx_holo_decoy", { target_id: target.id, success: true, label: frame.label });
          } else {
            this.note(`${target.name}'s ${frame.label} missed.`);
            this.emit("fx_holo_decoy", { target_id: target.id, success: false, label: frame.label });
          }
          if (parent.required_dodge === 0) {
            this.note(`${target.name} dodged the ${parent.attack_name || "attack"}!`);
            this.emit("fx_dodge_shield", { target_id: target.id });
            return;
          }
          parent.stage = "defense";
          s.stack.push(parent);
          return;
        }
        case "after_spaced_discard": {
          this._execSpacingBountyAndPurge(frame.target_id, frame.source_id);
          return;
        }
        default:
          throw new Error(`Unknown stack frame: ${frame.kind}`);
      }
    }

    _logScan(player, reason, card, matched) {
      const label =
        reason === "antimatter"
          ? matched
            ? "DETONATE (2–9 VOID)!"
            : "safe"
          : reason === "cryo_lock"
          ? matched
            ? "THAW (PULSE)!"
            : "still frozen"
          : matched
          ? "DODGE (PULSE)!"
          : "miss";
      this.note(`${player ? player.name : "Player"} scanned ${cardLabel(card)} → ${label}`);
      this.emit("scan_result", { player_id: player ? player.id : null, reason, card, matched, label });
    }

    _execDamagePipeline(frame) {
      const s = this.s;
      const target = this.player(frame.target_id);
      if (!target || !target.alive) return;

      if (frame.stage === "defense") {
        if (!frame.is_blast_icon || frame.required_dodge <= 0) {
          frame.stage = "apply";
          s.stack.push(frame);
          return;
        }
        // Always prompt target (never auto-skip) so hand contents never leak.
        const canHoloCard = !frame.holo_used && hasInPlay(target, "card.holo_decoy");
        const canMirage = !frame.mirage_used && target.char_id === "char.mirage_7";
        s.pending = {
          kind: "defend_blast",
          player_id: target.id,
          source_id: frame.source_id,
          attack_name: frame.attack_name || "BLAST!",
          required_dodge: frame.required_dodge,
          can_holo_card: canHoloCard,
          can_mirage: canMirage,
          frame,
        };
        return;
      }

      if (frame.stage === "apply") {
        target.hp -= frame.dmg;
        this.note(`${target.name} took ${frame.dmg} damage (${Math.max(0, target.hp)}/${target.max_hp} Power Cells).`);
        this.emit("damage_taken", {
          target_id: target.id,
          source_id: frame.source_id,
          dmg: frame.dmg,
          hp: target.hp,
        });
        if (target.hp <= 0) frame.stage = "lethal_save";
        else frame.stage = "survival_triggers";
        s.stack.push(frame);
        return;
      }

      if (frame.stage === "lethal_save") {
        const canBrew = this.aliveCount() > 2 && target.hand.some((c) => c.def_id === "card.synth_brew");
        const canDoc = target.char_id === "char.doc_mercer" && target.hand.length >= 2;
        if (target.hp <= 0 && (canBrew || canDoc)) {
          s.pending = {
            kind: "lethal_save",
            player_id: target.id,
            hp: target.hp,
            can_synth_brew: canBrew,
            can_doc: canDoc,
            frame,
          };
          return;
        }
        if (target.hp >= 1) frame.stage = "survival_triggers";
        else frame.stage = "spacing";
        s.stack.push(frame);
        return;
      }

      if (frame.stage === "survival_triggers") {
        if (target.char_id === "char.jax_vance") {
          const cards = this._drawMany(frame.dmg);
          this._giveCards(target, cards);
          if (cards.length > 0) {
            this.note(`${target.name} (Jax) drew ${cards.length} card(s) from taking damage.`);
            this.emit("jax_draw", { player_id: target.id, count: cards.length });
          }
        }
        if (target.char_id === "char.kael_solis" && frame.source_id && frame.source_id !== target.id) {
          const src = this.player(frame.source_id);
          if (src && src.alive) {
            let stolen = 0;
            for (let i = 0; i < frame.dmg; i++) {
              const card = this._takeRandomHandCard(src);
              if (!card) break;
              target.hand.push(card);
              stolen += 1;
            }
            if (stolen > 0) {
              this.note(`${target.name} (Kael) stole ${stolen} card(s) from ${src.name}.`);
              this.emit("kael_steal", { player_id: target.id, from_id: src.id, count: stolen });
            }
          }
        }
        return;
      }

      if (frame.stage === "spacing") {
        // 5.1 Mark Spaced & Reveal Role
        target.alive = false;
        target.hp = 0;
        target.role_revealed = true;
        target.eliminated_order = ++s.eliminated_count;
        const roleName = ROLES[target.role] ? ROLES[target.role].name : target.role;
        this.note(`${target.name} was SPACED! Role revealed: ${roleName}.`);
        this.emit("player_spaced", { target_id: target.id, role: target.role });

        // 5.2 Evaluate Win Conditions IMMEDIATELY
        if (this._checkWinConditions()) return;

        // 5.3 Transfer to Valkor OR discard in target's chosen order (R07)
        const valkor = s.players.find((p) => p.alive && p.char_id === "char.valkor" && p.id !== target.id);
        if (valkor) {
          const loot = [];
          if (target.weapon) {
            loot.push(target.weapon);
            target.weapon = null;
          }
          while (target.in_play.length) loot.push(target.in_play.shift());
          while (target.hand.length) loot.push(target.hand.shift());
          if (loot.length > 0) {
            this._giveCards(valkor, loot);
            this.note(`${valkor.name} (Valkor) scavenged ${loot.length} card(s) from ${target.name}.`);
            this.emit("valkor_scavenge", { player_id: valkor.id, from_id: target.id, count: loot.length });
          }
          this._execSpacingBountyAndPurge(target.id, frame.source_id);
          return;
        }

        const totalCards = cardCountAll(target);
        if (totalCards > 1) {
          const cards = [
            ...target.hand,
            ...target.in_play,
            ...(target.weapon ? [target.weapon] : []),
          ];
          s.stack.push({ kind: "after_spaced_discard", target_id: target.id, source_id: frame.source_id });
          s.pending = {
            kind: "spaced_discard_order",
            player_id: target.id,
            cards,
          };
          return;
        }
        if (totalCards === 1) {
          if (target.weapon) {
            this._discardCard(target.weapon);
            target.weapon = null;
          }
          while (target.in_play.length) this._discardCard(target.in_play.shift());
          while (target.hand.length) this._discardCard(target.hand.shift());
        }
        this._execSpacingBountyAndPurge(target.id, frame.source_id);
      }
    }

    _execSpacingBountyAndPurge(targetId, sourceId) {
      const target = this.player(targetId);
      const src = sourceId ? this.player(sourceId) : null;
      if (!target || !src || !src.alive) return;

      // 3-Card Guild Bounty (spacing Syndicate Raider)
      if (target.role === "role.raider" && src.id !== target.id) {
        const bonus = this._drawMany(3);
        this._giveCards(src, bonus);
        this.note(`Guild Bounty: ${src.name} drew ${bonus.length} card(s) for spacing a Syndicate Raider!`);
        this.emit("guild_bounty", { player_id: src.id, count: bonus.length });
      }
      // Internal Affairs Purge (Sector Marshal spacing Undercover Agent)
      if (target.role === "role.agent" && src.role === "role.marshal") {
        let purged = 0;
        if (src.weapon) {
          this._discardCard(src.weapon);
          src.weapon = null;
          purged += 1;
        }
        while (src.in_play.length) {
          this._discardCard(src.in_play.shift());
          purged += 1;
        }
        while (src.hand.length) {
          this._discardCard(src.hand.shift());
          purged += 1;
        }
        this.note(`Internal Affairs Purge: ${src.name} lost all ${purged} card(s) for spacing an Agent!`);
        this.emit("marshal_purge", { player_id: src.id, count: purged });
      }
    }

    // ---- Phase 2 actions ----
    _requirePhase2Active(id) {
      const s = this.s;
      if (s.phase !== "playing") throw new Error("No match in progress.");
      if (s.pending) throw new Error("Waiting for another action to finish.");
      if (s.turn.stage !== "phase2") throw new Error("Not in Play Phase.");
      if (s.turn.active_id !== id) throw new Error("It is not your turn.");
      const p = this.player(id);
      if (!p || !p.alive) throw new Error("You are spaced.");
      return p;
    }

    _validTargetsForCard(actor, card) {
      if (!actor || !card) return [];
      const def = CARD_DEFS[card.def_id];
      if (!def) return [];
      const treatedAsBlast = isBlastLike(actor, card);
      if (treatedAsBlast) {
        if (actor.blasts_played_this_turn >= 1 && !canUnlimitedBlast(actor)) return [];
        const range = weaponRange(actor);
        return this.aliveOthersClockwise(actor.id).filter(
          (tid) => effectiveDistance(this.s, actor.id, tid) <= range
        );
      }
      if (def.id === "card.cryo_lock") {
        return this.aliveOthersClockwise(actor.id).filter((tid) => {
          const t = this.player(tid);
          return t.role !== "role.marshal" && !hasInPlay(t, "card.cryo_lock");
        });
      }
      if (def.id === "card.mag_snatch") {
        return this.aliveOthersClockwise(actor.id).filter((tid) => {
          const t = this.player(tid);
          return cardCountAll(t) > 0 && effectiveDistance(this.s, actor.id, tid) <= 1;
        });
      }
      if (def.id === "card.sabotage") {
        return this.s.players
          .filter((t) => t.alive && cardCountAll(t) > 0 && !(t.id === actor.id && cardCountAll(t) <= 1))
          .map((t) => t.id);
      }
      if (def.id === "card.quickdraw") {
        return this.aliveOthersClockwise(actor.id);
      }
      return [];
    }

    _canPlayInPhase2(actor, card) {
      if (!actor || !card || !actor.alive) return false;
      const def = CARD_DEFS[card.def_id];
      if (!def) return false;

      if (isBlastLike(actor, card)) {
        return this._validTargetsForCard(actor, card).length > 0;
      }
      if (def.id === "card.dodge") {
        return false; // Vex handled above by isBlastLike
      }
      if (def.color === "blue") {
        if (def.subtype === "weapon") return true; // replacing weapon (even same name) allowed
        if (def.id === "card.cryo_lock") return this._validTargetsForCard(actor, card).length > 0;
        return !hasInPlay(actor, def.id);
      }
      if (def.id === "card.mag_snatch" || def.id === "card.sabotage" || def.id === "card.quickdraw") {
        return this._validTargetsForCard(actor, card).length > 0;
      }
      // synth_brew (R16, R25), cantina_round (R09), cargo_shuttle, smugglers_haul,
      // black_market, turret_sweep (R03), drone_raid are always playable in Phase 2.
      return true;
    }

    _playCard(id, cmd) {
      const actor = this._requirePhase2Active(id);
      const card = actor.hand.find((c) => c.uid === cmd.card_uid);
      if (!card) throw new Error("Card is not in your hand.");
      const def = CARD_DEFS[card.def_id];
      if (!def) throw new Error("Unknown card.");
      const s = this.s;

      // Vex: playing DODGE! as BLAST! or normal BLAST!
      if (isBlastLike(actor, card)) {
        if (actor.blasts_played_this_turn >= 1 && !canUnlimitedBlast(actor)) {
          throw new Error("You already played a BLAST! card this turn.");
        }
        const target = this.player(cmd.target_id);
        if (!target || !target.alive || target.id === actor.id) throw new Error("Pick a valid living target.");
        const dist = effectiveDistance(s, actor.id, target.id);
        const range = weaponRange(actor);
        if (dist > range) throw new Error(`Target is out of range (distance ${dist} > range ${range}).`);

        this._removeFromHand(actor, card.uid);
        actor.blasts_played_this_turn += 1;
        s.resolving_card = card;
        const asNote = card.def_id === "card.dodge" ? " (as BLAST!)" : "";
        this.note(`${actor.name} fired BLAST!${asNote} at ${target.name}.`);
        this.emit("fx_plasma_blast", { from_id: actor.id, target_id: target.id, card });

        const reqDodge = actor.char_id === "char.brutus_hale" ? 2 : 1;
        s.stack.push({ kind: "finish_card_resolution", actor_id: actor.id });
        s.stack.push({
          kind: "damage_pipeline",
          stage: "defense",
          target_id: target.id,
          source_id: actor.id,
          dmg: 1,
          is_blast_icon: true,
          required_dodge: reqDodge,
          holo_used: false,
          mirage_used: false,
          attack_name: "BLAST!",
        });
        this._advance();
        return true;
      }

      if (def.id === "card.dodge") {
        throw new Error("DODGE! can only be played in response to a BLAST! icon.");
      }

      // Blue cards
      if (def.color === "blue") {
        if (def.subtype === "weapon") {
          this._removeFromHand(actor, card.uid);
          if (actor.weapon) {
            this.note(`${actor.name} discarded ${CARD_DEFS[actor.weapon.def_id].name} to equip ${def.name}.`);
            this._discardCard(actor.weapon);
          } else {
            this.note(`${actor.name} equipped ${def.name} (Range ${def.weapon_range}).`);
          }
          actor.weapon = card;
          this.emit("equip_card", { player_id: actor.id, card });
          this._checkEchoTrigger();
          return true;
        }
        if (def.id === "card.cryo_lock") {
          const target = this.player(cmd.target_id);
          if (!target || !target.alive || target.id === actor.id) throw new Error("Pick another living player.");
          if (target.role === "role.marshal") throw new Error("Command Override: cannot Cryo-Lock the Sector Marshal.");
          if (hasInPlay(target, "card.cryo_lock")) throw new Error(`${target.name} is already Cryo-Locked.`);
          this._removeFromHand(actor, card.uid);
          target.in_play.push(card);
          this.note(`${actor.name} locked ${target.name} in a Cryo-Lock!`);
          this.emit("equip_card", { player_id: target.id, from_id: actor.id, card });
          this._checkEchoTrigger();
          return true;
        }
        if (hasInPlay(actor, def.id)) {
          throw new Error(`You already have ${def.name} in play.`);
        }
        this._removeFromHand(actor, card.uid);
        actor.in_play.push(card);
        this.note(`${actor.name} deployed ${def.name}.`);
        this.emit("equip_card", { player_id: actor.id, card });
        this._checkEchoTrigger();
        return true;
      }

      // Brown action cards
      if (def.id === "card.synth_brew") {
        this._removeFromHand(actor, card.uid);
        s.resolving_card = card;
        if (this.aliveCount() <= 2) {
          this.note(`${actor.name} played Synth-Brew (no effect — Last-Call Lockdown).`);
        } else if (actor.hp >= actor.max_hp) {
          this.note(`${actor.name} played Synth-Brew at full Power Cells (no effect).`);
        } else {
          actor.hp += 1;
          this.note(`${actor.name} drank Synth-Brew (+1 Power Cell → ${actor.hp}/${actor.max_hp}).`);
          this.emit("heal", { player_id: actor.id, amount: 1 });
        }
        s.stack.push({ kind: "finish_card_resolution", actor_id: actor.id });
        this._advance();
        return true;
      }

      if (def.id === "card.cantina_round") {
        this._removeFromHand(actor, card.uid);
        s.resolving_card = card;
        for (const p of this.alivePlayers()) {
          if (p.hp < p.max_hp) p.hp += 1;
        }
        this.note(`${actor.name} bought a Cantina Round — all living players +1 Power Cell.`);
        this.emit("cantina_round", { player_id: actor.id });
        s.stack.push({ kind: "finish_card_resolution", actor_id: actor.id });
        this._advance();
        return true;
      }

      if (def.id === "card.cargo_shuttle" || def.id === "card.smugglers_haul") {
        const count = def.id === "card.cargo_shuttle" ? 2 : 3;
        this._removeFromHand(actor, card.uid);
        s.resolving_card = card; // §14.6: card cannot be reshuffled into its own draw
        const drawn = this._drawMany(count);
        this._giveCards(actor, drawn);
        this.note(`${actor.name} played ${def.name} (drew ${drawn.length}).`);
        this.emit("draw_card", { player_id: actor.id, count: drawn.length, card_name: def.name });
        s.stack.push({ kind: "finish_card_resolution", actor_id: actor.id });
        this._advance();
        return true;
      }

      if (def.id === "card.black_market") {
        this._removeFromHand(actor, card.uid);
        s.resolving_card = card;
        const aliveList = [actor.id, ...this.aliveOthersClockwise(actor.id)];
        const offered = this._drawMany(aliveList.length);
        this.note(`${actor.name} opened Black Market (${offered.length} cards revealed).`);
        this.emit("black_market_open", { player_id: actor.id, count: offered.length });
        s.stack.push({ kind: "finish_card_resolution", actor_id: actor.id });
        if (offered.length > 0) {
          s.stack.push({ kind: "black_market_loop", offered, players: aliveList });
        }
        this._advance();
        return true;
      }

      if (def.id === "card.mag_snatch") {
        const target = this.player(cmd.target_id);
        if (!target || !target.alive || target.id === actor.id) throw new Error("Pick another living player.");
        const dist = effectiveDistance(s, actor.id, target.id);
        if (dist > 1) throw new Error(`Target must be at distance ≤ 1 (currently ${dist}).`);
        const taken = this._extractTargetCard(target, cmd.target_zone, cmd.target_card_uid);
        if (!taken) throw new Error("Target has no matching card to steal.");
        this._removeFromHand(actor, card.uid);
        s.resolving_card = card;
        actor.hand.push(taken);
        const desc = cmd.target_zone === "hand" ? "a random card from hand" : CARD_DEFS[taken.def_id].name;
        this.note(`${actor.name} used Mag-Snatch on ${target.name} and stole ${desc}.`);
        this.emit("mag_snatch", { from_id: actor.id, target_id: target.id, zone: cmd.target_zone });
        s.stack.push({ kind: "finish_card_resolution", actor_id: actor.id });
        this._advance();
        return true;
      }

      if (def.id === "card.sabotage") {
        const target = this.player(cmd.target_id);
        if (!target || !target.alive) throw new Error("Pick a living player.");
        this._removeFromHand(actor, card.uid);
        const discarded = this._extractTargetCard(target, cmd.target_zone, cmd.target_card_uid);
        if (!discarded) {
          actor.hand.push(card); // roll back cleanly
          throw new Error("Target has no matching card to discard.");
        }
        s.resolving_card = card;
        this._discardCard(discarded);
        this.note(`${actor.name} used Sabotage on ${target.name} — discarded ${cardLabel(discarded)}.`);
        this.emit("sabotage", { from_id: actor.id, target_id: target.id, card: discarded });
        s.stack.push({ kind: "finish_card_resolution", actor_id: actor.id });
        this._advance();
        return true;
      }

      if (def.id === "card.turret_sweep") {
        this._removeFromHand(actor, card.uid);
        s.resolving_card = card;
        const targets = this.aliveOthersClockwise(actor.id);
        this.note(`${actor.name} unleashed a Turret Sweep!`);
        this.emit("turret_sweep", { from_id: actor.id });
        s.stack.push({ kind: "finish_card_resolution", actor_id: actor.id });
        s.stack.push({ kind: "multi_target_loop", mode: "turret_sweep", source_id: actor.id, targets });
        this._advance();
        return true;
      }

      if (def.id === "card.drone_raid") {
        this._removeFromHand(actor, card.uid);
        s.resolving_card = card;
        const targets = this.aliveOthersClockwise(actor.id);
        this.note(`${actor.name} launched a Drone Raid!`);
        this.emit("drone_raid", { from_id: actor.id });
        s.stack.push({ kind: "finish_card_resolution", actor_id: actor.id });
        s.stack.push({ kind: "multi_target_loop", mode: "drone_raid", source_id: actor.id, targets });
        this._advance();
        return true;
      }

      if (def.id === "card.quickdraw") {
        const target = this.player(cmd.target_id);
        if (!target || !target.alive || target.id === actor.id) throw new Error("Pick another living player.");
        this._removeFromHand(actor, card.uid);
        s.resolving_card = card;
        this.note(`${actor.name} challenged ${target.name} to a Quickdraw!`);
        this.emit("quickdraw_start", { from_id: actor.id, target_id: target.id });
        s.stack.push({ kind: "finish_card_resolution", actor_id: actor.id });
        s.pending = {
          kind: "quickdraw_response",
          player_id: target.id,
          opponent_id: actor.id,
          source_id: actor.id, // R21/R23: initiator is ALWAYS source_player
        };
        this._advance();
        return true;
      }

      throw new Error("Card cannot be played.");
    }

    _extractTargetCard(target, zone, cardUid) {
      if (zone === "hand") return this._takeRandomHandCard(target);
      if (zone === "in_play") {
        if (!cardUid) return null;
        return this._removeFromBoard(target, cardUid);
      }
      return null;
    }

    _docHealPhase2(id, cmd) {
      const actor = this._requirePhase2Active(id);
      if (actor.char_id !== "char.doc_mercer") throw new Error("Only Doc Mercer can use this ability.");
      if (actor.hp >= actor.max_hp) throw new Error("Already at full Power Cells.");
      const uids = this._validateDistinctHandUids(actor, cmd.card_uids, 2);
      for (const uid of uids) this._discardCard(this._removeFromHand(actor, uid));
      actor.hp += 1;
      this.note(`${actor.name} (Doc Mercer) discarded 2 cards to restore +1 Power Cell (${actor.hp}/${actor.max_hp}).`);
      this.emit("heal", { player_id: actor.id, amount: 1 });
      this._checkEchoTrigger();
      return true;
    }

    _endTurn(id) {
      const actor = this._requirePhase2Active(id);
      const s = this.s;
      const excess = actor.hand.length - actor.hp;
      if (excess > 0) {
        s.turn.stage = "phase3";
        s.pending = {
          kind: "phase3_discard",
          player_id: actor.id,
          excess,
        };
        return true;
      }
      this._nextTurn();
      return true;
    }

    _validateDistinctHandUids(player, uids, exactCount) {
      if (!Array.isArray(uids) || uids.length !== exactCount) {
        throw new Error(`Select exactly ${exactCount} card(s) from your hand.`);
      }
      if (new Set(uids).size !== exactCount) {
        throw new Error("Selected cards must be distinct.");
      }
      for (const uid of uids) {
        if (!player.hand.some((c) => c.uid === uid)) {
          throw new Error("Selected card is not in your hand.");
        }
      }
      return uids;
    }

    // ---- pending response handlers ----
    _handleRespond(id, cmd) {
      const s = this.s;
      if (s.phase !== "playing") throw new Error("No match in progress.");
      const pend = s.pending;
      if (!pend) throw new Error("No action is currently waiting for a response.");
      if (pend.player_id !== id) throw new Error("Waiting for another player to respond.");
      const p = this.player(id);
      if (!p) throw new Error("Player not found.");

      switch (pend.kind) {
        case "ace_scan_choice": {
          const ci = Number(cmd.chosen_index);
          const ti = cmd.top_discard_index !== undefined ? Number(cmd.top_discard_index) : 1 - ci;
          if (![0, 1].includes(ci) || ![0, 1].includes(ti)) throw new Error("Choose card 0 or 1.");
          const chosen = pend.cards[ci];
          const matched = pend.matches[ci];
          // Place non-top card first, then chosen top card on top of discard pile (§14.3)
          const bottom = pend.cards[1 - ti];
          const top = pend.cards[ti];
          this._discardCard(bottom);
          this._discardCard(top);
          s.pending = null;
          s.frame_result = { matched, card: chosen };
          this._logScan(p, pend.reason, chosen, matched);
          this._advance();
          return true;
        }
        case "sable_phase1": {
          if (cmd.source === "player") {
            if (!pend.valid_targets.includes(cmd.target_id)) throw new Error("Choose a valid player.");
            const tgt = this.player(cmd.target_id);
            const stolen = this._takeRandomHandCard(tgt);
            if (stolen) {
              p.hand.push(stolen);
              this.note(`${p.name} (Sable) siphoned 1 card from ${tgt.name}'s hand.`);
              this.emit("sable_steal", { player_id: p.id, from_id: tgt.id });
              this._checkEchoTrigger();
            } else {
              const d = this._drawOne();
              if (d) p.hand.push(d);
            }
          } else {
            const d = this._drawOne();
            if (d) p.hand.push(d);
          }
          const d2 = this._drawOne();
          if (d2) p.hand.push(d2);
          s.pending = null;
          s.turn.stage = "phase2";
          this._advance();
          return true;
        }
        case "rico_phase1": {
          if (cmd.source === "discard" && s.discard_pile.length > 0) {
            const taken = s.discard_pile.pop();
            p.hand.push(taken);
            this.note(`${p.name} (Rico) salvaged ${cardLabel(taken)} from Discard Pile.`);
            this.emit("rico_salvage", { player_id: p.id, card: taken });
          } else {
            const d = this._drawOne();
            if (d) p.hand.push(d);
          }
          const d2 = this._drawOne();
          if (d2) p.hand.push(d2);
          s.pending = null;
          s.turn.stage = "phase2";
          this._advance();
          return true;
        }
        case "orin_phase1": {
          const ri = Number(cmd.return_index);
          if (![0, 1, 2].includes(ri)) throw new Error("Choose which card to put back on top.");
          const ret = pend.cards[ri];
          const kept = pend.cards.filter((_, idx) => idx !== ri);
          s.draw_pile.push(ret); // return face down to TOP of Draw Pile
          this._giveCards(p, kept);
          this.note(`${p.name} (Orin) kept 2 cards and returned 1 to the top of Draw Pile.`);
          s.pending = null;
          s.turn.stage = "phase2";
          this._advance();
          return true;
        }
        case "black_market_pick": {
          const idx = pend.offered.findIndex((c) => c.uid === cmd.card_uid);
          if (idx < 0) throw new Error("Select one of the revealed cards.");
          const picked = pend.offered[idx];
          // Update loop frame sitting on top of stack
          const loop = s.stack[s.stack.length - 1];
          if (loop && loop.kind === "black_market_loop") {
            const lidx = loop.offered.findIndex((c) => c.uid === picked.uid);
            if (lidx >= 0) loop.offered.splice(lidx, 1);
          }
          p.hand.push(picked);
          this.note(`${p.name} drafted ${cardLabel(picked)} from Black Market.`);
          this.emit("black_market_pick", { player_id: p.id, card: picked });
          s.pending = null;
          this._advance();
          return true;
        }
        case "defend_blast": {
          const frame = pend.frame;
          if (cmd.action === "use_holo_card") {
            if (!pend.can_holo_card) throw new Error("Holo-Decoy already used or not in play.");
            frame.holo_used = true;
            s.pending = null;
            s.stack.push({ kind: "after_defense_scan", parent: frame, label: "Holo-Decoy" });
            s.stack.push({ kind: "perform_scan", player_id: p.id, reason: "holo_decoy", rule: "pulse" });
            this._advance();
            return true;
          }
          if (cmd.action === "use_mirage") {
            if (!pend.can_mirage) throw new Error("Mirage-7 scan already used.");
            frame.mirage_used = true;
            s.pending = null;
            s.stack.push({ kind: "after_defense_scan", parent: frame, label: "Mirage-7 Decoy" });
            s.stack.push({ kind: "perform_scan", player_id: p.id, reason: "mirage_7", rule: "pulse" });
            this._advance();
            return true;
          }
          if (cmd.action === "play_dodge") {
            const uids = this._validateDistinctHandUids(p, cmd.card_uids, frame.required_dodge);
            for (const uid of uids) {
              const card = p.hand.find((c) => c.uid === uid);
              if (!isDodgeLike(p, card)) {
                throw new Error("Only DODGE! cards can cancel a BLAST! icon.");
              }
            }
            for (const uid of uids) this._discardCard(this._removeFromHand(p, uid));
            this.note(`${p.name} dodged the ${frame.attack_name} (${uids.length} DODGE!)!`);
            this.emit("fx_dodge_shield", { target_id: p.id });
            s.pending = null;
            this._advance();
            return true;
          }
          if (cmd.action === "take_hit") {
            frame.stage = "apply";
            s.pending = null;
            s.stack.push(frame);
            this._advance();
            return true;
          }
          throw new Error("Invalid defense action.");
        }
        case "drone_raid_response": {
          s.pending = null;
          if (cmd.action === "discard_blast") {
            const card = p.hand.find((c) => c.uid === cmd.card_uid);
            if (!card || !isBlastLike(p, card)) {
              s.pending = pend;
              throw new Error("Select a BLAST! card to discard.");
            }
            this._removeFromHand(p, card.uid);
            this._discardCard(card);
            this.note(`${p.name} shot down the Drone Raid.`);
            this.emit("fx_dodge_shield", { target_id: p.id });
            this._advance();
            return true;
          }
          if (cmd.action === "take_hit") {
            s.stack.push({
              kind: "damage_pipeline",
              stage: "apply",
              target_id: p.id,
              source_id: pend.source_id,
              dmg: 1,
              is_blast_icon: false,
              required_dodge: 0,
            });
            this._advance();
            return true;
          }
          s.pending = pend;
          throw new Error("Invalid Drone Raid response.");
        }
        case "quickdraw_response": {
          s.pending = null;
          if (cmd.action === "discard_blast") {
            const card = p.hand.find((c) => c.uid === cmd.card_uid);
            if (!card || !isBlastLike(p, card)) {
              s.pending = pend;
              throw new Error("Select a BLAST! card to fire back.");
            }
            this._removeFromHand(p, card.uid);
            this._discardCard(card);
            const opp = this.player(pend.opponent_id);
            this.note(`${p.name} returned fire in the Quickdraw!`);
            this.emit("fx_plasma_blast", { from_id: p.id, target_id: opp.id, card });
            s.pending = {
              kind: "quickdraw_response",
              player_id: opp.id,
              opponent_id: p.id,
              source_id: pend.source_id, // R21/R23: unchanged!
            };
            this._advance();
            return true;
          }
          if (cmd.action === "take_hit") {
            this.note(`${p.name} lost the Quickdraw!`);
            s.stack.push({
              kind: "damage_pipeline",
              stage: "apply",
              target_id: p.id,
              source_id: pend.source_id,
              dmg: 1,
              is_blast_icon: false,
              required_dodge: 0,
            });
            this._advance();
            return true;
          }
          s.pending = pend;
          throw new Error("Invalid Quickdraw response.");
        }
        case "lethal_save": {
          const frame = pend.frame;
          if (cmd.action === "use_synth_brew") {
            if (!pend.can_synth_brew) throw new Error("Synth-Brew cannot be used right now.");
            const card = p.hand.find((c) => c.uid === cmd.card_uid && c.def_id === "card.synth_brew");
            if (!card) throw new Error("Select a Synth-Brew card from your hand.");
            this._removeFromHand(p, card.uid);
            this._discardCard(card);
            p.hp += 1;
            this.note(`${p.name} used Synth-Brew to cling to life (${p.hp}/${p.max_hp}).`);
            this.emit("heal", { player_id: p.id, amount: 1 });
          } else if (cmd.action === "use_doc_heal") {
            if (!pend.can_doc) throw new Error("Doc Mercer ability not available.");
            const uids = this._validateDistinctHandUids(p, cmd.card_uids, 2);
            for (const uid of uids) this._discardCard(this._removeFromHand(p, uid));
            p.hp += 1;
            this.note(`${p.name} (Doc Mercer) discarded 2 cards to survive (${p.hp}/${p.max_hp}).`);
            this.emit("heal", { player_id: p.id, amount: 1 });
          } else if (cmd.action === "accept_death") {
            s.pending = null;
            frame.stage = "spacing";
            s.stack.push(frame);
            this._advance();
            return true;
          } else {
            throw new Error("Invalid survival action.");
          }
          s.pending = null;
          frame.stage = p.hp >= 1 ? "survival_triggers" : "lethal_save";
          s.stack.push(frame);
          this._advance();
          return true;
        }
        case "spaced_discard_order": {
          const allCards = pend.cards;
          let ordered = [];
          if (cmd.default_order) {
            ordered = allCards.slice();
          } else {
            if (!Array.isArray(cmd.card_uids) || cmd.card_uids.length !== allCards.length) {
              throw new Error("Order all cards before discarding.");
            }
            const byUid = new Map(allCards.map((c) => [c.uid, c]));
            if (new Set(cmd.card_uids).size !== allCards.length) throw new Error("Duplicate card in order.");
            for (const uid of cmd.card_uids) {
              if (!byUid.has(uid)) throw new Error("Invalid card in discard order.");
              ordered.push(byUid.get(uid));
            }
          }
          p.hand = [];
          p.in_play = [];
          p.weapon = null;
          for (const c of ordered) this._discardCard(c);
          this.note(`${p.name} discarded ${ordered.length} card(s).`);
          s.pending = null;
          this._advance();
          return true;
        }
        case "phase3_discard": {
          const uids = this._validateDistinctHandUids(p, cmd.card_uids, pend.excess);
          for (const uid of uids) this._discardCard(this._removeFromHand(p, uid));
          this.note(`${p.name} discarded ${uids.length} excess card(s).`);
          s.pending = null;
          this._checkEchoTrigger();
          this._nextTurn();
          return true;
        }
        default:
          throw new Error(`Unhandled pending prompt: ${pend.kind}`);
      }
    }

    // ---- views (strict privacy per BLAST_GAME_SPEC §12) ----
    _sanitizePending(viewerId) {
      const pend = this.s.pending;
      if (!pend) return null;
      const isOwner = viewerId === pend.player_id;
      const base = {
        kind: pend.kind,
        player_id: pend.player_id,
      };
      if (pend.kind === "defend_blast") {
        base.source_id = pend.source_id;
        base.attack_name = pend.attack_name;
        base.required_dodge = pend.required_dodge;
        if (isOwner) {
          base.can_holo_card = pend.can_holo_card;
          base.can_mirage = pend.can_mirage;
        }
      } else if (pend.kind === "lethal_save") {
        base.hp = pend.hp;
        if (isOwner) {
          base.can_synth_brew = pend.can_synth_brew;
          base.can_doc = pend.can_doc;
        }
      } else if (pend.kind === "black_market_pick") {
        base.offered = pend.offered; // public!
      } else if (pend.kind === "ace_scan_choice") {
        base.reason = pend.reason;
        base.rule = pend.rule;
        base.cards = pend.cards; // public flipped cards!
        base.matches = pend.matches;
      } else if (pend.kind === "orin_phase1") {
        if (isOwner) base.cards = pend.cards; // PRIVATE!
      } else if (pend.kind === "spaced_discard_order") {
        base.count = pend.cards.length;
        if (isOwner) base.cards = pend.cards; // PRIVATE (until discarded)!
      } else if (pend.kind === "sable_phase1") {
        base.valid_targets = pend.valid_targets;
      } else if (pend.kind === "rico_phase1") {
        base.top_discard = pend.top_discard; // public!
      } else if (pend.kind === "quickdraw_response" || pend.kind === "drone_raid_response") {
        base.source_id = pend.source_id;
        if (pend.opponent_id) base.opponent_id = pend.opponent_id;
      } else if (pend.kind === "phase3_discard") {
        base.excess = pend.excess;
      }
      return base;
    }

    _commonView(viewerId) {
      const s = this.s;
      const revealAll = s.phase === "finished" || s.phase === "aborted";
      const players = s.players.map((p) => {
        const showRole = revealAll || p.role_revealed || p.id === viewerId;
        return {
          id: p.id,
          name: p.name,
          connected: p.connected,
          is_host: p.id === s.host_id,
          role: showRole ? p.role : null,
          role_revealed: p.role_revealed || revealAll,
          char_id: p.char_id,
          max_hp: p.max_hp,
          hp: p.hp,
          alive: p.alive,
          hand_count: p.hand.length,
          in_play: p.in_play,
          weapon: p.weapon,
          weapon_range: weaponRange(p),
          unlimited_blast: canUnlimitedBlast(p),
          blasts_played_this_turn: p.blasts_played_this_turn,
          eliminated_order: p.eliminated_order || 0,
        };
      });

      return {
        room_code: s.room_code,
        state_version: s.version,
        phase: s.phase,
        round: s.round,
        host_id: s.host_id,
        settings: s.settings,
        players,
        alive_count: this.aliveCount(),
        draw_pile_count: s.draw_pile.length,
        discard_pile: s.discard_pile,
        resolving_card: s.resolving_card,
        turn: s.turn,
        pending: this._sanitizePending(viewerId),
        winner: s.winner,
        abort_reason: s.abort_reason,
        final_roster: s.final_roster,
        log: s.log.slice(-50),
        events: s.events,
      };
    }

    viewForPlayer(pid) {
      const p = this.player(pid);
      if (!p) return null;
      const s = this.s;
      const distances = {};
      if (s.phase === "playing" && p.alive) {
        for (const other of s.players) {
          if (other.alive) distances[other.id] = effectiveDistance(s, p.id, other.id);
        }
      }
      const canAct =
        s.phase === "playing" &&
        !s.pending &&
        s.turn.stage === "phase2" &&
        s.turn.active_id === pid &&
        p.alive;
      const playable_uids = [];
      const valid_targets = {};
      if (canAct) {
        for (const c of p.hand) {
          if (this._canPlayInPhase2(p, c)) {
            playable_uids.push(c.uid);
            const vt = this._validTargetsForCard(p, c);
            if (vt.length > 0) valid_targets[c.uid] = vt;
          }
        }
      }
      return Object.assign(this._commonView(pid), {
        you_id: pid,
        is_host: pid === s.host_id,
        spectator: false,
        hand: p.hand,
        my_role: p.role,
        distances,
        can_act: canAct,
        can_doc_heal: canAct && p.char_id === "char.doc_mercer" && p.hp < p.max_hp && p.hand.length >= 2,
        playable_uids,
        valid_targets,
      });
    }

    viewForSpectator() {
      return Object.assign(this._commonView(null), {
        you_id: null,
        is_host: false,
        spectator: true,
        hand: [],
        my_role: null,
        distances: {},
        can_act: false,
        can_doc_heal: false,
        playable_uids: [],
        valid_targets: {},
      });
    }
  }

  const api = {
    BlastEngine,
    MIN_PLAYERS,
    MAX_PLAYERS,
    DEFAULTS,
    ROLES,
    ROLE_DIST,
    CHANNELS,
    RANKS,
    CHARACTERS,
    CHAR_BY_ID,
    CARD_DEFS,
    MANIFEST_SPECS,
    buildDeck,
    cardDef,
    isScanMatch,
    weaponRange,
    canUnlimitedBlast,
    bayDistance,
    effectiveDistance,
    isBlastLike,
    isDodgeLike,
    cardLabel,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BlastEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
