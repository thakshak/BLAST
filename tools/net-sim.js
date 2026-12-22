'use strict';
// Offline multi-client MQTT integration test:
// Spins up local aedes WS broker, runs Host (BlastEngine) + 3 Guests + 1 Spectator over real MQTT,
// verifies zero wire privacy leaks, host refresh restore without false abort, and drop-ends-game.
const assert = require('assert');
const mqtt = require('mqtt');
const { startBroker } = require('./dev-broker');
const { BlastEngine } = require('../docs/engine');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const TOPIC = 'blastgame';
const ROOM = 'T9K2';

async function connectClient(url, id) {
  return new Promise((resolve, reject) => {
    const c = mqtt.connect(url, { clientId: id, clean: true });
    c.once('connect', () => resolve(c));
    c.once('error', reject);
  });
}

(async () => {
  const broker = await startBroker(0);
  const url = `ws://localhost:${broker.port}`;
  const clients = [];

  try {
    const hostMqtt = await connectClient(url, 'sim_host');
    clients.push(hostMqtt);
    const hostId = 'p_host01';
    let engine = new BlastEngine(ROOM, { presence_timeout_ms: 4000 });
    engine.dispatch(hostId, { type: 'join', player_id: hostId, display_name: 'Host' });

    const broadcastAll = () => {
      for (const pid of engine.playerIds()) {
        if (pid === hostId) continue;
        const view = engine.viewForPlayer(pid);
        if (view) hostMqtt.publish(`${TOPIC}/${ROOM}/to/${pid}`, JSON.stringify({ type: 'state', view }), { qos: 1 });
      }
      hostMqtt.publish(`${TOPIC}/${ROOM}/spectator`, JSON.stringify({ type: 'state', view: engine.viewForSpectator() }), { qos: 1 });
    };

    hostMqtt.subscribe(`${TOPIC}/${ROOM}/host`, { qos: 1 });
    hostMqtt.on('message', (_t, payload) => {
      const msg = JSON.parse(payload.toString());
      if (msg.type === 'join') {
        const res = engine.dispatch(msg.player_id, msg);
        if (res.ok) broadcastAll();
      } else if (msg.type === 'sync_request') {
        if (msg.spectator) {
          hostMqtt.publish(`${TOPIC}/${ROOM}/spectator`, JSON.stringify({ type: 'state', view: engine.viewForSpectator() }), { qos: 1 });
        } else if (msg.from) {
          const pres = engine.dispatch(msg.from, { type: 'ping' });
          if (pres.ok && pres.changed) return broadcastAll();
          const view = engine.viewForPlayer(msg.from);
          if (view) hostMqtt.publish(`${TOPIC}/${ROOM}/to/${msg.from}`, JSON.stringify({ type: 'state', view }), { qos: 1 });
        }
      } else if (msg.from) {
        const res = engine.dispatch(msg.from, msg);
        if (res.ok && res.changed) broadcastAll();
      }
    });

    // Connect 3 guests + 1 spectator
    const guests = [];
    for (let i = 1; i <= 3; i++) {
      const pid = `p_gst0${i}`;
      const c = await connectClient(url, `sim_g${i}`);
      clients.push(c);
      const state = { view: null, rawMsgs: [] };
      c.subscribe([`${TOPIC}/${ROOM}/to/${pid}`, `${TOPIC}/${ROOM}/heartbeat`], { qos: 1 });
      c.on('message', (topic, payload) => {
        const str = payload.toString();
        const msg = JSON.parse(str);
        if (topic.endsWith('/heartbeat')) {
          if (!state.view || msg.version !== state.view.state_version) {
            c.publish(`${TOPIC}/${ROOM}/host`, JSON.stringify({ type: 'sync_request', from: pid }), { qos: 0 });
          }
          return;
        }
        state.rawMsgs.push(msg);
        if (msg.type === 'state') state.view = msg.view;
      });
      guests.push({ pid, c, state });
    }

    const specMqtt = await connectClient(url, 'sim_spec');
    clients.push(specMqtt);
    const spec = { view: null };
    specMqtt.subscribe(`${TOPIC}/${ROOM}/spectator`, { qos: 1 });
    specMqtt.on('message', (_t, payload) => {
      const msg = JSON.parse(payload.toString());
      if (msg.type === 'state') spec.view = msg.view;
    });

    // Guests join
    for (let i = 0; i < guests.length; i++) {
      guests[i].c.publish(
        `${TOPIC}/${ROOM}/host`,
        JSON.stringify({ type: 'join', player_id: guests[i].pid, display_name: `Guest${i + 1}` }),
        { qos: 1 }
      );
    }
    specMqtt.publish(`${TOPIC}/${ROOM}/host`, JSON.stringify({ type: 'sync_request', spectator: true }), { qos: 0 });
    await wait(350);
    assert.strictEqual(engine.playerIds().length, 4, 'all 4 players docked');
    assert.ok(guests.every((g) => g.state.view && g.state.view.players.length === 4), 'all guests synced');
    assert.ok(spec.view && spec.view.spectator === true, 'spectator synced');

    // Host starts game
    const startRes = engine.dispatch(hostId, { type: 'start_game', shuffle_seats: false });
    assert.ok(startRes.ok, startRes.out);
    broadcastAll();
    await wait(300);

    // Check wire privacy: no guest sees another player's private hand card UIDs or hidden non-Marshal role
    for (const g of guests) {
      assert.strictEqual(g.state.view.phase, 'playing');
      const otherHands = engine.s.players
        .filter((p) => p.id !== g.pid)
        .flatMap((p) => p.hand.map((c) => c.uid));
      const wire = JSON.stringify(g.state.view);
      for (const uid of otherHands) {
        assert.ok(!wire.includes(`"${uid}"`), `wire leaked card ${uid} to ${g.pid}`);
      }
      assert.ok(g.state.view.my_role, 'guest receives own private my_role');
      for (const p of g.state.view.players) {
        if (!p.role_revealed) {
          assert.strictEqual(p.role, null, `wire leaked unrevealed role of ${p.id} to ${g.pid}`);
        }
      }
    }
    assert.strictEqual(spec.view.hand.length, 0, 'spectator has no hand');
    for (const p of spec.view.players) {
      if (!p.role_revealed) assert.strictEqual(p.role, null, 'spectator sees no hidden role');
    }

    // Host refresh restore simulation: importState + heartbeat -> guests resync without aborting!
    const snap = engine.exportState();
    engine = BlastEngine.importState(snap, { presence_timeout_ms: 4000 });
    assert.strictEqual(engine.tick(Date.now() + 200), false, 'must not abort right after host refresh');
    hostMqtt.publish(`${TOPIC}/${ROOM}/heartbeat`, JSON.stringify({ type: 'heartbeat', version: engine.s.version }), { qos: 0 });
    await wait(350);
    assert.strictEqual(engine.s.phase, 'playing', 'match still alive after host refresh');
    assert.ok(guests.every((g) => g.state.view.state_version === engine.s.version), 'guests resynced via heartbeat');

    // Guest 1 times out -> marked offline, match MUST stay playing!
    engine.player(guests[0].pid).last_seen = Date.now() - 10000;
    assert.strictEqual(engine.tick(Date.now()), true, 'timeout marks guest offline');
    assert.strictEqual(engine.s.phase, 'playing', 'match keeps running after disconnect');
    assert.strictEqual(engine.player(guests[0].pid).connected, false, 'guest marked offline');
    broadcastAll();
    await wait(250);
    assert.strictEqual(guests[1].state.view.phase, 'playing', 'remaining guest still playing');
    assert.strictEqual(guests[1].state.view.players.find((p) => p.id === guests[0].pid).connected, false);

    // Guest 1 reconnects seamlessly via sync_request/ping
    guests[0].c.publish(`${TOPIC}/${ROOM}/host`, JSON.stringify({ type: 'sync_request', from: guests[0].pid }), { qos: 0 });
    await wait(300);
    assert.strictEqual(engine.player(guests[0].pid).connected, true, 'guest reconnected');

    // Guest cannot end the match early
    guests[0].c.publish(`${TOPIC}/${ROOM}/host`, JSON.stringify({ from: guests[0].pid, type: 'end_game' }), { qos: 1 });
    await wait(250);
    assert.strictEqual(engine.s.phase, 'playing', 'guest end_game rejected');

    // Only the host calling end_game ends the match and reveals all roles
    const endRes = engine.dispatch(hostId, { type: 'end_game' });
    assert.ok(endRes.ok, endRes.out);
    broadcastAll();
    await wait(350);
    assert.strictEqual(engine.s.phase, 'aborted', 'match ended by host');
    assert.strictEqual(engine.s.abort_reason.cause, 'host_ended');
    assert.strictEqual(guests[1].state.view.phase, 'aborted', 'remaining guest notified');
    assert.strictEqual(guests[2].state.view.phase, 'aborted', 'remaining guest notified');
    assert.strictEqual(spec.view.phase, 'aborted', 'spectator notified');
    assert.ok(guests[1].state.view.players.every((p) => p.role !== null), 'all roles revealed');

    console.log('net-sim OK: 4 players + spectator synced over MQTT, zero wire leaks, disconnect kept match alive, host end_game ended match');
  } finally {
    for (const c of clients) c.end(true);
    broker.close();
  }
})().catch((err) => {
  console.error('NET-SIM FAILED:', err);
  process.exit(1);
});
