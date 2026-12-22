'use strict';
const test = require('node:test');
const assert = require('node:assert');
const {
  BlastEngine,
  buildDeck,
  isScanMatch,
  bayDistance,
  effectiveDistance,
  ROLE_DIST,
  CHARACTERS,
  CARD_DEFS,
} = require('../docs/engine.js');

const P = ['p_host1', 'p_bob22', 'p_cy333', 'p_dan44', 'p_eve55', 'p_fox66', 'p_gio77'];
const NAMES = ['Ann', 'Bob', 'Cy', 'Dan', 'Eve', 'Fox', 'Gio'];

function makeTable(n = 4, opts = {}) {
  const e = new BlastEngine('R9X7', { rng: () => 0.1, ...opts });
  for (let i = 0; i < n; i++) {
    assert.ok(e.dispatch(P[i], { type: 'join', player_id: P[i], display_name: NAMES[i] }).ok);
  }
  return e;
}

let uidSeq = 900;
function mk(def_id, rank = '2', channel = 'channel.circuit') {
  return { uid: `t_${uidSeq++}`, def_id, rank, channel };
}

function setupStarted(n = 4, opts = {}) {
  const e = makeTable(n, opts);
  assert.ok(e.dispatch(P[0], { type: 'start_game', shuffle_seats: false }).ok);
  return e;
}

/** Deterministic 4-player fixture: Ann=Marshal(Vex/Custom), Bob=Raider, Cy=Raider, Dan=Ghost. */
function customMatch(rolesAndChars, activeIdx = 0) {
  const e = makeTable(rolesAndChars.length);
  e.s.round = 1;
  e.s.phase = 'playing';
  e.s.draw_pile = Array.from({ length: 40 }, (_, i) => mk('card.blast', '5', 'channel.credit'));
  e.s.discard_pile = [];
  e.s.resolving_card = null;
  e.s.stack = [];
  e.s.pending = null;
  e.s.eliminated_count = 0;
  e.s.players.forEach((p, i) => {
    const [role, char_id, hpOverride] = rolesAndChars[i];
    p.role = role;
    p.role_revealed = role === 'role.marshal';
    p.char_id = char_id;
    p.max_hp = hpOverride != null ? hpOverride : 4 + (role === 'role.marshal' ? 1 : 0);
    p.hp = p.max_hp;
    p.alive = true;
    p.hand = [];
    p.in_play = [];
    p.weapon = null;
    p.blasts_played_this_turn = 0;
  });
  e.s.turn = { active_id: P[activeIdx], stage: 'phase2', turn_number: 1 };
  return e;
}

test('manifest: exact 80-card deck, 20 per channel, 40 warm, 10 antimatter triggers, variants', () => {
  const std = buildDeck('standard');
  assert.strictEqual(std.length, 80);
  const byColor = { blue: 0, brown: 0 };
  const byCh = { 'channel.void': 0, 'channel.pulse': 0, 'channel.circuit': 0, 'channel.credit': 0 };
  let warm = 0;
  let bombs = 0;
  for (const c of std) {
    byColor[CARD_DEFS[c.def_id].color] += 1;
    byCh[c.channel] += 1;
    if (isScanMatch(c, 'warm')) warm += 1;
    if (isScanMatch(c, '2_9_void')) bombs += 1;
  }
  assert.deepStrictEqual(byColor, { blue: 17, brown: 63 });
  assert.deepStrictEqual(byCh, { 'channel.void': 20, 'channel.pulse': 20, 'channel.circuit': 20, 'channel.credit': 20 });
  assert.strictEqual(warm, 40);
  assert.strictEqual(bombs, 10);
  assert.strictEqual(CHARACTERS.length, 16);
  assert.strictEqual(Object.keys(CARD_DEFS).length, 22);
  assert.strictEqual(buildDeck('beginner_standard').length, 69);
  assert.strictEqual(buildDeck('beginner_classic').length, 67);
});

