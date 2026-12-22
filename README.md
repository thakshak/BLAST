# BLAST! — Showdown on Ring-9

A serverless multiplayer neon space-western card game for **4–7 human players** aboard Ring-9.
It uses the same networking design as [thakshak/BINGO](https://github.com/thakshak/BINGO): the **host's browser is the game server**, and everyone else connects over **MQTT over WSS** (or `BroadcastChannel` for tabs in the same browser). There is no backend to deploy.

See [BLAST_GAME_SPEC.md](./BLAST_GAME_SPEC.md) for the complete 103-card rules specification.

## How to play
1. Open the game, enter your callsign, and click **Create Table**. Share the 4-character code or invite link.
2. Once **4–7 human players** are docked and online, the host chooses a deck variant (`Standard 80`, `Beginner Protocol 69`, or `Beginner Classic 67`), optionally enables **Multi-Match Carry-Over**, and clicks **Launch Showdown**.
3. Anyone can open the **Watch link** as a spectator (card-less view with hidden roles masked).
4. Turns proceed clockwise starting with the revealed **Sector Marshal**.
5. **Disconnect rule:** Disconnected players stay seated as offline and can reconnect anytime without ending the game. Only the host can end an active match early via **End Match** (or by closing the host table).
6. Refreshing a tab (including the host's tab) restores your seat and state automatically without aborting the match.

## Local development
```bash
npm install
npm test            # rules engine unit tests (node:test)
npm run test:net    # offline 4-player + spectator MQTT integration test
npm run serve       # serves ./docs on http://localhost:8080
npm run broker      # optional local MQTT broker on ws://localhost:8884
```

- **Same-browser testing:** Open 4 tabs to `http://localhost:8080/` and join the same table code — tabs communicate instantaneously over `BroadcastChannel` with no network required.
- **Local MQTT broker:** Start `npm run broker` and open `http://localhost:8080/?broker=ws://localhost:8884`.
- **Browser E2E check:** With Playwright and Chrome installed:
  ```bash
  npm i --no-save playwright
  CHROME="/path/to/chrome" node tools/e2e.js
  ```

## Deploy (GitHub Pages)
The entire app (including deduplicated images and audio in `docs/assets/`) is self-contained inside `docs/` with no build step. Push to `main` and configure **Settings → Pages → Deploy from a branch → `main` / `/docs`**.

## Architecture
| Piece | File | Role |
|---|---|---|
| Rules engine | `docs/engine.js` | Pure deterministic 103-card rules, serializable resolution stack, 6-stage damage pipeline, privacy-filtered views (runs in browser & Node) |
| Networking | `docs/net.js` | Host-authoritative MQTT-over-WSS (`wss://broker.emqx.io:8084/mqtt`) + `BroadcastChannel`, snapshot restore, 5s heartbeats/pings, per-tab ID lock |
| UI & Audio | `docs/index.html`, `docs/styles.css`, `docs/app.js` | Neon orbital Ring-9 docking bays, SVG targeting arcs, GPU-composited 16-frame WebP sprite strips, looping lobby/standoff BGM |
| Dev tools | `tools/` | Static server (WebP MIME sniff + MP3 Range requests), local `aedes` broker, MQTT integration sim, Playwright E2E |

> **Fair play note:** Because the host's browser is the server, it holds the deck and hidden roles in memory; a technical host could inspect them in dev tools. That is fine for friendly human tables. If the host closes their tab permanently, the table ends.
