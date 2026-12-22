/* Complete beginner-friendly BLAST! Field Manual renderer for the ? Rules modal.
 * Reads canonical counts, icons, badges, and sprites directly from BlastEngine.
 */
(function (root) {
  "use strict";

  const SECTIONS = [
    { id: "how-to-play", label: "How to Play" },
    { id: "roles", label: "Roles & Victory" },
    { id: "distance", label: "Distance & Scan!" },
    { id: "cards", label: "All 22 Cards" },
    { id: "characters", label: "All 16 Characters" },
    { id: "tips", label: "Edge Cases & Variants" },
  ];

  const ROLE_GUIDE = {
    "role.marshal": {
      visibility: "Face up (public)",
      hp: "+1 max Power Cell",
      tip: "Don't blindly shoot — spacing your own Undercover Agent forces you to discard every card you have.",
    },
    "role.agent": {
      visibility: "Secret until spaced",
      hp: "Base HP",
      tip: "Help the Marshal survive and spot Raiders. You share the Law win even if you are spaced early.",
    },
    "role.raider": {
      visibility: "Secret until spaced",
      hp: "Base HP",
      tip: "Coordinate subtly with other Raiders to take down the Marshal. Spacing another Raider even pays a 3-card bounty.",
    },
    "role.ghost": {
      visibility: "Secret until spaced",
      hp: "Base HP",
      tip: "Play both sides! If the Marshal dies while anyone else is still alive, Syndicate Raiders steal the win from you.",
    },
  };

  const CHANNEL_GUIDE = {
    "channel.pulse": {
      count: 20,
      pct: "25.0%",
      group: "Warm Signal",
      uses: "Holo-Decoy & Mirage-7 block a BLAST! icon; Cryo-Lock thaws you out.",
    },
    "channel.credit": {
      count: 20,
      pct: "25.0%",
      group: "Warm Signal",
      uses: "Counts with PULSE (40/80 = 50%) to trigger Nova \"Double-Down\" Reyes's bonus 3rd draw.",
    },
    "channel.void": {
      count: 20,
      pct: "25.0%",
      group: "Cool Signal",
      uses: "Ranks 2–9 VOID (10/80 = 12.5%) detonate Antimatter Charge for 3 damage.",
    },
    "channel.circuit": {
      count: 20,
      pct: "25.0%",
      group: "Cool Signal",
      uses: "Neutral telemetry channel — safe on Antimatter Charge, does not thaw Cryo-Lock.",
    },
  };

  const CARD_GUIDE = {
    "card.holo_decoy": {
      timing: "Stays in play",
      target: "Your board",
      detail:
        "Whenever you are hit by a BLAST! icon (BLAST! or Turret Sweep), you may \"Scan!\" once before playing a DODGE! card. If the flipped card is PULSE, it cancels 1 hit. Cannot scan twice for the same attack, and does not work against Drone Raid, Quickdraw, or Antimatter Charge.",
    },
    "card.antimatter_charge": {
      timing: "Hazard · Start of turn",
      target: "Your board",
      detail:
        "Deploys face up in front of you and stays armed for 1 full round. At the start of your next turn (before Cryo-Lock), \"Scan!\": on 2–9 VOID (12.5%) discard it first and take 3 damage (no attacker). Otherwise pass it clockwise to the next living player. Can be removed early with Mag-Snatch or Sabotage.",
    },
    "card.cryo_lock": {
      timing: "Status · Start of turn",
      target: "Any other non-Marshal",
      detail:
        "Place face up on any other living player EXCEPT the Sector Marshal (Command Override) at any distance, if they aren't already locked. At the start of their turn (after Antimatter Charge), they \"Scan!\" and discard it: PULSE = thaw and play normally; anything else = skip Draw, Play, and Discard phases completely. Locked players can still play out-of-turn defenses.",
    },
    "card.grav_bike": {
      timing: "Stays in play",
      target: "Your board",
      detail:
        "Passive distance shield: all other players see you as +1 bay farther away. Does not affect how far away you see others. Stacks with Drift \"Ghost-Line\" Sato (+2 total).",
    },
    "card.cyber_optic": {
      timing: "Stays in play",
      target: "Your board",
      detail:
        "Passive targeting booster: you see all other players as −1 bay closer (minimum distance 1). Does not affect how others see you. Stacks with Lyra \"Hawkeye\" Chen (−2 total).",
    },
    "card.pulse_smg": {
      timing: "Weapon · Stays in play",
      target: "Weapon slot (Range 1)",
      detail:
        "Replaces your Sidearm Mk.I or equipped weapon. Range stays 1, but removes the 1-BLAST!-per-turn limit so you can fire as many BLAST! cards as you have at players within distance 1.",
    },
    "card.plasma_pistol": {
      timing: "Weapon · Stays in play",
      target: "Weapon slot (Range 2)",
      detail:
        "Replaces your current weapon. Allows BLAST! attacks against living players at effective distance ≤ 2. Weapons never extend Mag-Snatch.",
    },
    "card.ion_carbine": {
      timing: "Weapon · Stays in play",
      target: "Weapon slot (Range 3)",
      detail:
        "Replaces your current weapon. Allows BLAST! attacks against living players at effective distance ≤ 3. Weapons never extend Mag-Snatch.",
    },
    "card.gauss_rifle": {
      timing: "Weapon · Stays in play",
      target: "Weapon slot (Range 4)",
      detail:
        "Replaces your current weapon. Allows BLAST! attacks against living players at effective distance ≤ 4. Weapons never extend Mag-Snatch.",
    },
    "card.rail_sniper": {
      timing: "Weapon · Stays in play",
      target: "Weapon slot (Range 5)",
      detail:
        "Longest-range weapon on Ring-9. Replaces your current weapon and lets you target living players at effective distance ≤ 5 with BLAST!. Weapons never extend Mag-Snatch.",
    },
    "card.blast": {
      timing: "Your turn",
      target: "1 living player in weapon range",
      detail:
        "Main attack card (1 damage). Target may try Holo-Decoy / play DODGE! to cancel it. Limit: 1 BLAST! card per turn (unless Pulse SMG or Kidd \"Trigger-Loop\" Zero). Discarded even if dodged.",
    },
    "card.dodge": {
      timing: "Out of turn (response)",
      target: "Self",
      detail:
        "Cancels 1 BLAST! icon attack aimed at you (BLAST! or Turret Sweep). Cannot cancel Drone Raid, Quickdraw, or Antimatter Charge. Only Vex \"Switchblade\" Korr can play DODGE! on her turn (as a BLAST!).",
    },
    "card.synth_brew": {
      timing: "Your turn · Lethal save",
      target: "Self",
      detail:
        "Restores +1 Power Cell (up to max HP). Out of turn, playable ONLY when reduced to 0 or fewer Power Cells (must bring you back to 1+ to survive). Last-Call Lockdown: has NO effect when only 2 players are alive, though still legally playable on your turn. Can also be played at full HP for no effect.",
    },
    "card.cantina_round": {
      timing: "Your turn only",
      target: "All living players",
      detail:
        "Every living player (including you) regains +1 Power Cell (capped at max HP). Still works when only 2 players remain. Never revives spaced players, and CANNOT be used out of turn or to save yourself from lethal damage.",
    },
    "card.cargo_shuttle": {
      timing: "Your turn",
      target: "Self",
      detail: "Draw 2 cards from the top of the Draw Pile. Sits in the resolving slot until done so it can never redraw itself.",
    },
    "card.smugglers_haul": {
      timing: "Your turn",
      target: "Self",
      detail: "Draw 3 cards from the top of the Draw Pile. Sits in the resolving slot until done so it can never redraw itself.",
    },
    "card.black_market": {
      timing: "Your turn",
      target: "All living players",
      detail:
        "Reveal cards from the top of the Draw Pile equal to the number of living players. Starting with you and going clockwise, each living player picks 1 revealed card into their hand.",
    },
    "card.mag_snatch": {
      timing: "Your turn",
      target: "1 other player at dist ≤ 1",
      detail:
        "Extract either 1 random card from the target's hand OR 1 specific face-up card on their board (including weapon, Cryo-Lock, or Antimatter Charge) and add it to your hand. Uses effective distance ≤ 1 — weapon range does NOT apply!",
    },
    "card.sabotage": {
      timing: "Your turn",
      target: "Any 1 living player (any dist)",
      detail:
        "Force any living player at any distance (even yourself if you have another card) to discard 1 random hand card OR 1 specific face-up card on their board (weapon, Cryo-Lock, or Antimatter Charge).",
    },
    "card.turret_sweep": {
      timing: "Your turn",
      target: "All other living players",
      detail:
        "Fires a 1-damage BLAST! icon attack clockwise at every other living player. Does NOT count toward your 1-BLAST!/turn limit. Blocked by Holo-Decoy or 1 DODGE! (even from Brutus \"Twin-Core\" Hale). You get bounty/purge credit for any spacing.",
    },
    "card.drone_raid": {
      timing: "Your turn",
      target: "All other living players",
      detail:
        "Every other living player clockwise must discard a BLAST! card (or DODGE! if Vex) to shoot down the drones, or take 1 damage. DODGE! and Holo-Decoy do NOT protect against Drone Raid. You get bounty/purge credit for any spacing.",
    },
    "card.quickdraw": {
      timing: "Your turn",
      target: "1 other living player (any dist)",
      detail:
        "Challenge any other living player to a shootout. Target may discard a BLAST!, then you may discard a BLAST!, alternating until someone stops and takes 1 damage. DODGE!/Holo-Decoy don't work. Discarded BLAST!s don't count toward 1/turn. The player who played Quickdraw is ALWAYS credited as the attacker.",
    },
  };

  const CHAR_TIMING = {
    "char.jax_vance": "On Damage (Stage 4)",
    "char.nova_reyes": "Phase 1 Draw",
    "char.vex_korr": "Play & Defense",
    "char.kael_solis": "On Damage (Stage 4)",
    "char.sable_cross": "Phase 1 Draw",
    "char.mirage_7": "Defense (Innate)",
    "char.orin_pike": "Phase 1 Draw",
    "char.ace_bellamy": "\"Scan!\"",
    "char.drift_sato": "Distance (Innate)",
    "char.rico_dax": "Phase 1 Draw",
    "char.lyra_chen": "Distance (Innate)",
    "char.doc_mercer": "Any Time / Lethal",
    "char.brutus_hale": "Attack (Stage 1)",
    "char.echo_vale": "Post-Resolution",
    "char.valkor": "On Spacing (Stage 5)",
    "char.kidd_zero": "Phase 2 Play",
  };

  const CHAR_DETAIL = {
    "char.jax_vance":
      "Draws 1 card from the Draw Pile for each Power Cell lost — as long as he survives (3 cards on a survived Antimatter Charge). Does NOT draw before surviving a lethal hit.",
    "char.nova_reyes":
      "In Phase 1, draws 1 card hidden, then draws and publicly reveals her 2nd card (keeps it in hand). If that 2nd card is Warm (PULSE or CREDIT — 50% fresh deck), she draws a 3rd card hidden.",
    "char.vex_korr":
      "May play BLAST! cards as DODGE! and DODGE! cards as BLAST! (including in Quickdraw and Drone Raid). Playing a DODGE! as a BLAST! still counts toward the 1-BLAST!/turn limit (unless Pulse SMG).",
    "char.kael_solis":
      "Whenever damaged by another player's card and he survives, steals up to that many random cards from that attacker's hand. Does NOT trigger on Antimatter Charge or losing a Quickdraw he initiated.",
    "char.sable_cross":
      "In Phase 1, may take her 1st card randomly from another living player's non-empty hand instead of the Draw Pile. Always draws her 2nd card from the Draw Pile.",
    "char.mirage_7":
      "Has a built-in Holo-Decoy at all times. If Mirage-7 also equips a real Holo-Decoy card in play, she gets 2 independent \"Scan!\" checks against each incoming BLAST! icon.",
    "char.orin_pike":
      "In Phase 1, privately looks at the top 3 cards of the Draw Pile, keeps 2 in hand, and puts the remaining 1 face down back on top of the Draw Pile.",
    "char.ace_bellamy":
      "Whenever required to \"Scan!\", flips 2 cards from the Draw Pile, picks whichever result he prefers, and chooses which discarded card lands on top of the Discard Pile.",
    "char.drift_sato":
      "Has a built-in Grav-Bike (+1 distance others see him). Stacks with a real Grav-Bike card in play for +2 total distance.",
    "char.rico_dax":
      "In Phase 1, may take his 1st card from the top of the Discard Pile (if non-empty) instead of the Draw Pile. Always draws his 2nd card from the Draw Pile.",
    "char.lyra_chen":
      "Has a built-in Cyber-Optic (−1 distance she sees others, min 1). Stacks with a real Cyber-Optic card in play for −2 total.",
    "char.doc_mercer":
      "At any time when below max HP (even out of turn on lethal damage, and even at 2 players left!), may discard 2 hand cards to restore +1 Power Cell.",
    "char.brutus_hale":
      "Targets need 2 DODGE! effects to cancel his BLAST! cards (a successful Holo-Decoy scan counts as 1). Does NOT apply to Turret Sweep (still only 1 DODGE! needed).",
    "char.echo_vale":
      "Whenever her hand becomes empty, immediately draws 1 card from the Draw Pile. During a resolving card (like Quickdraw), waits until that card finishes resolving.",
    "char.valkor":
      "Whenever any other player is spaced, collects all remaining cards from their hand and board into his hand (except a detonated Antimatter Charge, which is already discarded). If Valkor is the Marshal spacing an Agent, he collects first and then purges everything.",
    "char.kidd_zero":
      "May play any number of BLAST! cards during his turn at his full equipped weapon range (not restricted to distance 1 like Pulse SMG).",
  };

  const EDGE_QA = [
    {
      q: "Can I use Holo-Decoy twice against Brutus \"Twin-Core\" Hale?",
      a: "No. Each Holo-Decoy source can only \"Scan!\" once per attack. A single Holo-Decoy matching PULSE leaves 1 hit to cancel with a DODGE! card (unless you are Mirage-7 stacking both).",
    },
    {
      q: "Does Brutus's 2-DODGE! rule apply to Turret Sweep?",
      a: "No. Only BLAST! cards played by Brutus require 2 DODGE! effects. Turret Sweep always needs just 1 DODGE!.",
    },
    {
      q: "What happens when only 2 players remain (Last-Call Lockdown)?",
      a: "Synth-Brew stops restoring Power Cells (still legally playable for no effect). Cantina Round (on your turn) and Doc \"Patchwork\" Mercer's 2-card heal STILL work!",
    },
    {
      q: "Does a Raider losing their own Quickdraw trigger the 3-card bounty?",
      a: "No! The player who played Quickdraw is ALWAYS credited as the attacker. So no one gets the 3-card Guild Bounty if a Raider loses their own Quickdraw, and Kael doesn't steal from his opponent if Kael loses his own Quickdraw.",
    },
    {
      q: "If Jax or Kael takes a lethal hit, do they draw before using Synth-Brew?",
      a: "No. They must survive to 1+ Power Cells FIRST via Synth-Brew or Doc Mercer; only after surviving do their draw/steal triggers fire.",
    },
    {
      q: "What if Valkor the Scavenger is the Sector Marshal and spaces an Agent?",
      a: "Bad news for Valkor: he collects all of the Agent's cards FIRST, and THEN the Internal Affairs Purge makes him discard his entire hand and board (including what he just collected).",
    },
    {
      q: "Can I discard cards voluntarily if I don't want them?",
      a: "No. You may only discard voluntarily during Phase 3 excess discard, when replacing an equipped weapon, or using Doc \"Patchwork\" Mercer's heal ability.",
    },
    {
      q: "When does Echo \"Fast-Hands\" Vale draw on an empty hand?",
      a: "Always after the currently resolving card finishes (e.g., if she plays Quickdraw as her last card, she waits until the Quickdraw ends before drawing).",
    },
    {
      q: "Can Sabotage target myself? What about Cryo-Lock or Mag-Snatch?",
      a: "Sabotage allows self-targeting (as long as you have another card left). BLAST!, Mag-Snatch, Quickdraw, and Cryo-Lock never allow self-targeting.",
    },
    {
      q: "Does Antimatter Charge go to Valkor when it explodes?",
      a: "No. Detonated Antimatter Charge is discarded BEFORE damage/spacing resolves, so Valkor never receives it.",
    },
  ];

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function makeSprite(src, cls, dur = "2.2s") {
    const wrap = el("div", `sprite-16 ${cls || ""}`.trim());
    wrap.style.setProperty("--sprite-dur", dur);
    const img = document.createElement("img");
    img.src = `./assets/images/${src}`;
    img.alt = "";
    wrap.appendChild(img);
    return wrap;
  }

  function countCardsFromManifest(manifestSpecs) {
    const counts = {};
    for (const [defId] of manifestSpecs) {
      counts[defId] = (counts[defId] || 0) + 1;
    }
    return counts;
  }

  function renderHowToPlay(container) {
    const intro = el("div", "rules-callout");
    intro.innerHTML =
      "<strong>The Goal:</strong> <em>BLAST! — Showdown on Ring-9</em> is a hidden-role space-western shootout for <strong>4–7 human players</strong>. " +
      "Everyone knows who the <strong>Sector Marshal</strong> is, but everyone else's role is secret. Use cards, alliances, and deduction to complete your faction's win condition.";
    container.appendChild(intro);

    container.appendChild(el("h4", "rules-h4", "Setup (Automatic on Launch)"));
    const setupGrid = el("div", "rules-steps-grid");
    const setupSteps = [
      ["1", "Secret Roles", "1 Role dealt face down to each player. Only the Sector Marshal flips face up and gains +1 max Power Cell."],
      ["2", "Character Ability", "1 unique Character dealt face up (3 or 4 base Power Cells) granting a permanent special power."],
      ["3", "Starting Hand", "Each player draws starting cards equal to their max Power Cells (HP) from the 80-card deck."],
      ["4", "Turn Order", "The Sector Marshal takes Turn 1. Play moves clockwise around living docking bays."],
    ];
    for (const [num, title, body] of setupSteps) {
      const card = el("div", "rules-step-card");
      card.append(el("span", "rules-step-num", num), el("strong", "", title), el("p", "", body));
      setupGrid.appendChild(card);
    }
    container.appendChild(setupGrid);

    container.appendChild(el("h4", "rules-h4", "Your Turn in 4 Phases"));
    const turnGrid = el("div", "rules-steps-grid");
    const turnSteps = [
      ["Pre", "Start-of-Turn Hazards", "Resolve Antimatter Charge first (2–9 VOID = 3 dmg, else pass clockwise), then Cryo-Lock (PULSE = thaw, else skip entire turn)."],
      ["1", "Draw Phase", "Draw 2 cards from the Draw Pile (modified by Nova, Sable, Orin, or Rico)."],
      ["2", "Play Phase", "Play 0 or more cards one at a time. Finish each card's effect before playing the next."],
      ["3", "Discard Phase", "End turn by discarding excess cards down to your CURRENT Power Cells (not max HP)."],
    ];
    for (const [num, title, body] of turnSteps) {
      const card = el("div", "rules-step-card");
      card.append(el("span", "rules-step-num", num), el("strong", "", title), el("p", "", body));
      turnGrid.appendChild(card);
    }
    container.appendChild(turnGrid);

    container.appendChild(el("h4", "rules-h4", "The 3 Hard Play Limits (Phase 2)"));
    const limits = el("ul", "rules-list");
    limits.innerHTML =
      "<li><strong>Max 1 BLAST! card per turn</strong> — overridden only by <em>Pulse SMG</em> (distance 1) or <em>Kidd \"Trigger-Loop\" Zero</em> (full weapon range). <em>Turret Sweep</em> and discards for <em>Quickdraw</em>/<em>Drone Raid</em> do NOT count.</li>" +
      "<li><strong>Max 1 copy of any blue card name in play</strong> — you cannot have two identical gear/status cards (including double <em>Cryo-Lock</em>). Innate character powers still stack with real cards!</li>" +
      "<li><strong>Max 1 weapon card in play</strong> — equipping a new weapon discards the old one. Your built-in <em>Sidearm Mk.I</em> (Range 1) is never lost.</li>";
    container.appendChild(limits);

    container.appendChild(el("h4", "rules-h4", "Combat, Spacing, Bounties & Purges"));
    const combat = el("ul", "rules-list");
    combat.innerHTML =
      "<li><strong>Defending:</strong> Against a <em>BLAST!</em> icon (<em>BLAST!</em> or <em>Turret Sweep</em>), you may scan <em>Holo-Decoy</em> once and/or play <em>DODGE!</em>.</li>" +
      "<li><strong>Lethal Survival:</strong> Dropping to 0 or fewer Power Cells gives you a chance to play <em>Synth-Brew</em> (only when 3+ players are alive) or use <em>Doc Mercer</em>'s heal to climb back to 1+ HP.</li>" +
      "<li><strong>Spaced (Eliminated):</strong> Your role is revealed immediately, win conditions are checked right away, your bay closes (shrinking distances!), and your cards are discarded in the order you pick (or collected by <em>Valkor</em>).</li>" +
      "<li><strong>3-Card Guild Bounty:</strong> Whoever spaces a <em>Syndicate Raider</em> immediately draws 3 cards (even another Raider!).</li>" +
      "<li><strong>Internal Affairs Purge:</strong> If the <em>Sector Marshal</em> spaces an <em>Undercover Agent</em>, the Marshal immediately discards <strong>all</strong> cards in hand and in play.</li>";
    container.appendChild(combat);

    const netNote = el("div", "rules-callout rules-callout-cyan");
    netNote.innerHTML =
      "<strong>Table Talk &amp; Connections:</strong> Bluff, accuse, and discuss freely — just don't ask direct questions about playing specific cards. " +
      "If any player disconnects mid-match, they stay seated as <strong>OFFLINE</strong> and can reconnect anytime without ending the game; only the <strong>host</strong> can end a match early via <em>End Match</em>.";
    container.appendChild(netNote);
  }

  function renderRoles(container, E) {
    const grid = el("div", "rules-role-grid");
    for (const roleId of ["role.marshal", "role.agent", "role.raider", "role.ghost"]) {
      const r = E.ROLES[roleId];
      const g = ROLE_GUIDE[roleId];
      const card = el("div", "rules-role-card");
      card.style.borderColor = r.color;

      const head = el("div", "rules-role-head");
      const img = document.createElement("img");
      img.src = `./assets/images/${r.badge}`;
      img.alt = r.name;
      const titleBox = el("div");
      const nm = el("div", "rules-role-name", r.name);
      nm.style.color = r.color;
      titleBox.append(nm, el("div", "tiny muted", `${g.visibility} · ${g.hp}`));
      head.append(img, titleBox);

      const goal = el("p", "rules-role-goal");
      goal.innerHTML = `<strong>Goal:</strong> ${r.goal}`;
      const tip = el("p", "rules-role-tip");
      tip.innerHTML = `<strong>Tip:</strong> ${g.tip}`;
      card.append(head, goal, tip);
      grid.appendChild(card);
    }
    container.appendChild(grid);

    container.appendChild(el("h4", "rules-h4", "Role Distribution by Player Count"));
    const table = el("table", "rules-table");
    table.innerHTML =
      "<thead><tr><th>Players</th><th style='color:#FFB800'>Marshal</th><th style='color:#8B5CF6'>Lone Ghost</th><th style='color:#FF2E97'>Raiders</th><th style='color:#00F0FF'>Agents</th></tr></thead>";
    const tbody = document.createElement("tbody");
    for (const count of [4, 5, 6, 7]) {
      const dist = E.ROLE_DIST[count];
      const tally = (id) => dist.filter((x) => x === id).length;
      const tr = document.createElement("tr");
      tr.innerHTML = `<td><strong>${count} Players</strong></td><td>${tally("role.marshal")}</td><td>${tally("role.ghost")}</td><td>${tally("role.raider")}</td><td>${tally("role.agent")}</td>`;
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    container.appendChild(table);

    const warn = el("div", "rules-callout rules-callout-pulse");
    warn.innerHTML =
      "<strong>Most Common Rule Mistake:</strong> If the <strong>Sector Marshal</strong> is spaced while <em>anyone</em> other than the Lone Ghost is still alive, <strong>Syndicate Raiders win immediately</strong> — even if every Raider was already spaced earlier! The Lone Ghost wins <em>only</em> by being the sole survivor.";
    container.appendChild(warn);
  }

  function renderDistance(container, E) {
    const lead = el("p", "rules-p");
    lead.innerHTML =
      "Players sit clockwise in docking bays around Ring-9. <strong>Bay distance</strong> is the fewest steps clockwise or counter-clockwise between two <strong>living</strong> players. When a player is spaced, their bay closes out of the ring and everyone moves closer together.";
    container.appendChild(lead);

    const formula = el("div", "rules-callout rules-callout-cyan");
    formula.innerHTML =
      "<code>Effective Distance (You → Target) = max(1, Bay Distance + Target's Grav-Bike − Your Cyber-Optic)</code>" +
      "<div class='tiny muted' style='margin-top:6px'>Example: Someone 2 seats away wearing a <strong>Grav-Bike</strong> (+1) looks distance 3 to most players, but distance 2 to you if you have a <strong>Cyber-Optic</strong> (−1). Distance is always at least 1, and can differ in each direction.</div>";
    container.appendChild(formula);

    const vs = el("div", "rules-compare-row");
    const boxW = el("div", "rules-mini-box");
    boxW.innerHTML =
      "<strong style='color:#00F0FF'>Weapons Extend BLAST! ONLY</strong>" +
      "<p>Your built-in <em>Sidearm Mk.I</em> has Range <strong>1</strong>. Weapon cards upgrade your reach to Range <strong>1</strong> (Pulse SMG), <strong>2</strong> (Plasma Pistol), <strong>3</strong> (Ion Carbine), <strong>4</strong> (Gauss Rifle), or <strong>5</strong> (Rail-Sniper).</p>";
    const boxM = el("div", "rules-mini-box");
    boxM.innerHTML =
      "<strong style='color:#FFB800'>Mag-Snatch Is Always Distance ≤ 1</strong>" +
      "<p>Weapons <strong>never</strong> extend <em>Mag-Snatch</em>. Only <em>Cyber-Optic</em>, <em>Lyra \"Hawkeye\" Chen</em>, <em>Grav-Bike</em>, and <em>Drift \"Ghost-Line\" Sato</em> affect who you can snatch from.</p>";
    vs.append(boxW, boxM);
    container.appendChild(vs);

    container.appendChild(el("h4", "rules-h4", 'The "Scan!" Mechanic & 4 Telemetry Channels'));
    const scanP = el("p", "rules-p");
    scanP.innerHTML =
      'Whenever a card says <strong>"Scan!"</strong>, flip the top card of the Draw Pile, read its <strong>Channel + Rank</strong> (<code>2 &lt; 3 &lt; … &lt; 10 &lt; J &lt; Q &lt; K &lt; A</code>) in the bottom-left corner, then immediately discard it without triggering its normal effect. (<strong>Ace "Quantum" Bellamy</strong> flips 2 and picks one!)';
    container.appendChild(scanP);

    const chGrid = el("div", "rules-channel-grid");
    for (const chId of ["channel.pulse", "channel.credit", "channel.void", "channel.circuit"]) {
      const ch = E.CHANNELS[chId];
      const g = CHANNEL_GUIDE[chId];
      const card = el("div", "rules-channel-card");
      card.style.borderColor = ch.color;
      const head = el("div", "rules-channel-head");
      const img = document.createElement("img");
      img.src = `./assets/images/${ch.icon}`;
      img.alt = ch.name;
      const meta = el("div");
      const name = el("strong", "", ch.name);
      name.style.color = ch.color;
      meta.append(name, el("div", "tiny muted", `${g.count}/80 (${g.pct}) · ${g.group}`));
      head.append(img, meta);
      card.append(head, el("p", "tiny", g.uses));
      chGrid.appendChild(card);
    }
    container.appendChild(chGrid);
  }

  function renderCards(container, E, activeFilter, onFilterChange) {
    const counts = countCardsFromManifest(E.MANIFEST_SPECS);
    const blueIds = Object.keys(E.CARD_DEFS).filter((id) => E.CARD_DEFS[id].color === "blue");
    const brownIds = Object.keys(E.CARD_DEFS).filter((id) => E.CARD_DEFS[id].color === "brown");

    const filterRow = el("div", "rules-filter-row");
    for (const [id, label] of [
      ["all", `All Cards (${blueIds.length + brownIds.length})`],
      ["blue", `Blue Gear & Weapons (${blueIds.length})`],
      ["brown", `Brown Actions (${brownIds.length})`],
    ]) {
      const btn = el("button", `btn btn-sm ${activeFilter === id ? "btn-cyan" : "btn-ghost"}`, label);
      btn.type = "button";
      btn.onclick = () => onFilterChange(id);
      filterRow.appendChild(btn);
    }
    container.appendChild(filterRow);

    if (activeFilter !== "brown") {
      const innate = el("div", "rules-callout rules-callout-cyan rules-innate-row");
      const img = document.createElement("img");
      img.src = "./assets/images/icon_weapon_sidearm.png";
      img.alt = "Sidearm Mk.I";
      const txt = el("div");
      txt.innerHTML =
        "<strong>Innate Board Weapon — Sidearm Mk.I (Range 1):</strong> Built into every player's HUD. Not a card, so it can never be stolen, sabotaged, or discarded. Active whenever your weapon slot is empty.";
      innate.append(img, txt);
      container.appendChild(innate);
    }

    const ids = activeFilter === "blue" ? blueIds : activeFilter === "brown" ? brownIds : [...blueIds, ...brownIds];
    const grid = el("div", "rules-card-grid");
    for (const id of ids) {
      const def = E.CARD_DEFS[id];
      const guide = CARD_GUIDE[id];
      const card = el("div", `rules-card-item ${def.color}`);

      const iconWrap = def.is_sprite ? makeSprite(def.icon, "rules-card-icon", "1.6s") : el("div", "rules-card-icon");
      if (!def.is_sprite) {
        const img = document.createElement("img");
        img.src = `./assets/images/${def.icon}`;
        img.alt = def.name;
        iconWrap.appendChild(img);
      }

      const body = el("div", "rules-card-body");
      const top = el("div", "rules-card-top");
      top.append(
        el("strong", "rules-card-name", def.name),
        el("span", "rules-qty-badge", `×${counts[id] || 0}`)
      );
      const tags = el("div", "rules-card-tags");
      tags.append(
        el("span", `rules-tag ${def.color}`, guide ? guide.timing : def.subtype),
        el("span", "rules-tag neutral", guide ? guide.target : def.target)
      );
      body.append(top, tags, el("p", "rules-card-detail", guide ? guide.detail : def.summary));

      card.append(iconWrap, body);
      grid.appendChild(card);
    }
    container.appendChild(grid);
  }

  function renderCharacters(container, E) {
    const note = el("p", "rules-p");
    note.innerHTML =
      "Every player receives 1 random Character face up. Listed Power Cells are <strong>base HP</strong> — add <strong>+1 Power Cell</strong> if that player is the <strong>Sector Marshal</strong>. Character cards can never be targeted, stolen, or discarded.";
    container.appendChild(note);

    const grid = el("div", "rules-char-grid");
    for (const ch of E.CHARACTERS) {
      const card = el("div", "rules-char-card");
      const head = el("div", "rules-char-head");
      head.appendChild(makeSprite(ch.sprite, "rules-char-avatar", "2.4s"));

      const meta = el("div", "rules-char-meta");
      meta.append(el("strong", "rules-char-name", ch.name));
      const pills = el("div", "rules-card-tags");
      pills.append(
        el("span", "rules-tag hp", `${ch.base_hp} HP (+1 Marshal)`),
        el("span", "rules-tag neutral", CHAR_TIMING[ch.id] || "Ability")
      );
      meta.appendChild(pills);
      head.appendChild(meta);

      card.append(head, el("p", "rules-char-detail", CHAR_DETAIL[ch.id] || ch.summary));
      grid.appendChild(card);
    }
    container.appendChild(grid);
  }

  function renderTips(container) {
    container.appendChild(el("h4", "rules-h4", "Common Edge Cases & FAQs"));
    const qaGrid = el("div", "rules-qa-grid");
    for (const item of EDGE_QA) {
      const card = el("div", "rules-qa-card");
      card.append(el("strong", "", item.q), el("p", "", item.a));
      qaGrid.appendChild(card);
    }
    container.appendChild(qaGrid);

    container.appendChild(el("h4", "rules-h4", "Lobby Deck Variants"));
    const table = el("table", "rules-table");
    table.innerHTML =
      "<thead><tr><th>Variant</th><th>Cards</th><th>What Changes</th></tr></thead>" +
      "<tbody>" +
      "<tr><td><strong>Standard</strong></td><td>80</td><td>Full Ring-9 game with all 22 card types.</td></tr>" +
      "<tr><td><strong>Beginner Protocol</strong></td><td>69</td><td>Removes 11 trickier cards: Black Market (×2), Quickdraw (×3), Drone Raid (×2), Cryo-Lock (×3), Antimatter Charge (×1).</td></tr>" +
      "<tr><td><strong>Beginner Classic</strong></td><td>67</td><td>Same as Beginner Protocol, and also removes Pulse SMG (×2).</td></tr>" +
      "<tr><td><strong>Multi-Match Carry-Over</strong></td><td>Toggle</td><td>Surviving players keep their Character card into the next match with reset Power Cells and fresh hands.</td></tr>" +
      "</tbody>";
    container.appendChild(table);
  }

  let initialized = false;

  function initRulesModal() {
    const E = root.BlastEngine;
    const tabsEl = document.getElementById("rules-modal-tabs");
    const bodyEl = document.getElementById("rules-modal-body");
    const footerEl = document.getElementById("rules-modal-footer");
    if (!E || !tabsEl || !bodyEl || !footerEl) return;
    if (initialized && tabsEl.childElementCount > 0) return;
    initialized = true;

    let activeSection = "how-to-play";
    let cardFilter = "all";

    function render() {
      tabsEl.innerHTML = "";
      for (const s of SECTIONS) {
        const b = el("button", `rules-tab${s.id === activeSection ? " active" : ""}`, s.label);
        b.type = "button";
        b.onclick = () => {
          activeSection = s.id;
          render();
          bodyEl.scrollTop = 0;
        };
        tabsEl.appendChild(b);
      }

      bodyEl.innerHTML = "";
      if (activeSection === "how-to-play") renderHowToPlay(bodyEl, E);
      else if (activeSection === "roles") renderRoles(bodyEl, E);
      else if (activeSection === "distance") renderDistance(bodyEl, E);
      else if (activeSection === "cards") {
        renderCards(bodyEl, E, cardFilter, (nextFilter) => {
          cardFilter = nextFilter;
          render();
        });
      } else if (activeSection === "characters") renderCharacters(bodyEl, E);
      else if (activeSection === "tips") renderTips(bodyEl, E);

      footerEl.innerHTML = "";
      const idx = SECTIONS.findIndex((s) => s.id === activeSection);
      const prev = SECTIONS[idx - 1];
      const next = SECTIONS[idx + 1];

      const prevBtn = el("button", "btn btn-sm btn-ghost", prev ? `← ${prev.label}` : "← Start");
      prevBtn.type = "button";
      prevBtn.disabled = !prev;
      if (prev) {
        prevBtn.onclick = () => {
          activeSection = prev.id;
          render();
          bodyEl.scrollTop = 0;
        };
      }
      const pos = el("span", "tiny muted", `Section ${idx + 1} of ${SECTIONS.length}`);
      const nextBtn = el("button", "btn btn-sm btn-cyan", next ? `${next.label} →` : "Done");
      nextBtn.type = "button";
      nextBtn.onclick = () => {
        if (next) {
          activeSection = next.id;
          render();
          bodyEl.scrollTop = 0;
        } else {
          document.getElementById("rules-modal")?.classList.add("hidden");
        }
      };
      footerEl.append(prevBtn, pos, nextBtn);
    }

    render();
  }

  const api = {
    SECTIONS,
    ROLE_GUIDE,
    CHANNEL_GUIDE,
    CARD_GUIDE,
    CHAR_TIMING,
    CHAR_DETAIL,
    EDGE_QA,
    initRulesModal,
  };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.BlastRules = api;
    if (typeof document !== "undefined") {
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initRulesModal);
      } else {
        initRulesModal();
      }
    }
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