test('setup: 4–7 player role counts, Marshal +1 HP, starting hands, launch guards', () => {
  const small = makeTable(3);
  assert.strictEqual(small.dispatch(P[0], { type: 'start_game' }).ok, false);

  for (const n of [4, 5, 6, 7]) {
    const e = setupStarted(n);
    assert.strictEqual(e.s.phase, 'playing');
    const roles = e.s.players.map((p) => p.role).sort();
    assert.deepStrictEqual(roles, ROLE_DIST[n].slice().sort());
    const marshal = e.s.players.find((p) => p.role === 'role.marshal');
    assert.strictEqual(marshal.role_revealed, true);
    assert.strictEqual(e.s.turn.active_id, marshal.id);
    // Others hidden
    for (const p of e.s.players) {
      if (p.id !== marshal.id) assert.strictEqual(p.role_revealed, false);
    }
    const totalInHands = e.s.players.reduce((a, p) => a + p.hand.length, 0);
    const totalPending = e.s.pending && Array.isArray(e.s.pending.cards) ? e.s.pending.cards.length : 0;
    assert.strictEqual(totalInHands + e.s.draw_pile.length + e.s.discard_pile.length + totalPending, 80);
  }
});

test('distance math: bayDistance, Grav-Bike, Cyber-Optic, Drift, Lyra, stacking, min 1, Mag-Snatch R04', () => {
  const e = customMatch([
    ['role.marshal', 'char.lyra_chen'],   // P0: innate -1 optic
    ['role.raider', 'char.drift_sato'],   // P1: innate +1 grav
    ['role.raider', 'char.jax_vance'],    // P2
    ['role.ghost', 'char.orin_pike'],     // P3
  ]);
  const ids = P.slice(0, 4);
  assert.strictEqual(bayDistance(ids, P[0], P[2]), 2);
  // Lyra (-1) -> Drift (+1) at bay dist 1 => max(1, 1+1-1) = 1
  assert.strictEqual(effectiveDistance(e.s, P[0], P[1]), 1);
  // Jax -> Drift (+1) at bay dist 1 => 2
  assert.strictEqual(effectiveDistance(e.s, P[2], P[1]), 2);
  // Stack real Grav-Bike on Drift (+2) and real Cyber-Optic on Lyra (-2)
  e.player(P[1]).in_play.push(mk('card.grav_bike'));
  e.player(P[0]).in_play.push(mk('card.cyber_optic'));
  assert.strictEqual(effectiveDistance(e.s, P[2], P[1]), 3);
  assert.strictEqual(effectiveDistance(e.s, P[0], P[1]), 1);

  // Rail-Sniper (R5) does NOT extend Mag-Snatch (R04)
  e.s.turn.active_id = P[2];
  e.player(P[2]).weapon = mk('card.rail_sniper');
  const snatch = mk('card.mag_snatch');
  e.player(P[2]).hand.push(snatch);
  e.player(P[1]).hand.push(mk('card.dodge'));
  assert.strictEqual(
    e.dispatch(P[2], { type: 'play_card', card_uid: snatch.uid, target_id: P[1], target_zone: 'hand' }).ok,
    false
  );
  // Ring collapse on spacing
  e.player(P[1]).alive = false;
  assert.strictEqual(bayDistance(e.aliveIds(), P[0], P[2]), 1);
});

