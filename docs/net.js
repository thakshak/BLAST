/* Serverless host-authoritative networking for BLAST! — Showdown on Ring-9.
 * Mirrors thakshak/BINGO:
 *   - Host's browser owns BlastEngine and saves localStorage snapshots for refresh recovery.
 *   - Guests & spectators talk over MQTT-over-WSS (public EMQX broker or ?broker= override)
 *     or BroadcastChannel for same-browser tabs.
 *   - Private per-player views are sent ONLY to blastgame/<ROOM>/to/<PLAYER_ID>.
 *   - Does NOT auto-send `leave` on pagehide so F5 refresh rejoins seamlessly.
 */
(function (root) {
  "use strict";

  const { BlastEngine } = root.BlastEngine;

  const DEFAULT_BROKER = "wss://broker.emqx.io:8084/mqtt";
  const TOPIC_ROOT = "blastgame";
  const ID_LOCK_KEY = "blast_player_id_lock";
  const ID_LOCK_STALE_MS = 6000;

  function newPlayerId() {
    return "p_" + Math.random().toString(36).slice(2, 10);
  }

  function generateRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const arr = new Uint8Array(4);
    crypto.getRandomValues(arr);
    return Array.from(arr, (b) => chars[b % chars.length]).join("");
  }

  class BlastNet {
    constructor(callbacks = {}) {
      this.cb = callbacks;
      this.params = new URLSearchParams(window.location.search);
      const rawRoom = (this.params.get("room") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      this.initialRoom = rawRoom.length === 4 ? rawRoom : "";
      this.initialSpectator = this.params.get("spectator") === "1";
      this.brokerUrl = this.params.get("broker") || DEFAULT_BROKER;

      this.tabId = Math.random().toString(36).slice(2);
      this.playerId = this._initPlayerId();
      this.displayName = this.params.get("name") || localStorage.getItem("blast_name") || "";

      this.roomCode = "";
      this.isHostNode = false;
      this.isSpectator = false;
      this.hostTransport = null; // "bc" | "mqtt"
      this.engine = null;
      this.currentView = null;
      this.mqttClient = null;
      this.bc = null;
      this.guestTransports = new Map();

      this.guestJoinTimer = null;
      this.heartbeatTimer = null;
      this.guestSyncTimer = null;
      this.hostTickTimer = null;
      this.pingTimer = null;
      this.lastSyncAt = 0;

      this._bindGlobalEvents();
    }

    _initPlayerId() {
      let pid = sessionStorage.getItem("blast_tab_player_id");
      if (!pid) {
        let saved = localStorage.getItem("blast_player_id");
        if (!saved) {
          saved = newPlayerId();
          localStorage.setItem("blast_player_id", saved);
        }
        let lock = null;
        try {
          lock = JSON.parse(localStorage.getItem(ID_LOCK_KEY) || "null");
        } catch {
          lock = null;
        }
        const lockedByOther = lock && lock.id === saved && Date.now() - lock.at < ID_LOCK_STALE_MS;
        pid = lockedByOther ? newPlayerId() : saved;
        sessionStorage.setItem("blast_tab_player_id", pid);
      }
      const claim = () => {
        if (this.playerId !== localStorage.getItem("blast_player_id")) return;
        let lock = null;
        try {
          lock = JSON.parse(localStorage.getItem(ID_LOCK_KEY) || "null");
        } catch {
          lock = null;
        }
        const free = !lock || lock.tab === this.tabId || lock.id !== this.playerId || Date.now() - lock.at >= ID_LOCK_STALE_MS;
        if (free) {
          localStorage.setItem(ID_LOCK_KEY, JSON.stringify({ id: this.playerId, tab: this.tabId, at: Date.now() }));
        }
      };
      this.playerId = pid;
      claim();
      setInterval(claim, 2000);
      window.addEventListener("pagehide", () => {
        try {
          const lock = JSON.parse(localStorage.getItem(ID_LOCK_KEY) || "null");
          if (lock && lock.tab === this.tabId) localStorage.removeItem(ID_LOCK_KEY);
        } catch {
          /* ignore */
        }
      });
      return pid;
    }

    _bindGlobalEvents() {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") this.requestResync();
      });
      window.addEventListener("focus", () => this.requestResync());
    }

    brokerQs() {
      return this.params.get("broker") ? `&broker=${encodeURIComponent(this.params.get("broker"))}` : "";
    }

    topicHost(code) {
      return `${TOPIC_ROOT}/${code}/host`;
    }
    topicToPlayer(code, pid) {
      return `${TOPIC_ROOT}/${code}/to/${pid}`;
    }
    topicSpectator(code) {
      return `${TOPIC_ROOT}/${code}/spectator`;
    }
    topicHeartbeat(code) {
      return `${TOPIC_ROOT}/${code}/heartbeat`;
    }

    inviteUrl(extra = "") {
      return `${location.origin}${location.pathname}?room=${encodeURIComponent(this.roomCode)}${extra}`;
    }

    setName(name) {
      this.displayName = name;
      try {
        localStorage.setItem("blast_name", name);
      } catch {
        /* ignore */
      }
    }

    // ---- Host snapshot persistence ----
    saveHostSnapshot() {
      if (!this.engine || !this.isHostNode || !this.roomCode) return;
      try {
        localStorage.setItem("blast_host_room", this.roomCode);
        localStorage.setItem("blast_host_owner", this.playerId);
        localStorage.setItem("blast_host_snapshot", this.engine.exportState());
      } catch {
        /* storage full or unavailable */
      }
    }

    loadHostSnapshot(code) {
      try {
        if (localStorage.getItem("blast_host_room") === code && localStorage.getItem("blast_host_owner") === this.playerId) {
          return localStorage.getItem("blast_host_snapshot");
        }
      } catch {
        /* ignore */
      }
      return null;
    }

    clearHostSnapshot() {
      try {
        localStorage.removeItem("blast_host_room");
        localStorage.removeItem("blast_host_owner");
        localStorage.removeItem("blast_host_snapshot");
      } catch {
        /* ignore */
      }
    }

    // ---- Host side ----
    sendToGuest(pid, payload) {
      const transport = this.guestTransports.get(pid);
      if (transport === "bc" && this.bc) {
        this.bc.postMessage({ to: pid, ...payload });
      } else if (this.mqttClient && this.mqttClient.connected) {
        this.mqttClient.publish(this.topicToPlayer(this.roomCode, pid), JSON.stringify(payload), { qos: 1 });
      }
    }

    publishSpectator() {
      if (!this.engine) return;
      const msg = { type: "state", view: this.engine.viewForSpectator(), sent_at: Date.now() };
      if (this.bc) this.bc.postMessage({ to: "spectator", ...msg });
      if (this.mqttClient && this.mqttClient.connected) {
        this.mqttClient.publish(this.topicSpectator(this.roomCode), JSON.stringify(msg), { qos: 1 });
      }
    }

    broadcastAllViews() {
      if (!this.engine) return;
      this.saveHostSnapshot();
      for (const pid of this.engine.playerIds()) {
        const view = this.engine.viewForPlayer(pid);
        if (!view) continue;
        if (pid === this.playerId) {
          this._applyView(view);
        } else {
          this.sendToGuest(pid, { type: "state", view, sent_at: Date.now() });
        }
      }
      this.publishSpectator();
    }

    _handleHostCommand(senderId, cmd) {
      const before = this.engine.playerIds();
      const wasPlaying = this.engine.s.phase === "playing";
      const res = this.engine.dispatch(senderId, cmd);
      if (res.ok) {
        if (cmd.type === "kick_player" && cmd.target_id) {
          this.sendToGuest(cmd.target_id, {
            type: "kicked",
            message: wasPlaying ? "You were removed — match aborted." : "The host removed you from the table.",
          });
          this.guestTransports.delete(cmd.target_id);
        } else if (cmd.type === "leave") {
          this.sendToGuest(senderId, { type: "kicked", message: "You left the table." });
          this.guestTransports.delete(senderId);
        } else if (before.length && !this.engine.playerIds().includes(senderId) && senderId !== this.playerId) {
          this.sendToGuest(senderId, { type: "kicked", message: "You are no longer at this table." });
        }
        if (res.changed) this.broadcastAllViews();
      } else if (senderId === this.playerId) {
        this.cb.onToast?.(res.out, "bad");
      } else {
        this.sendToGuest(senderId, { type: "error", message: res.out });
      }
    }

    _handleJoin(pid, name, transport) {
      if (!pid) return;
      const res = this.engine.dispatch(pid, { type: "join", player_id: pid, display_name: name });
      if (res.ok) {
        this.guestTransports.set(pid, transport);
        this.broadcastAllViews();
      } else if (transport === "bc" && this.bc) {
        this.bc.postMessage({ to: pid, type: "error", message: res.out });
      } else if (this.mqttClient && this.mqttClient.connected) {
        this.mqttClient.publish(this.topicToPlayer(this.roomCode, pid), JSON.stringify({ type: "error", message: res.out }), { qos: 1 });
      }
    }

    _handleSyncRequest(msg) {
      if (msg.spectator) return this.publishSpectator();
      const pid = msg.from;
      if (!pid) return;
      const pres = this.engine.dispatch(pid, { type: "ping" });
      if (pres.ok && pres.changed) return this.broadcastAllViews();
      const view = this.engine.viewForPlayer(pid);
      if (view) this.sendToGuest(pid, { type: "state", view, sent_at: Date.now() });
      else this.sendToGuest(pid, { type: "kicked", message: "You are no longer at this table." });
    }

    _handleHostInbound(msg, transport) {
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "sync_request") {
        if (msg.from && transport === "mqtt") this.guestTransports.set(msg.from, transport);
        this._handleSyncRequest(msg);
      } else if (msg.type === "join") {
        this._handleJoin(msg.player_id, msg.display_name, transport);
      } else if (msg.from) {
        this.guestTransports.set(msg.from, transport);
        this._handleHostCommand(msg.from, msg);
      }
    }

    startAsHost(code = generateRoomCode(), restoreSnapshot = null) {
      this._teardownTransport();
      this.isHostNode = true;
      this.isSpectator = false;
      this.roomCode = code;
      window.history.replaceState({}, "", `${window.location.pathname}?room=${encodeURIComponent(code)}${this.brokerQs()}`);
      this.cb.onStatus?.(`Opening table ${code}…`, "Connecting to the relay…");

      let restored = false;
      if (restoreSnapshot) {
        try {
          this.engine = BlastEngine.importState(restoreSnapshot);
          restored = this.engine.s.room_code === code && this.engine.isHost(this.playerId);
        } catch {
          restored = false;
        }
      }
      if (!restored) {
        this.engine = new BlastEngine(code);
        this.engine.dispatch(this.playerId, { type: "join", player_id: this.playerId, display_name: this.displayName });
      }
      this.broadcastAllViews();

      if ("BroadcastChannel" in window) {
        this.bc = new BroadcastChannel(`blast-table-${code}`);
        this.bc.onmessage = (ev) => {
          const msg = ev.data;
          if (!msg || typeof msg !== "object" || msg.to || msg.type === "heartbeat") return;
          this._handleHostInbound(msg, "bc");
        };
      }

      if (typeof root.mqtt === "undefined") {
        this.cb.onToast?.("Could not load MQTT library; only tabs in this browser can join.", "bad");
        this._startHostTimers();
        return;
      }

      this.mqttClient = root.mqtt.connect(this.brokerUrl, {
        clientId: `blast_host_${code}_${Math.random().toString(36).slice(2, 7)}`,
        clean: true,
        reconnectPeriod: 2500,
      });
      this.mqttClient.on("connect", () => {
        this.cb.onConnectionChange?.(true);
        this.mqttClient.subscribe(this.topicHost(code), { qos: 1 }, (err) => {
          if (!err) {
            this.cb.onToast?.(
              restored ? `Table ${code} restored after refresh.` : `Table ${code} is open. Share the invite link!`,
              "good"
            );
            this.broadcastAllViews();
          }
        });
      });
      this.mqttClient.on("message", (_topic, payload) => {
        let msg;
        try {
          msg = JSON.parse(payload.toString());
        } catch {
          return;
        }
        this._handleHostInbound(msg, "mqtt");
      });
      this.mqttClient.on("offline", () => this.cb.onConnectionChange?.(false));
      this.mqttClient.on("error", (err) => this.cb.onToast?.(`Relay error: ${err.message || err}`, "bad"));
      this._startHostTimers();
    }

    _startHostTimers() {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = setInterval(() => {
        if (!this.currentView) return;
        const hb = { type: "heartbeat", version: this.currentView.state_version };
        if (this.bc) this.bc.postMessage(hb);
        if (this.mqttClient && this.mqttClient.connected) {
          this.mqttClient.publish(this.topicHeartbeat(this.roomCode), JSON.stringify(hb), { qos: 0 });
        }
      }, 5000);

      clearInterval(this.hostTickTimer);
      this.hostTickTimer = setInterval(() => {
        if (this.engine && this.engine.tick(Date.now())) this.broadcastAllViews();
      }, 500);
    }

    // ---- Guest & Spectator side ----
    sendCmd(cmd) {
      if (this.isSpectator) return this.cb.onToast?.("Spectators can't act.", "bad");
      if (this.isHostNode) {
        this._handleHostCommand(this.playerId, cmd);
      } else if (this.hostTransport === "bc" && this.bc) {
        this.bc.postMessage({ from: this.playerId, ...cmd });
      } else if (this.hostTransport === "mqtt" && this.mqttClient && this.mqttClient.connected) {
        this.mqttClient.publish(this.topicHost(this.roomCode), JSON.stringify({ from: this.playerId, ...cmd }), { qos: 1 });
      } else {
        this.cb.onToast?.("Connecting to the host…", "bad");
      }
    }

    requestResync() {
      if (this.isHostNode || !this.roomCode) return;
      const payload = this.isSpectator
        ? { type: "sync_request", spectator: true }
        : this.currentView
        ? { type: "sync_request", from: this.playerId }
        : { type: "join", player_id: this.playerId, display_name: this.displayName };
      if (this.hostTransport === "bc" && this.bc) this.bc.postMessage(payload);
      else if (this.mqttClient && this.mqttClient.connected) {
        this.mqttClient.publish(this.topicHost(this.roomCode), JSON.stringify(payload), { qos: 0 });
      }
    }

    joinAsGuest(code, spectatorMode = false) {
      this._teardownTransport();
      this.isHostNode = false;
      this.isSpectator = spectatorMode;
      this.roomCode = code;
      const qs = `?room=${encodeURIComponent(code)}${spectatorMode ? "&spectator=1" : ""}${this.brokerQs()}`;
      window.history.replaceState({}, "", `${window.location.pathname}${qs}`);
      this.cb.onStatus?.(`${spectatorMode ? "Watching" : "Joining"} table ${code}…`, "Connecting to the host…");

      const myBcName = spectatorMode ? "spectator" : this.playerId;
      const joinPayload = spectatorMode
        ? { type: "sync_request", spectator: true }
        : { type: "join", player_id: this.playerId, display_name: this.displayName };

      const onGuestMessage = (msg, transport) => {
        if (msg.type === "kicked") {
          this.leave(msg.message, true);
        } else if (msg.type === "error") {
          this.cb.onToast?.(msg.message, "bad");
          if (!this.currentView) {
            clearTimeout(this.guestJoinTimer);
            this.cb.onStatus?.(`${spectatorMode ? "Watching" : "Joining"} table ${code}…`, msg.message);
          }
        } else if (msg.type === "state") {
          this.hostTransport = transport;
          clearTimeout(this.guestJoinTimer);
          this._applyView(msg.view);
        }
      };

      if ("BroadcastChannel" in window) {
        this.bc = new BroadcastChannel(`blast-table-${code}`);
        this.bc.onmessage = (ev) => {
          const msg = ev.data;
          if (!msg) return;
          if (msg.type === "heartbeat") {
            if (!this.currentView || msg.version !== this.currentView.state_version) this.requestResync();
            return;
          }
          if (msg.to !== myBcName) return;
          onGuestMessage(msg, "bc");
        };
        this.bc.postMessage(joinPayload);
      }

      this._startGuestTimers();

      if (typeof root.mqtt === "undefined") {
        this.cb.onToast?.("Could not load MQTT library; only tabs in this browser can connect.", "bad");
        return;
      }

      this.mqttClient = root.mqtt.connect(this.brokerUrl, {
        clientId: `blast_${spectatorMode ? "tv" : "guest"}_${this.playerId}_${Math.random().toString(36).slice(2, 7)}`,
        clean: true,
        reconnectPeriod: 2500,
      });

      let attempts = 0;
      const sendMqttJoin = () => {
        if (this.hostTransport === "bc" || this.currentView) return;
        attempts += 1;
        this.cb.onStatus?.(
          `${spectatorMode ? "Watching" : "Joining"} table ${code}…`,
          `Connecting to table ${code} (attempt ${attempts})…`
        );
        this.mqttClient.publish(this.topicHost(code), JSON.stringify(joinPayload), { qos: 1 });
        if (attempts < 5) this.guestJoinTimer = setTimeout(sendMqttJoin, 2500);
        else {
          this.cb.onStatus?.(
            `Table ${code} unreachable`,
            `No answer from table ${code}. Check the code, and make sure the host's tab is open.`
          );
        }
      };

      const myTopic = spectatorMode ? this.topicSpectator(code) : this.topicToPlayer(code, this.playerId);
      this.mqttClient.on("connect", () => {
        this.cb.onConnectionChange?.(true);
        if (this.hostTransport === "bc") return;
        this.mqttClient.subscribe([myTopic, this.topicHeartbeat(code)], { qos: 1 }, (err) => {
          if (err) return;
          if (this.currentView) this.requestResync();
          else sendMqttJoin();
        });
      });
      this.mqttClient.on("message", (topic, payload) => {
        if (this.hostTransport === "bc") return;
        let msg;
        try {
          msg = JSON.parse(payload.toString());
        } catch {
          return;
        }
        if (topic === this.topicHeartbeat(code)) {
          if (msg.type === "heartbeat" && (!this.currentView || msg.version !== this.currentView.state_version)) {
            this.requestResync();
          }
          return;
        }
        onGuestMessage(msg, "mqtt");
      });
      this.mqttClient.on("error", (err) => this.cb.onToast?.(`Network error: ${err.message || err}`, "bad"));
      this.mqttClient.on("offline", () => {
        if (this.currentView) this.cb.onConnectionChange?.(false);
      });
    }

    _startGuestTimers() {
      clearInterval(this.guestSyncTimer);
      this.guestSyncTimer = setInterval(() => {
        if (!this.currentView || Date.now() - this.lastSyncAt >= 5000) this.requestResync();
      }, 5000);

      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        if (this.currentView && !this.isSpectator) this.sendCmd({ type: "ping" });
      }, 5000);
    }

    _applyView(view) {
      this.lastSyncAt = Date.now();
      const unchanged =
        this.currentView &&
        this.currentView.state_version === view.state_version &&
        this.currentView.room_code === view.room_code;
      const prev = this.currentView;
      this.currentView = view;
      if (unchanged) return;

      // If host just refreshed and shows us offline, announce ourselves immediately.
      if (!this.isHostNode && !view.spectator && view.players.some((p) => p.id === view.you_id && !p.connected)) {
        setTimeout(() => this.sendCmd({ type: "ping" }), 0);
      }
      this.cb.onView?.(view, prev);
    }

    _teardownTransport() {
      clearTimeout(this.guestJoinTimer);
      for (const t of [this.guestSyncTimer, this.heartbeatTimer, this.hostTickTimer, this.pingTimer]) {
        clearInterval(t);
      }
      if (this.mqttClient) {
        this.mqttClient.end(true);
        this.mqttClient = null;
      }
      if (this.bc) {
        this.bc.close();
        this.bc = null;
      }
      this.guestTransports.clear();
    }

    leave(notice = "", skipSendLeave = false) {
      if (this.isHostNode) {
        if (this.engine && this.engine.s.phase === "playing" && !skipSendLeave) {
          this.engine.dispatch(this.playerId, { type: "leave" });
          this.broadcastAllViews();
        }
        this.clearHostSnapshot();
      } else if (!this.isSpectator && !skipSendLeave && this.currentView) {
        this.sendCmd({ type: "leave" });
      }
      const finalize = () => {
        this._teardownTransport();
        this.engine = null;
        this.currentView = null;
        this.hostTransport = null;
        this.isHostNode = false;
        this.isSpectator = false;
        this.roomCode = "";
        this.cb.onConnectionChange?.(true);
        const brokerOnly = this.params.get("broker")
          ? `${window.location.pathname}?broker=${encodeURIComponent(this.params.get("broker"))}`
          : window.location.pathname;
        window.history.replaceState({}, "", brokerOnly);
        this.cb.onLeave?.(notice);
      };
      if (!this.isHostNode && !this.isSpectator && !skipSendLeave) {
        setTimeout(finalize, 250);
      } else {
        finalize();
      }
    }

    boot() {
      if (this.initialRoom) {
        if (this.initialSpectator) {
          this.joinAsGuest(this.initialRoom, true);
        } else {
          const snap = this.loadHostSnapshot(this.initialRoom);
          if (snap) this.startAsHost(this.initialRoom, snap);
          else if (this.displayName) this.joinAsGuest(this.initialRoom, false);
          else this.cb.onNeedName?.(this.initialRoom);
        }
      } else {
        this.cb.onLeave?.("");
      }
    }
  }

  root.BlastNet = { BlastNet, generateRoomCode };
})(typeof globalThis !== "undefined" ? globalThis : window);