test('Phase 2 limits: 1 BLAST/turn, Pulse SMG, Kidd, no duplicate blues, Cryo-Lock Marshal override', () => {
  const e = customMatch([
    ['role.marshal', 'char.jax_vance'],
    ['role.raider', 'char.kidd_zero'],
    ['role.raider', 'char.orin_pike'],
    ['role.ghost', 'char.ace_bellamy'],
  ]);
  const b1 = mk('card.blast');
  const b2 = mk('card.blast');
  const cryo = mk('card.cryo_lock');
  const h1 = mk('card.holo_decoy');
  const h2 = mk('card.holo_decoy');
  e.player(P[0]).hand.push(b1, b2, cryo, h1, h2);

  // First BLAST OK
  assert.ok(e.dispatch(P[0], { type: 'play_card', card_uid: b1.uid, target_id: P[1] }).ok);
  assert.ok(e.dispatch(P[1], { type: 'respond', action: 'take_hit' }).ok);
  // Second BLAST blocked
  assert.strictEqual(e.dispatch(P[0], { type: 'play_card', card_uid: b2.uid, target_id: P[1] }).ok, false);
  // Equipping Pulse SMG overrides limit
  const smg = mk('card.pulse_smg');
  e.player(P[0]).hand.push(smg);
  assert.ok(e.dispatch(P[0], { type: 'play_card', card_uid: smg.uid }).ok);
  assert.ok(e.dispatch(P[0], { type: 'play_card', card_uid: b2.uid, target_id: P[1] }).ok);
  assert.ok(e.dispatch(P[1], { type: 'respond', action: 'take_hit' }).ok);
  // Duplicate Holo-Decoy blocked
  assert.ok(e.dispatch(P[0], { type: 'play_card', card_uid: h1.uid }).ok);
  assert.strictEqual(e.dispatch(P[0], { type: 'play_card', card_uid: h2.uid }).ok, false);
  // Double Cryo-Lock blocked
  assert.ok(e.dispatch(P[0], { type: 'play_card', card_uid: cryo.uid, target_id: P[2] }).ok);
  const cryo2 = mk('card.cryo_lock');
  e.player(P[0]).hand.push(cryo2);
  assert.strictEqual(e.dispatch(P[0], { type: 'play_card', card_uid: cryo2.uid, target_id: P[2] }).ok, false);

  // Cryo-Lock Command Override on Marshal
  e.s.turn.active_id = P[1];
  const cryo3 = mk('card.cryo_lock');
  e.player(P[1]).hand.push(cryo3);
  assert.match(e.dispatch(P[1], { type: 'play_card', card_uid: cryo3.uid, target_id: P[0] }).out, /Marshal/i);
  // Kidd unlimited BLAST at full weapon range (Rail-Sniper range 5)
  const rail = mk('card.rail_sniper');
  const kb1 = mk('card.blast');
  const kb2 = mk('card.blast');
  e.player(P[1]).hand.push(rail, kb1, kb2);
  assert.ok(e.dispatch(P[1], { type: 'play_card', card_uid: rail.uid }).ok);
  assert.ok(e.dispatch(P[1], { type: 'play_card', card_uid: kb1.uid, target_id: P[3] }).ok);
  assert.ok(e.dispatch(P[3], { type: 'respond', action: 'take_hit' }).ok);
  assert.ok(e.dispatch(P[1], { type: 'play_card', card_uid: kb2.uid, target_id: P[3] }).ok);
  assert.ok(e.dispatch(P[3], { type: 'respond', action: 'take_hit' }).ok);
});

test('Pre-turn: Antimatter Charge before Cryo-Lock, R14 discard before Valkor, pass clockwise, Cryo thaw vs skip', () => {
  const e = customMatch([
    ['role.marshal', 'char.valkor'],
    ['role.raider', 'char.jax_vance', 3],
    ['role.raider', 'char.orin_pike'],
    ['role.ghost', 'char.echo_vale'],
  ]);
  // Give P1 both Antimatter Charge (3 dmg = lethal) and Cryo-Lock. Top card = 5 VOID (detonates).
  e.player(P[1]).in_play.push(mk('card.antimatter_charge', '2', 'channel.pulse'), mk('card.cryo_lock', '4', 'channel.pulse'));
  e.player(P[1]).hand.push(mk('card.synth_brew'));
  e.s.draw_pile.push(mk('card.dodge', '5', 'channel.void'));
  e._beginTurn(P[1]);
  // Lethal save prompt (R15: can play Synth-Brew on own turn when losing last HP)
  assert.strictEqual(e.s.pending.kind, 'lethal_save');
  // Detonated Antimatter Charge is already in discard, NOT on board / not for Valkor (R14)
  assert.ok(e.s.discard_pile.some((c) => c.def_id === 'card.antimatter_charge'));
  assert.ok(e.dispatch(P[1], { type: 'respond', action: 'accept_death' }).ok);
  assert.strictEqual(e.player(P[1]).alive, false);
  // Valkor did NOT receive the detonated Antimatter Charge (R14)
  assert.ok(!e.player(P[0]).hand.some((c) => c.def_id === 'card.antimatter_charge'));
  // Valkor DID receive the undetonated Cryo-Lock & Synth-Brew
  assert.ok(e.player(P[0]).hand.some((c) => c.def_id === 'card.cryo_lock'));
  assert.ok(e.player(P[0]).hand.some((c) => c.def_id === 'card.synth_brew'));

  // Test Cryo-Lock skip (non-PULSE) vs thaw (PULSE)
  e.player(P[2]).in_play.push(mk('card.cryo_lock'));
  e.s.draw_pile.push(mk('card.blast', '5', 'channel.circuit'));
  e._beginTurn(P[2]);
  // Skipped P2 straight to P3
  assert.strictEqual(e.s.turn.active_id, P[3]);
  assert.strictEqual(e.player(P[2]).in_play.length, 0);

  e.player(P[3]).in_play.push(mk('card.cryo_lock'));
  e.s.draw_pile.push(mk('card.synth_brew', '6', 'channel.pulse'));
  e._beginTurn(P[3]);
  assert.strictEqual(e.s.turn.active_id, P[3]);
  assert.strictEqual(e.s.turn.stage, 'phase2');
});

test('Brutus 2-dodge rule, partial dodge rejected (§14.5), R19 Turret Sweep=1, Holo R02 + Mirage stack', () => {
  const e = customMatch([
    ['role.marshal', 'char.brutus_hale'],
    ['role.raider', 'char.mirage_7'],
    ['role.raider', 'char.orin_pike'],
    ['role.ghost', 'char.jax_vance'],
  ]);
  const blast = mk('card.blast');
  const sweep = mk('card.turret_sweep');
  e.player(P[0]).hand.push(blast, sweep);
  e.player(P[1]).in_play.push(mk('card.holo_decoy'));
  const d1 = mk('card.dodge');
  const d2 = mk('card.dodge');
  e.player(P[1]).hand.push(d1, d2);

  assert.ok(e.dispatch(P[0], { type: 'play_card', card_uid: blast.uid, target_id: P[1] }).ok);
  assert.strictEqual(e.s.pending.required_dodge, 2);
  // Partial 1 dodge rejected (§14.5)
  assert.strictEqual(e.dispatch(P[1], { type: 'respond', action: 'play_dodge', card_uids: [d1.uid] }).ok, false);
  // Holo-Decoy scan succeeds (PULSE)
  e.s.draw_pile.push(mk('card.synth_brew', '6', 'channel.pulse'));
  assert.ok(e.dispatch(P[1], { type: 'respond', action: 'use_holo_card' }).ok);
  assert.strictEqual(e.s.pending.required_dodge, 1);
  assert.strictEqual(e.s.pending.can_holo_card, false); // R02: cannot scan twice!
  assert.strictEqual(e.s.pending.can_mirage, true); // Mirage-7 stacks!
  // Mirage-7 scan succeeds (PULSE) -> cancelled!
  e.s.draw_pile.push(mk('card.cantina_round', '5', 'channel.pulse'));
  assert.ok(e.dispatch(P[1], { type: 'respond', action: 'use_mirage' }).ok);
  assert.strictEqual(e.s.pending, null);
  assert.strictEqual(e.player(P[1]).hp, 4);

  // R03 + R19: Turret Sweep playable after BLAST, only requires 1 dodge even from Brutus!
  assert.ok(e.dispatch(P[0], { type: 'play_card', card_uid: sweep.uid }).ok);
  assert.strictEqual(e.s.pending.player_id, P[1]);
  assert.strictEqual(e.s.pending.required_dodge, 1);
});

test('R17 Jax/Kael wait for survival, R24 Jax draws 3 on Antimatter, R21/R23 Quickdraw initiator attribution', () => {
  const e = customMatch([
    ['role.marshal', 'char.jax_vance'],
    ['role.raider', 'char.kael_solis', 3],
    ['role.raider', 'char.orin_pike', 1],
    ['role.ghost', 'char.echo_vale'],
  ]);
  // Jax at 2 HP takes 3-dmg Antimatter, drinks 2 Synth-Brews -> survives -> draws 3 (R17, R24)
  e.player(P[0]).hp = 2;
  e.player(P[0]).in_play.push(mk('card.antimatter_charge'));
  e.player(P[0]).hand.push(mk('card.synth_brew'), mk('card.synth_brew'));
  e.s.draw_pile.push(mk('card.dodge', '4', 'channel.void'));
  const beforeHand = e.player(P[0]).hand.length;
  e._beginTurn(P[0]);
  assert.strictEqual(e.s.pending.kind, 'lethal_save');
  // Has NOT drawn yet (R17)
  assert.strictEqual(e.player(P[0]).hand.length, beforeHand);
  assert.ok(e.dispatch(P[0], { type: 'respond', action: 'use_synth_brew', card_uid: e.player(P[0]).hand[0].uid }).ok);
  assert.strictEqual(e.s.pending.kind, 'lethal_save'); // still at 0 HP
  assert.ok(e.dispatch(P[0], { type: 'respond', action: 'use_synth_brew', card_uid: e.player(P[0]).hand[0].uid }).ok);
  assert.strictEqual(e.player(P[0]).hp, 1);
  // Drew 3 from surviving Antimatter (R24) + 2 from Phase 1 Draw Phase = 5
  assert.strictEqual(e.player(P[0]).hand.length, 5);

  // R21 & R23: Raider (P1, Kael, 1 HP) initiates Quickdraw against P0 and loses:
  // - Kael does NOT steal from P0 (R21)
  // - Nobody draws 3-card Raider bounty (R23)
  e.s.turn = { active_id: P[1], stage: 'phase2', turn_number: 2 };
  e.player(P[1]).hp = 1;
  const qd = mk('card.quickdraw');
  e.player(P[1]).hand.push(qd);
  e.player(P[0]).hand.push(mk('card.blast'));
  const p0HandBefore = e.player(P[0]).hand.length;
  assert.ok(e.dispatch(P[1], { type: 'play_card', card_uid: qd.uid, target_id: P[0] }).ok);
  assert.ok(e.dispatch(P[0], { type: 'respond', action: 'discard_blast', card_uid: e.player(P[0]).hand[e.player(P[0]).hand.length - 1].uid }).ok);
  assert.ok(e.dispatch(P[1], { type: 'respond', action: 'take_hit' }).ok);
  assert.strictEqual(e.player(P[1]).alive, false);
  // P0 used 1 BLAST and got NO 3-card bounty (R23)
  assert.strictEqual(e.player(P[0]).hand.length, p0HandBefore - 1);
});

test('R18 Valkor Marshal spacing Agent collects FIRST then purges ALL; R07 discard order', () => {
  const e = customMatch([
    ['role.marshal', 'char.valkor'],
    ['role.agent', 'char.orin_pike', 1],
    ['role.raider', 'char.jax_vance'],
    ['role.ghost', 'char.echo_vale'],
  ]);
  const blast = mk('card.blast');
  e.player(P[0]).hand.push(blast, mk('card.dodge'));
  e.player(P[0]).in_play.push(mk('card.grav_bike'));
  e.player(P[1]).hand.push(mk('card.cargo_shuttle'));
  e.player(P[1]).in_play.push(mk('card.cyber_optic'));
  assert.ok(e.dispatch(P[0], { type: 'play_card', card_uid: blast.uid, target_id: P[1] }).ok);
  assert.ok(e.dispatch(P[1], { type: 'respond', action: 'take_hit' }).ok);
  // Marshal collected Agent's cards FIRST, then purged EVERYTHING including collected cards (R18)
  assert.strictEqual(e.player(P[0]).hand.length, 0);
  assert.strictEqual(e.player(P[0]).in_play.length, 0);
  assert.ok(e.s.discard_pile.some((c) => c.def_id === 'card.cyber_optic'));
  assert.ok(e.s.discard_pile.some((c) => c.def_id === 'card.cargo_shuttle'));

  // R07 spaced discard order when no Valkor
  const e2 = customMatch([
    ['role.marshal', 'char.jax_vance'],
    ['role.raider', 'char.orin_pike', 1],
    ['role.raider', 'char.kidd_zero'],
    ['role.ghost', 'char.echo_vale'],
  ]);
  const b = mk('card.blast');
  const c1 = mk('card.dodge');
  const c2 = mk('card.cargo_shuttle');
  e2.player(P[0]).hand.push(b);
  e2.player(P[1]).hand.push(c1, c2);
  assert.ok(e2.dispatch(P[0], { type: 'play_card', card_uid: b.uid, target_id: P[1] }).ok);
  assert.ok(e2.dispatch(P[1], { type: 'respond', action: 'take_hit' }).ok);
  assert.strictEqual(e2.s.pending.kind, 'spaced_discard_order');
  assert.ok(e2.dispatch(P[1], { type: 'respond', card_uids: [c2.uid, c1.uid] }).ok);
  // Last card in discard order (c1) is on top of discard pile
  assert.strictEqual(e2.s.discard_pile[e2.s.discard_pile.length - 1].uid, b.uid);
  assert.strictEqual(e2.s.discard_pile[e2.s.discard_pile.length - 2].uid, c1.uid);
});

test('R25/R09/R26 2-player Last-Call Lockdown & §14.1 immediate Turret Sweep cutoff', () => {
  const e = customMatch([
    ['role.marshal', 'char.doc_mercer', 2],
    ['role.raider', 'char.orin_pike', 1],
    ['role.ghost', 'char.jax_vance', 1],
    ['role.agent', 'char.echo_vale', 1],
  ]);
  e.player(P[3]).alive = false; // 3 alive now
  // P1 has Synth-Brew, P2 has Synth-Brew. Turret Sweep kills P1 -> drops alive to 2 -> P2 CANNOT use Synth-Brew!
  const sweep = mk('card.turret_sweep');
  e.player(P[0]).hand.push(sweep);
  e.player(P[2]).hand.push(mk('card.synth_brew'));
  assert.ok(e.dispatch(P[0], { type: 'play_card', card_uid: sweep.uid }).ok);
  assert.ok(e.dispatch(P[1], { type: 'respond', action: 'take_hit' }).ok);
  assert.strictEqual(e.aliveCount(), 2);
  // P2 takes hit -> NO lethal_save offered because Last-Call Lockdown disabled Synth-Brew!
  assert.ok(e.dispatch(P[2], { type: 'respond', action: 'take_hit' }).ok);
  assert.strictEqual(e.s.phase, 'finished');
  assert.strictEqual(e.s.winner.faction, 'law');

  // At 2p, Doc Mercer CAN heal (R26) and Cantina Round works (R09); Synth-Brew on turn is legal for no effect (R25)
  const e2 = customMatch([
    ['role.marshal', 'char.doc_mercer', 3],
    ['role.ghost', 'char.jax_vance', 3],
  ]);
  e2.player(P[0]).hp = 2;
  const br = mk('card.synth_brew');
  const cr = mk('card.cantina_round');
  const d1 = mk('card.dodge');
  const d2 = mk('card.dodge');
  e2.player(P[0]).hand.push(br, cr, d1, d2);
  assert.ok(e2.dispatch(P[0], { type: 'play_card', card_uid: br.uid }).ok);
  assert.strictEqual(e2.player(P[0]).hp, 2); // no effect at 2p (R25)
  assert.ok(e2.dispatch(P[0], { type: 'doc_heal', card_uids: [d1.uid, d2.uid] }).ok);
  assert.strictEqual(e2.player(P[0]).hp, 3);
  // Full HP Doc heal disallowed (§14.5)
  const d3 = mk('card.dodge');
  const d4 = mk('card.dodge');
  e2.player(P[0]).hand.push(d3, d4);
  assert.strictEqual(e2.dispatch(P[0], { type: 'doc_heal', card_uids: [d3.uid, d4.uid] }).ok, false);
  // Cantina Round heals P1 at 2p (R09)
  e2.player(P[1]).hp = 1;
  assert.ok(e2.dispatch(P[0], { type: 'play_card', card_uid: cr.uid }).ok);
  assert.strictEqual(e2.player(P[1]).hp, 2);
});

test('Echo R22 deferred draw, Vex R20 Quickdraw dodge-as-blast, Ace §14.3 1-card reshuffle', () => {
  // Echo R22
  const e = customMatch([
    ['role.marshal', 'char.echo_vale'],
    ['role.raider', 'char.vex_korr'],
    ['role.raider', 'char.orin_pike'],
    ['role.ghost', 'char.jax_vance'],
  ]);
  const qd = mk('card.quickdraw');
  e.player(P[0]).hand.push(qd);
  e.player(P[1]).hand.push(mk('card.dodge')); // Vex uses DODGE! as BLAST! (R20)
  assert.ok(e.dispatch(P[0], { type: 'play_card', card_uid: qd.uid, target_id: P[1] }).ok);
  // Mid-Quickdraw: Echo has NOT drawn yet (R22)
  assert.strictEqual(e.player(P[0]).hand.length, 0);
  assert.ok(e.dispatch(P[1], { type: 'respond', action: 'discard_blast', card_uid: e.player(P[1]).hand[0].uid }).ok);
  assert.ok(e.dispatch(P[0], { type: 'respond', action: 'take_hit' }).ok);
  // Now Quickdraw ended: Echo drew 1!
  assert.strictEqual(e.player(P[0]).hand.length, 1);

  // Ace §14.3: 1 card left in draw pile while reshuffling discard pile (tested via Holo-Decoy defense)
  const e2 = customMatch([
    ['role.marshal', 'char.jax_vance'],
    ['role.raider', 'char.ace_bellamy'],
    ['role.raider', 'char.orin_pike'],
    ['role.ghost', 'char.echo_vale'],
  ]);
  const onlyDraw = mk('card.synth_brew', '6', 'channel.pulse');
  const onlyDiscard = mk('card.dodge', '3', 'channel.void');
  e2.s.draw_pile = [onlyDraw];
  e2.s.discard_pile = [onlyDiscard];
  e2.player(P[1]).in_play.push(mk('card.holo_decoy'));
  e2.player(P[3]).hand.push(mk('card.blast')); // keep Echo non-empty so Stage 6 doesn't draw discard
  const ab = mk('card.blast');
  e2.player(P[0]).hand.push(ab);
  assert.ok(e2.dispatch(P[0], { type: 'play_card', card_uid: ab.uid, target_id: P[1] }).ok);
  assert.ok(e2.dispatch(P[1], { type: 'respond', action: 'use_holo_card' }).ok);
  assert.strictEqual(e2.s.pending.kind, 'ace_scan_choice');
  assert.strictEqual(e2.s.pending.cards.length, 2);
  // Choose card 0 (PULSE = dodged), place card 1 (onlyDiscard) on top of Discard Pile
  assert.ok(e2.dispatch(P[1], { type: 'respond', chosen_index: 0, top_discard_index: 1 }).ok);
  // Resolving BLAST entered discard after scan: [onlyDraw, onlyDiscard, ab]
  assert.strictEqual(e2.s.discard_pile[e2.s.discard_pile.length - 1].uid, ab.uid);
  assert.strictEqual(e2.s.discard_pile[e2.s.discard_pile.length - 2].uid, onlyDiscard.uid);
  assert.strictEqual(e2.s.discard_pile[e2.s.discard_pile.length - 3].uid, onlyDraw.uid);
  assert.strictEqual(e2.player(P[1]).hp, 4);
});

test('Resolving slot prevents redrawing self (§14.6) & win conditions (Ghost vs Raiders)', () => {
  const e = customMatch([
    ['role.marshal', 'char.jax_vance'],
    ['role.raider', 'char.orin_pike'],
    ['role.ghost', 'char.echo_vale'],
    ['role.agent', 'char.kidd_zero'],
  ]);
  const haul = mk('card.smugglers_haul');
  e.s.draw_pile = [mk('card.blast'), mk('card.dodge')];
  e.s.discard_pile = [];
  e.player(P[2]).hand.push(mk('card.dodge')); // keep Echo non-empty so Stage 6 doesn't redraw haul
  e.player(P[0]).hand.push(haul);
  assert.ok(e.dispatch(P[0], { type: 'play_card', card_uid: haul.uid }).ok);
  // Drew only the 2 real cards, NOT haul itself (§14.6)
  assert.strictEqual(e.player(P[0]).hand.length, 2);
  assert.strictEqual(e.s.discard_pile[e.s.discard_pile.length - 1].uid, haul.uid);

  // Ghost wins ONLY when Marshal is spaced and Ghost is sole survivor
  const eG = customMatch([
    ['role.marshal', 'char.jax_vance', 1],
    ['role.ghost', 'char.orin_pike', 3],
    ['role.raider', 'char.kidd_zero', 1],
    ['role.agent', 'char.echo_vale', 1],
  ], 1);
  eG.player(P[2]).alive = false;
  eG.player(P[3]).alive = false;
  const gb = mk('card.blast');
  eG.player(P[1]).hand.push(gb);
  assert.ok(eG.dispatch(P[1], { type: 'play_card', card_uid: gb.uid, target_id: P[0] }).ok);
  assert.ok(eG.dispatch(P[0], { type: 'respond', action: 'take_hit' }).ok);
  assert.strictEqual(eG.s.winner.faction, 'ghost');

  // Raiders win even if ALL Raiders are already spaced when Marshal dies with Agent+Ghost alive!
  const eR = customMatch([
    ['role.marshal', 'char.jax_vance', 1],
    ['role.ghost', 'char.orin_pike', 3],
    ['role.raider', 'char.kidd_zero', 1],
    ['role.agent', 'char.echo_vale', 1],
  ], 1);
  eR.player(P[2]).alive = false;
  const rb = mk('card.blast');
  eR.player(P[1]).hand.push(rb);
  assert.ok(eR.dispatch(P[1], { type: 'play_card', card_uid: rb.uid, target_id: P[0] }).ok);
  assert.ok(eR.dispatch(P[0], { type: 'respond', action: 'take_hit' }).ok);
  assert.strictEqual(eR.s.winner.faction, 'raiders');
});

test('disconnect does not end match; only host end_game ends active match', () => {
  // Presence timeout via tick() marks guest offline without ending the match; guest can reconnect
  const e1 = setupStarted(4, { presence_timeout_ms: 1000 });
  const t0 = Date.now();
  e1.s.players.forEach((p) => (p.last_seen = t0));
  assert.strictEqual(e1.tick(t0 + 500), false);
  assert.strictEqual(e1.tick(t0 + 1500), true);
  assert.strictEqual(e1.s.phase, 'playing');
  assert.strictEqual(e1.player(P[1]).connected, false);
  assert.ok(e1.dispatch(P[1], { type: 'ping' }, t0 + 1600).ok);
  assert.strictEqual(e1.player(P[1]).connected, true);

  // Guest leave mid-match keeps match playing and preserves seat offline for reconnect
  assert.ok(e1.dispatch(P[1], { type: 'leave' }).ok);
  assert.strictEqual(e1.s.phase, 'playing');
  assert.strictEqual(e1.player(P[1]).connected, false);
  assert.strictEqual(e1.s.players.length, 4);
  assert.ok(e1.dispatch(P[1], { type: 'join', player_id: P[1], display_name: NAMES[1] }).ok);
  assert.strictEqual(e1.player(P[1]).connected, true);

  // Mid-match kick_player is rejected
  const kickRes = e1.dispatch(P[0], { type: 'kick_player', target_id: P[2] });
  assert.strictEqual(kickRes.ok, false);
  assert.match(kickRes.out, /End the match first/i);

  // Guest calling end_game is rejected
  const guestEnd = e1.dispatch(P[1], { type: 'end_game' });
  assert.strictEqual(guestEnd.ok, false);
  assert.match(guestEnd.out, /Only the host/i);

  // Host calling end_game ends match, reveals all roles, and allows back_to_lobby
  assert.ok(e1.dispatch(P[0], { type: 'end_game' }).ok);
  assert.strictEqual(e1.s.phase, 'aborted');
  assert.strictEqual(e1.s.abort_reason.cause, 'host_ended');
  assert.ok(e1.s.players.every((p) => p.role_revealed));
  assert.ok(e1.s.final_roster.every((r) => !r.dropped));
  assert.ok(e1.dispatch(P[0], { type: 'back_to_lobby' }).ok);
  assert.strictEqual(e1.s.phase, 'lobby');

  // Host refresh (importState) keeps match playing and lets guests reconnect via ping
  const e2 = setupStarted(4, { presence_timeout_ms: 2000 });
  const restored = BlastEngine.importState(e2.exportState(), { presence_timeout_ms: 2000 });
  assert.strictEqual(restored.player(P[1]).connected, false);
  assert.strictEqual(restored.tick(Date.now() + 200), false);
  assert.strictEqual(restored.s.phase, 'playing');
  assert.ok(restored.dispatch(P[1], { type: 'ping' }).ok);
  assert.strictEqual(restored.player(P[1]).connected, true);
});

test('strict privacy: hidden roles, hands, draw pile, and Orin cards never leak', () => {
  const e = customMatch([
    ['role.marshal', 'char.orin_pike'],
    ['role.raider', 'char.jax_vance'],
    ['role.raider', 'char.kidd_zero'],
    ['role.ghost', 'char.echo_vale'],
  ]);
  e.player(P[1]).hand.push(mk('card.rail_sniper', '8', 'channel.void'));
  e.s.pending = { kind: 'orin_phase1', player_id: P[0], cards: [mk('card.gauss_rifle'), mk('card.ion_carbine'), mk('card.blast')] };

  const vOther = e.viewForPlayer(P[2]);
  const vSpec = e.viewForSpectator();
  const sOther = JSON.stringify(vOther);
  const sSpec = JSON.stringify(vSpec);

  assert.strictEqual(vOther.my_role, 'role.raider');
  assert.strictEqual(vOther.players.find((p) => p.id === P[2]).role, null);
  assert.strictEqual(vOther.players.find((p) => p.id === P[2]).role_revealed, false);
  assert.strictEqual(vOther.players.find((p) => p.id === P[1]).role, null);
  assert.strictEqual(vOther.players.find((p) => p.id === P[3]).role, null);
  assert.strictEqual(vOther.players.find((p) => p.id === P[0]).role, 'role.marshal');
  assert.strictEqual(vOther.players.find((p) => p.id === P[0]).role_revealed, true);
  assert.strictEqual(vOther.pending.cards, undefined);
  assert.ok(!sOther.includes('card.rail_sniper'));
  assert.ok(!sOther.includes('card.gauss_rifle'));
  assert.ok(!sSpec.includes('card.rail_sniper'));
  assert.ok(!sSpec.includes('card.gauss_rifle'));
  assert.strictEqual(vSpec.players.find((p) => p.id === P[1]).role, null);
  // Owner sees own Orin cards
  assert.strictEqual(e.viewForPlayer(P[0]).pending.cards.length, 3);
  // After host ends game, all roles are revealed in players[]
  assert.ok(e.dispatch(P[0], { type: 'end_game' }).ok);
  assert.ok(e.viewForPlayer(P[2]).players.every((p) => p.role !== null && p.role_revealed === true));
});
