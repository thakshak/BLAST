(() => {
  "use strict";

  const { ROLES, CHANNELS, CHAR_BY_ID, CARD_DEFS, isBlastLike, isDodgeLike, cardLabel } = window.BlastEngine;
  const { BlastNet, generateRoomCode } = window.BlastNet;
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------------------
  // Audio Manager (sample-accurate seamless Web Audio loop + mute toggle)
  // ---------------------------------------------------------------------------
  const bgm = window.BlastAudio.createBgmPlayer({ volume: 0.32 });
  let audioMuted = localStorage.getItem("blast_muted") === "1";
  let audioUnlocked = false;
  let desiredTrack = "lobby"; // "lobby" | "standoff"

  function syncAudio() {
    $("mute-btn").textContent = audioMuted ? "Audio: OFF" : "Audio: ON";
    bgm.setMuted(audioMuted);
    if (!audioUnlocked || audioMuted) return;
    bgm.setTrack(desiredTrack);
  }
  const unlockAudio = () => {
    if (audioUnlocked) return;
    audioUnlocked = true;
    bgm.setMuted(audioMuted);
    if (!audioMuted) bgm.unlock();
    syncAudio();
  };
  document.addEventListener("pointerdown", unlockAudio, { once: true });
  document.addEventListener("keydown", unlockAudio, { once: true });

  // ---------------------------------------------------------------------------
  // UI State
  // ---------------------------------------------------------------------------
  let currentView = null;
  let selectedCardUid = null; // card currently selected for targeting
  let pickedTargetId = null; // target selected for Mag-Snatch / Sabotage
  let multiSelect = []; // UIDs for Phase 3 discard, Doc heal, Brutus 2-dodge, Spaced discard order
  let aceChoice = 0;
  let aceTopIndex = 1;
  let hideMyRole = false;
  let charInfoExpanded = false;
  let lastSeenLogCount = 0;
  let lastEventSeq = 0;
  let lastEndKey = "";
  let toastTimer = null;
  let scanTimer = null;
  let hoveredTargetId = null;
  let bayPositions = new Map(); // playerId -> { xPct, yPct }

  const isMobileArena = () => window.innerWidth <= 768;
  const isDrawerViewport = () => window.innerWidth <= 960;
  let lastMobileMode = isMobileArena();

  function setCommsOpen(open) {
    const sb = $("comms-sidebar");
    const bd = $("comms-backdrop");
    sb.classList.toggle("collapsed", !open);
    bd.classList.toggle("hidden", !(open && isDrawerViewport()));
    if (open) {
      $("comms-unread").classList.add("hidden");
      if (currentView) lastSeenLogCount = currentView.log.length;
    }
  }

  const VARIANT_LABELS = {
    standard: "Standard (80 cards)",
    beginner_standard: "Beginner Protocol (69 cards)",
    beginner_classic: "Beginner Classic (67 cards)",
  };

  function showToast(text, kind = "info") {
    const t = $("toast");
    t.textContent = text;
    t.className = "toast" + (kind === "bad" ? " bad" : kind === "good" ? " good" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add("hidden"), kind === "bad" ? 4200 : 3000);
  }

  function showScreen(name, title, status) {
    $("screen-gate").classList.toggle("hidden", name !== "gate");
    $("screen-connecting").classList.toggle("hidden", name !== "connecting");
    $("screen-room").classList.toggle("hidden", name !== "room");
    if (name === "connecting") {
      $("connecting-title").textContent = title || "";
      $("join-status-text").textContent = status || "";
    }
  }

  function clearSelection() {
    selectedCardUid = null;
    pickedTargetId = null;
    multiSelect = [];
    hoveredTargetId = null;
  }

  function makeSprite(src, className = "", dur = "1.6s") {
    const d = document.createElement("div");
    d.className = `sprite-16 ${className}`.trim();
    d.style.setProperty("--sprite-dur", dur);
    const img = document.createElement("img");
    img.src = `./assets/images/${src}`;
    img.alt = "";
    d.appendChild(img);
    return d;
  }

  function renderCardEl(card, opts = {}) {
    const def = CARD_DEFS[card.def_id] || { name: card.def_id, color: "brown", summary: "", icon: "card_back_ring9.png" };
    const ch = CHANNELS[card.channel] || { name: "", icon: "icon_channel_void.png", color: "#fff" };
    const el = document.createElement("button");
    el.type = "button";
    el.className = `game-card ${def.color}` + (opts.extraClass ? ` ${opts.extraClass}` : "");
    if (opts.disabled) el.classList.add("dim");

    const title = document.createElement("div");
    title.className = "card-title";
    title.textContent = def.name;
    el.appendChild(title);

    const art = def.is_sprite ? makeSprite(def.icon, "card-art", "1.4s") : document.createElement("div");
    if (!def.is_sprite) {
      art.className = "card-art";
      const img = document.createElement("img");
      img.src = `./assets/images/${def.icon}`;
      img.alt = "";
      art.appendChild(img);
    }
    el.appendChild(art);

    const desc = document.createElement("div");
    desc.className = "card-desc";
    desc.textContent = opts.overrideDesc || def.summary;
    el.appendChild(desc);

    const bottom = document.createElement("div");
    bottom.className = "card-bottom";
    const sig = document.createElement("span");
    sig.className = "sig-badge";
    sig.style.color = ch.color;
    const chImg = document.createElement("img");
    chImg.src = `./assets/images/${ch.icon}`;
    chImg.alt = ch.name;
    sig.appendChild(chImg);
    sig.appendChild(document.createTextNode(`${card.rank}`));
    bottom.appendChild(sig);
    if (def.weapon_range) {
      const rp = document.createElement("span");
      rp.className = "range-pill";
      rp.textContent = `R${def.weapon_range}`;
      bottom.appendChild(rp);
    }
    el.appendChild(bottom);

    if (opts.onClick) el.onclick = opts.onClick;
    return el;
  }

  // ---------------------------------------------------------------------------
  // Networking hookup
  // ---------------------------------------------------------------------------
  const net = new BlastNet({
    onStatus(title, status) {
      showScreen("connecting", title, status);
    },
    onConnectionChange(online) {
      $("conn-banner").classList.toggle("hidden", online);
    },
    onToast(msg, kind) {
      showToast(msg, kind);
    },
    onNeedName(code) {
      $("code-input").value = code;
      showScreen("gate");
      showToast("Enter your callsign to join table " + code + ".");
      $("name-input").focus();
    },
    onLeave(notice) {
      currentView = null;
      clearSelection();
      lastEventSeq = 0;
      lastEndKey = "";
      desiredTrack = "lobby";
      syncAudio();
      $("end-overlay").classList.add("hidden");
      $("discard-modal").classList.add("hidden");
      showScreen("gate");
      if (notice) showToast(notice);
    },
    onView(view, prev) {
      const pendChanged =
        (prev && prev.pending && prev.pending.kind) !== (view.pending && view.pending.kind) ||
        (prev && prev.pending && prev.pending.player_id) !== (view.pending && view.pending.player_id);
      if (pendChanged || !view.can_act) {
        clearSelection();
        aceChoice = 0;
        aceTopIndex = 1;
      }
      currentView = view;
      desiredTrack = view.phase === "playing" ? "standoff" : "lobby";
      syncAudio();
      showScreen("room");
      render(view, prev);
    },
  });

  // ---------------------------------------------------------------------------
  // Render pipeline
  // ---------------------------------------------------------------------------
  function render(v, prev) {
    $("room-code").textContent = v.room_code;
    const isLobby = v.phase === "lobby";
    $("lobby-view").classList.toggle("hidden", !isLobby);
    $("arena-view").classList.toggle("hidden", isLobby);

    const phaseText =
      v.phase === "lobby"
        ? "LOBBY"
        : v.phase === "playing"
        ? `SHOWDOWN #${v.round}`
        : v.phase === "finished"
        ? "MATCH OVER"
        : v.abort_reason && v.abort_reason.cause === "host_ended"
        ? "ENDED"
        : "ABORTED";
    $("phase-badge").textContent = phaseText;
    $("end-match-btn").classList.toggle("hidden", !(v.is_host && v.phase === "playing"));
    $("leave-btn").textContent = v.is_host ? "Close Table" : v.spectator ? "Stop Watching" : "Leave";

    const activeP = v.players.find((p) => p.id === v.turn.active_id);
    if (v.phase === "playing" && activeP) {
      $("turn-badge").classList.remove("hidden");
      $("turn-badge").textContent = `Turn ${v.turn.turn_number}: ${activeP.name}`;
    } else {
      $("turn-badge").classList.add("hidden");
    }

    renderComms(v);

    if (isLobby) {
      renderLobby(v);
      $("end-overlay").classList.add("hidden");
      return;
    }

    renderCenterHub(v);
    renderRingBays(v);
    renderTargetingArcs(v);
    renderLocalHud(v);
    processEvents(v, prev);
    maybeShowEndOverlay(v);
  }

  function renderLobby(v) {
    const n = v.players.length;
    $("lobby-count").textContent = `${n}/7`;
    $("bay-meter-fill").style.width = `${Math.min(100, (n / 7) * 100)}%`;
    const allOnline = v.players.every((p) => p.connected);
    const ready = n >= 4 && n <= 7 && allOnline;
    const pill = $("lobby-ready-pill");
    pill.className = "ready-pill" + (ready ? " ok" : "");
    pill.textContent =
      n < 4 ? `Need ${4 - n} more` : !allOnline ? "Waiting on reconnect" : "Ready to launch";

    const ul = $("lobby-player-list");
    ul.innerHTML = "";
    for (const p of v.players) {
      const li = document.createElement("li");
      if (!p.connected) li.className = "offline";
      const dot = document.createElement("span");
      dot.className = "dot";
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = p.name;
      li.append(dot, name);
      if (p.is_host) {
        const t = document.createElement("span");
        t.className = "tag host";
        t.textContent = "host";
        li.appendChild(t);
      }
      if (p.id === v.you_id) {
        const t = document.createElement("span");
        t.className = "tag you";
        t.textContent = "you";
        li.appendChild(t);
      }
      if (v.is_host && p.id !== v.you_id) {
        const k = document.createElement("button");
        k.type = "button";
        k.className = "icon-btn";
        k.title = `Remove ${p.name}`;
        k.textContent = "✕";
        k.onclick = () => net.sendCmd({ type: "kick_player", target_id: p.id });
        li.appendChild(k);
      }
      ul.appendChild(li);
    }

    $("host-settings").classList.toggle("hidden", !v.is_host);
    $("guest-settings").classList.toggle("hidden", v.is_host);
    if (v.is_host) {
      if (document.activeElement !== $("variant-select")) $("variant-select").value = v.settings.variant;
      $("carry-over-check").checked = !!v.settings.carry_over;
      $("start-btn").disabled = !ready;
      $("start-btn").textContent = ready
        ? `Launch Showdown (${n} players)`
        : n < 4
        ? `Need ${4 - n} more player(s)`
        : "Waiting for reconnect…";
    } else {
      $("guest-variant-label").textContent = VARIANT_LABELS[v.settings.variant] || v.settings.variant;
      $("guest-carry-label").textContent = v.settings.carry_over ? "On" : "Off";
    }
  }

  function renderCenterHub(v) {
    $("draw-count").textContent = v.draw_pile_count;
    $("discard-count").textContent = v.discard_pile.length;
    const topWrap = $("discard-top-wrap");
    topWrap.innerHTML = "";
    const top = v.discard_pile[v.discard_pile.length - 1];
    if (!top) {
      const s = document.createElement("span");
      s.className = "muted tiny";
      s.textContent = "EMPTY";
      topWrap.appendChild(s);
    } else {
      const def = CARD_DEFS[top.def_id];
      const ch = CHANNELS[top.channel];
      const nm = document.createElement("div");
      nm.className = "dt-name";
      nm.textContent = def ? def.name : top.def_id;
      const sig = document.createElement("div");
      sig.className = "dt-sig";
      sig.style.color = ch ? ch.color : "#fff";
      const img = document.createElement("img");
      img.src = `./assets/images/${ch ? ch.icon : "icon_channel_void.png"}`;
      sig.appendChild(img);
      sig.appendChild(document.createTextNode(`${top.rank}`));
      topWrap.append(nm, sig);
    }
    const rb = $("resolving-banner");
    if (v.resolving_card) {
      rb.classList.remove("hidden");
      rb.textContent = `Resolving: ${CARD_DEFS[v.resolving_card.def_id]?.name || ""}`;
    } else {
      rb.classList.add("hidden");
    }
  }

  function getValidTargetsSet(v) {
    if (v.pending && v.pending.player_id === v.you_id && v.pending.kind === "sable_phase1") {
      return new Set(v.pending.valid_targets || []);
    }
    if (!selectedCardUid) return new Set();
    return new Set(v.valid_targets[selectedCardUid] || []);
  }

  function renderRingBays(v) {
    const container = $("ring-bays");
    container.innerHTML = "";
    bayPositions.clear();

    const mobile = isMobileArena();
    $("arena-view").classList.toggle("mobile-arena", mobile);

    const players = v.players;
    const n = players.length;
    if (n === 0) return;
    const myIdx = Math.max(0, players.findIndex((p) => p.id === v.you_id));
    const targetable = getValidTargetsSet(v);
    const isSablePrompt = v.pending && v.pending.player_id === v.you_id && v.pending.kind === "sable_phase1";

    // On mobile, order opponents clockwise starting left of "you" and omit your own duplicate bay card.
    const renderList = [];
    if (mobile && !v.spectator) {
      for (let step = 1; step < n; step++) {
        renderList.push({ p: players[(myIdx + step) % n], rel: step });
      }
    } else {
      for (let i = 0; i < n; i++) {
        renderList.push({ p: players[i], rel: (i - myIdx + n) % n });
      }
    }

    for (const { p, rel } of renderList) {
      const ch = CHAR_BY_ID[p.char_id] || { name: "?", sprite: "char_ace_bellamy_idle.png" };
      const node = document.createElement("div");
      node.className = "bay-node";
      node.dataset.playerId = p.id;
      if (!mobile) {
        // Place "you" at bottom-center (90°), others clockwise around the ring.
        const angleDeg = 90 + (rel / n) * 360;
        const rad = (angleDeg * Math.PI) / 180;
        const rx = n >= 6 ? 41 : 39;
        const ry = n >= 6 ? 37 : 35;
        const xPct = 50 + rx * Math.cos(rad);
        const yPct = 50 + ry * Math.sin(rad);
        bayPositions.set(p.id, { xPct, yPct });
        node.style.left = `${xPct}%`;
        node.style.top = `${yPct}%`;
      }
      if (p.id === v.you_id) node.classList.add("is-you");
      if (v.phase === "playing" && v.turn.active_id === p.id) node.classList.add("is-active");
      if (v.pending && v.pending.player_id === p.id) node.classList.add("is-pending");
      if (!p.alive && v.phase !== "lobby") node.classList.add("is-spaced");
      if (!p.connected) node.classList.add("is-offline");
      if (targetable.has(p.id)) {
        node.classList.add("is-targetable");
        if (mobile) {
          const hint = document.createElement("span");
          hint.className = "tap-target-pill";
          hint.textContent = "TAP TARGET";
          node.appendChild(hint);
        }
        node.onmouseenter = () => {
          hoveredTargetId = p.id;
          renderTargetingArcs(currentView);
        };
        node.onmouseleave = () => {
          hoveredTargetId = null;
          renderTargetingArcs(currentView);
        };
        node.onclick = () => {
          if (isSablePrompt) {
            net.sendCmd({ type: "respond", source: "player", target_id: p.id });
          } else {
            onTargetClicked(p.id);
          }
        };
      }

      if (v.phase === "playing" && p.alive && p.id !== v.you_id && v.distances[p.id] != null) {
        const dp = document.createElement("span");
        dp.className = "bay-dist-pill";
        dp.textContent = `DIST ${v.distances[p.id]}`;
        node.appendChild(dp);
      }
      if (!p.connected && v.phase === "playing") {
        const op = document.createElement("span");
        op.className = "offline-pill";
        op.textContent = "OFFLINE";
        node.appendChild(op);
      }

      const top = document.createElement("div");
      top.className = "bay-top";
      top.appendChild(makeSprite(ch.sprite, "bay-avatar", "2.4s"));

      const meta = document.createElement("div");
      meta.className = "bay-meta";
      const nameRow = document.createElement("div");
      nameRow.className = "bay-name-row";
      const nm = document.createElement("span");
      nm.className = "bay-name";
      nm.textContent = p.name + (p.id === v.you_id ? " (You)" : "");
      nameRow.appendChild(nm);
      if (p.role_revealed && p.role && ROLES[p.role]) {
        const ri = document.createElement("img");
        ri.className = "bay-role-icon";
        ri.src = `./assets/images/${ROLES[p.role].badge}`;
        ri.alt = ROLES[p.role].name;
        ri.title =
          p.role === "role.marshal"
            ? "Sector Marshal (Public Role)"
            : `Revealed Role: ${ROLES[p.role].name}`;
        nameRow.appendChild(ri);
      } else if (v.phase === "playing") {
        const sec = document.createElement("span");
        sec.className = "bay-role-secret";
        sec.textContent = "?";
        sec.title =
          p.id === v.you_id
            ? "Secret Role — hidden on the board (shown privately in your bottom panel)"
            : "Secret Role — hidden until spaced";
        nameRow.appendChild(sec);
      }
      meta.appendChild(nameRow);

      const chLine = document.createElement("div");
      chLine.className = "bay-char";
      chLine.textContent = ch.name;
      chLine.title = ch.summary ? `Character (public): ${ch.name} — ${ch.summary}` : `Character (public): ${ch.name}`;
      meta.appendChild(chLine);

      const stats = document.createElement("div");
      stats.className = "bay-stats";
      const hpPill = document.createElement("span");
      hpPill.className = "bay-hand-pill";
      hpPill.textContent = `${p.hand_count} card${p.hand_count === 1 ? "" : "s"}`;
      stats.appendChild(hpPill);
      const rngSpan = document.createElement("span");
      rngSpan.className = "muted";
      rngSpan.textContent = `R${p.weapon_range}`;
      stats.appendChild(rngSpan);
      meta.appendChild(stats);

      top.appendChild(meta);
      node.appendChild(top);

      // Power Cells
      const hpRow = document.createElement("div");
      hpRow.className = "bay-hp-row";
      for (let h = 0; h < p.max_hp; h++) {
        if (h < p.hp) {
          hpRow.appendChild(makeSprite("icon_power_cell_idle.png", "hp-cell", "2.1s"));
        } else {
          const e = document.createElement("span");
          e.className = "hp-cell empty";
          hpRow.appendChild(e);
        }
      }
      node.appendChild(hpRow);

      // Equipped weapon & in-play blue cards
      const gearRow = document.createElement("div");
      gearRow.className = "bay-gear-row";
      if (p.weapon) {
        const wdef = CARD_DEFS[p.weapon.def_id];
        const chip = document.createElement("span");
        chip.className = "gear-chip";
        const wi = document.createElement("img");
        wi.src = `./assets/images/${wdef.icon}`;
        chip.append(wi, document.createTextNode(`${wdef.name} R${wdef.weapon_range}`));
        gearRow.appendChild(chip);
      }
      let hasCryo = false;
      let hasBomb = false;
      for (const c of p.in_play) {
        const cdef = CARD_DEFS[c.def_id];
        if (c.def_id === "card.cryo_lock") hasCryo = true;
        if (c.def_id === "card.antimatter_charge") hasBomb = true;
        const chip = document.createElement("span");
        chip.className =
          "gear-chip" + (c.def_id === "card.antimatter_charge" ? " hazard" : c.def_id === "card.cryo_lock" ? " cryo" : "");
        if (!cdef.is_sprite) {
          const ci = document.createElement("img");
          ci.src = `./assets/images/${cdef.icon}`;
          chip.appendChild(ci);
        }
        chip.appendChild(document.createTextNode(cdef.name));
        gearRow.appendChild(chip);
      }
      node.appendChild(gearRow);

      if (hasCryo && p.alive) {
        const ov = document.createElement("div");
        ov.className = "bay-status-overlay";
        ov.appendChild(makeSprite("fx_cryo_cage_idle.png", "", "1.8s"));
        node.appendChild(ov);
      } else if (hasBomb && p.alive) {
        const ov = document.createElement("div");
        ov.className = "bay-status-overlay";
        ov.appendChild(makeSprite("fx_antimatter_orb_idle.png", "", "1.1s"));
        node.appendChild(ov);
      }
      if (!p.alive && v.phase !== "lobby") {
        const sp = document.createElement("div");
        sp.className = "spaced-stamp";
        sp.textContent = "SPACED";
        node.appendChild(sp);
      }

      container.appendChild(node);
    }
  }

  function renderTargetingArcs(v) {
    const svg = $("targeting-svg");
    svg.innerHTML = "";
    if (!v || v.spectator || isMobileArena()) return;
    const targets = getValidTargetsSet(v);
    if (targets.size === 0) return;
    const fromPos = bayPositions.get(v.you_id);
    if (!fromPos) return;
    const rect = $("orbital-stage").getBoundingClientRect();
    const fx = (fromPos.xPct / 100) * rect.width;
    const fy = (fromPos.yPct / 100) * rect.height;

    const ns = "http://www.w3.org/2000/svg";
    for (const tid of targets) {
      const toPos = bayPositions.get(tid);
      if (!toPos) continue;
      const tx = (toPos.xPct / 100) * rect.width;
      const ty = (toPos.yPct / 100) * rect.height;
      const cx = (fx + tx) / 2 + (rect.width / 2 - (fx + tx) / 2) * 0.25;
      const cy = (fy + ty) / 2 - 24;
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", `M ${fx} ${fy} Q ${cx} ${cy} ${tx} ${ty}`);
      path.setAttribute("fill", "none");
      const hot = hoveredTargetId === tid || pickedTargetId === tid;
      path.setAttribute("stroke", hot ? "#FF2E97" : "#FFB800");
      path.setAttribute("stroke-width", hot ? "3.5" : "2");
      path.setAttribute("stroke-dasharray", hot ? "" : "6 5");
      path.setAttribute("opacity", hot ? "0.95" : "0.6");
      svg.appendChild(path);
    }
  }

  function renderLocalHud(v) {
    $("player-hud").classList.toggle("hidden", !!v.spectator);
    $("spectator-bar").classList.toggle("hidden", !v.spectator);
    if (v.spectator) return;

    const me = v.players.find((p) => p.id === v.you_id);
    if (!me) return;
    const role = v.my_role && ROLES[v.my_role];
    const ch = CHAR_BY_ID[me.char_id] || { name: "", summary: "" };

    // Identity panel
    const idBox = $("hud-identity");
    idBox.innerHTML = "";
    if (role) {
      const priv = document.createElement("div");
      priv.className = "id-role-privacy" + (role.id === "role.marshal" ? " public" : "");
      priv.textContent =
        role.id === "role.marshal"
          ? "PUBLIC ROLE · VISIBLE TO ALL"
          : "SECRET ROLE · ONLY YOU SEE THIS";
      idBox.appendChild(priv);
    }
    const rr = document.createElement("div");
    rr.className = "id-role-row";
    if (role && !hideMyRole) {
      const ri = document.createElement("img");
      ri.src = `./assets/images/${role.badge}`;
      rr.appendChild(ri);
    }
    const rname = document.createElement("span");
    rname.className = "id-role-name";
    rname.style.color = role && !hideMyRole ? role.color : "#8FA0C4";
    rname.textContent = role ? (hideMyRole ? "Role Hidden" : role.name) : "—";
    rr.appendChild(rname);
    if (role && role.id !== "role.marshal") {
      const peek = document.createElement("button");
      peek.type = "button";
      peek.className = "icon-btn";
      peek.style.marginLeft = "auto";
      peek.style.fontSize = "0.7rem";
      peek.textContent = hideMyRole ? "Show" : "Hide";
      peek.onclick = () => {
        hideMyRole = !hideMyRole;
        render(currentView, null);
      };
      rr.appendChild(peek);
    }
    idBox.appendChild(rr);

    const cn = document.createElement("div");
    cn.className = "id-char-name";
    cn.textContent = ch.name;
    const infoBtn = document.createElement("button");
    infoBtn.type = "button";
    infoBtn.className = "id-info-toggle";
    infoBtn.textContent = charInfoExpanded ? "Hide info" : "Ability";
    infoBtn.onclick = () => {
      charInfoExpanded = !charInfoExpanded;
      renderLocalHud(currentView);
    };
    const charRow = document.createElement("div");
    charRow.className = "id-char-row";
    charRow.append(cn, infoBtn);

    const cs = document.createElement("div");
    cs.className = "id-char-sum" + (charInfoExpanded ? " expanded" : "");
    cs.textContent = ch.summary;

    // Compact self HP pips + active gear/status chips (essential on mobile where your bay isn't repeated in the grid)
    const selfHpRow = document.createElement("div");
    selfHpRow.className = "bay-hp-row hud-hp-row";
    for (let h = 0; h < me.max_hp; h++) {
      if (h < me.hp) {
        selfHpRow.appendChild(makeSprite("icon_power_cell_idle.png", "hp-cell", "2.1s"));
      } else {
        const e = document.createElement("span");
        e.className = "hp-cell empty";
        selfHpRow.appendChild(e);
      }
    }

    const wl = document.createElement("div");
    wl.className = "id-weapon-line";
    wl.textContent = me.weapon
      ? `${CARD_DEFS[me.weapon.def_id].name} · R${me.weapon_range}`
      : "Sidearm Mk.I · R1";

    const selfGear = document.createElement("div");
    selfGear.className = "bay-gear-row hud-gear-row";
    for (const c of me.in_play) {
      const cdef = CARD_DEFS[c.def_id];
      const chip = document.createElement("span");
      chip.className =
        "gear-chip" + (c.def_id === "card.antimatter_charge" ? " hazard" : c.def_id === "card.cryo_lock" ? " cryo" : "");
      if (!cdef.is_sprite) {
        const ci = document.createElement("img");
        ci.src = `./assets/images/${cdef.icon}`;
        chip.appendChild(ci);
      }
      chip.appendChild(document.createTextNode(cdef.name));
      selfGear.appendChild(chip);
    }

    idBox.append(charRow, selfHpRow, cs, wl);
    if (me.in_play.length > 0) idBox.appendChild(selfGear);

    // Console + Hand Tray
    renderActionConsole(v, me);
    renderHandTray(v, me);
  }

  function renderActionConsole(v, me) {
    const box = $("action-console");
    box.innerHTML = "";
    box.className = "action-console";

    if (v.phase !== "playing") {
      box.textContent = v.phase === "finished" ? "Match finished." : "Match aborted.";
      return;
    }

    const pend = v.pending;
    if (pend) {
      const targetP = v.players.find((p) => p.id === pend.player_id);
      if (pend.player_id !== v.you_id) {
        const offlineNote =
          targetP && !targetP.connected
            ? ` (OFFLINE — waiting to reconnect${v.is_host ? ", or click End Match" : ""})`
            : "";
        box.textContent = `Waiting for ${targetP ? targetP.name : "player"} (${pend.kind.replace(/_/g, " ")})${offlineNote}…`;
        return;
      }
      box.classList.add("urgent");

      if (pend.kind === "defend_blast") {
        const msg = document.createElement("span");
        msg.innerHTML = `<strong>${pend.attack_name}</strong> incoming! Need <strong>${pend.required_dodge}</strong> DODGE!`;
        box.appendChild(msg);
        if (pend.can_holo_card) {
          const b = document.createElement("button");
          b.className = "btn btn-sm btn-cyan";
          b.textContent = "Scan Holo-Decoy";
          b.onclick = () => net.sendCmd({ type: "respond", action: "use_holo_card" });
          box.appendChild(b);
        }
        if (pend.can_mirage) {
          const b = document.createElement("button");
          b.className = "btn btn-sm btn-cyan";
          b.textContent = "Scan Mirage-7";
          b.onclick = () => net.sendCmd({ type: "respond", action: "use_mirage" });
          box.appendChild(b);
        }
        const playBtn = document.createElement("button");
        playBtn.className = "btn btn-sm btn-amber";
        playBtn.textContent = `Play DODGE! (${multiSelect.length}/${pend.required_dodge})`;
        playBtn.disabled = multiSelect.length !== pend.required_dodge;
        playBtn.onclick = () => net.sendCmd({ type: "respond", action: "play_dodge", card_uids: multiSelect.slice() });
        box.appendChild(playBtn);
        const takeBtn = document.createElement("button");
        takeBtn.className = "btn btn-sm btn-danger";
        takeBtn.textContent = "Take Hit";
        takeBtn.onclick = () => net.sendCmd({ type: "respond", action: "take_hit" });
        box.appendChild(takeBtn);
        return;
      }

      if (pend.kind === "lethal_save") {
        const msg = document.createElement("span");
        msg.innerHTML = `<strong>LETHAL HIT (${pend.hp} HP)!</strong> Restore to 1+ HP to survive:`;
        box.appendChild(msg);
        if (pend.can_synth_brew) {
          const brew = v.hand.find((c) => c.def_id === "card.synth_brew");
          if (brew) {
            const b = document.createElement("button");
            b.className = "btn btn-sm btn-amber";
            b.textContent = "Use Synth-Brew (+1 HP)";
            b.onclick = () => net.sendCmd({ type: "respond", action: "use_synth_brew", card_uid: brew.uid });
            box.appendChild(b);
          }
        }
        if (pend.can_doc) {
          const b = document.createElement("button");
          b.className = "btn btn-sm btn-cyan";
          b.textContent = `Doc Heal (${multiSelect.length}/2 cards)`;
          b.disabled = multiSelect.length !== 2;
          b.onclick = () => net.sendCmd({ type: "respond", action: "use_doc_heal", card_uids: multiSelect.slice() });
          box.appendChild(b);
        }
        const accept = document.createElement("button");
        accept.className = "btn btn-sm btn-danger";
        accept.textContent = "Accept Spacing";
        accept.onclick = () => net.sendCmd({ type: "respond", action: "accept_death" });
        box.appendChild(accept);
        return;
      }

      if (pend.kind === "drone_raid_response" || pend.kind === "quickdraw_response") {
        const label = pend.kind === "drone_raid_response" ? "Drone Raid! Discard BLAST! or take 1 dmg:" : "Quickdraw! Fire back a BLAST! or lose:";
        const msg = document.createElement("span");
        msg.innerHTML = `<strong>${label}</strong>`;
        box.appendChild(msg);
        const take = document.createElement("button");
        take.className = "btn btn-sm btn-danger";
        take.textContent = "Take Hit (1 dmg)";
        take.onclick = () => net.sendCmd({ type: "respond", action: "take_hit" });
        box.appendChild(take);
        return;
      }

      if (pend.kind === "black_market_pick") {
        const msg = document.createElement("span");
        msg.textContent = "Black Market — draft 1 revealed card:";
        box.appendChild(msg);
        const row = document.createElement("div");
        row.className = "prompt-cards-row";
        for (const c of pend.offered) {
          row.appendChild(
            renderCardEl(c, {
              extraClass: "playable",
              onClick: () => net.sendCmd({ type: "respond", card_uid: c.uid }),
            })
          );
        }
        box.appendChild(row);
        return;
      }

      if (pend.kind === "orin_phase1") {
        const msg = document.createElement("span");
        msg.textContent = "Orin — click 1 card to return to TOP of Draw Pile (keep the other 2):";
        box.appendChild(msg);
        const row = document.createElement("div");
        row.className = "prompt-cards-row";
        pend.cards.forEach((c, idx) => {
          row.appendChild(
            renderCardEl(c, {
              extraClass: "playable",
              onClick: () => net.sendCmd({ type: "respond", return_index: idx }),
            })
          );
        });
        box.appendChild(row);
        return;
      }

      if (pend.kind === "ace_scan_choice") {
        const msg = document.createElement("span");
        msg.textContent = `Ace Scan (${pend.reason}) — pick result & top discard:`;
        box.appendChild(msg);
        pend.cards.forEach((c, idx) => {
          const b = document.createElement("button");
          b.className = `btn btn-sm ${aceChoice === idx ? "btn-primary" : "btn-ghost"}`;
          b.textContent = `Use: ${cardLabel(c)} (${pend.matches[idx] ? "MATCH" : "fail"})`;
          b.onclick = () => {
            aceChoice = idx;
            renderActionConsole(currentView, me);
          };
          box.appendChild(b);
        });
        const topToggle = document.createElement("button");
        topToggle.className = "btn btn-sm btn-cyan";
        topToggle.textContent = `Top of Discard: Card #${aceTopIndex + 1}`;
        topToggle.onclick = () => {
          aceTopIndex = 1 - aceTopIndex;
          renderActionConsole(currentView, me);
        };
        const confirm = document.createElement("button");
        confirm.className = "btn btn-sm btn-amber";
        confirm.textContent = "Confirm Scan";
        confirm.onclick = () =>
          net.sendCmd({ type: "respond", chosen_index: aceChoice, top_discard_index: aceTopIndex });
        box.append(topToggle, confirm);
        return;
      }

      if (pend.kind === "sable_phase1") {
        const msg = document.createElement("span");
        msg.textContent = "Sable Phase 1 — click a glowing player bay to siphon 1 random card, or:";
        box.appendChild(msg);
        const deckBtn = document.createElement("button");
        deckBtn.className = "btn btn-sm btn-cyan";
        deckBtn.textContent = "Draw from Deck instead";
        deckBtn.onclick = () => net.sendCmd({ type: "respond", source: "deck" });
        box.appendChild(deckBtn);
        return;
      }

      if (pend.kind === "rico_phase1") {
        const msg = document.createElement("span");
        msg.textContent = `Rico Phase 1 — take top discard (${cardLabel(pend.top_discard)}) or draw from deck:`;
        box.appendChild(msg);
        const dBtn = document.createElement("button");
        dBtn.className = "btn btn-sm btn-amber";
        dBtn.textContent = "Take Discard Top";
        dBtn.onclick = () => net.sendCmd({ type: "respond", source: "discard" });
        const kBtn = document.createElement("button");
        kBtn.className = "btn btn-sm btn-cyan";
        kBtn.textContent = "Draw from Deck";
        kBtn.onclick = () => net.sendCmd({ type: "respond", source: "deck" });
        box.append(dBtn, kBtn);
        return;
      }

      if (pend.kind === "phase3_discard") {
        const msg = document.createElement("span");
        msg.innerHTML = `Discard <strong>${pend.excess}</strong> excess card(s) (${multiSelect.length}/${pend.excess}):`;
        box.appendChild(msg);
        const ok = document.createElement("button");
        ok.className = "btn btn-sm btn-amber";
        ok.textContent = "Discard & End Turn";
        ok.disabled = multiSelect.length !== pend.excess;
        ok.onclick = () => net.sendCmd({ type: "respond", card_uids: multiSelect.slice() });
        box.appendChild(ok);
        return;
      }

      if (pend.kind === "spaced_discard_order") {
        const msg = document.createElement("span");
        msg.textContent = `Spaced! Click cards in discard order (${multiSelect.length}/${pend.cards.length}):`;
        box.appendChild(msg);
        const row = document.createElement("div");
        row.className = "prompt-cards-row";
        for (const c of pend.cards) {
          const ord = multiSelect.indexOf(c.uid);
          row.appendChild(
            renderCardEl(c, {
              extraClass: ord >= 0 ? "selected" : "playable",
              overrideDesc: ord >= 0 ? `Order #${ord + 1}` : undefined,
              onClick: () => {
                if (ord >= 0) multiSelect.splice(ord, 1);
                else multiSelect.push(c.uid);
                renderActionConsole(currentView, me);
              },
            })
          );
        }
        box.appendChild(row);
        const ok = document.createElement("button");
        ok.className = "btn btn-sm btn-amber";
        ok.textContent = "Confirm Order";
        ok.disabled = multiSelect.length !== pend.cards.length;
        ok.onclick = () => net.sendCmd({ type: "respond", card_uids: multiSelect.slice() });
        const def = document.createElement("button");
        def.className = "btn btn-sm btn-ghost";
        def.textContent = "Default Order";
        def.onclick = () => net.sendCmd({ type: "respond", default_order: true });
        box.append(ok, def);
        return;
      }
      return;
    }

    if (!v.can_act) {
      const act = v.players.find((p) => p.id === v.turn.active_id);
      const offlineNote =
        act && !act.connected
          ? ` (OFFLINE — waiting to reconnect${v.is_host ? ", or click End Match" : ""})`
          : "";
      box.textContent = me.alive
        ? `Waiting for ${act ? act.name : "active player"}'s turn${offlineNote}…`
        : "You were spaced. Watching the rest of the showdown.";
      return;
    }

    // Phase 2 active player controls
    if (selectedCardUid && pickedTargetId) {
      const card = v.hand.find((c) => c.uid === selectedCardUid);
      const tgt = v.players.find((p) => p.id === pickedTargetId);
      if (card && tgt && (card.def_id === "card.mag_snatch" || card.def_id === "card.sabotage")) {
        const label = card.def_id === "card.mag_snatch" ? "Steal from" : "Sabotage";
        const sp = document.createElement("span");
        sp.textContent = `${label} ${tgt.name}:`;
        box.appendChild(sp);
        if (tgt.hand_count > 0) {
          const hb = document.createElement("button");
          hb.className = "btn btn-sm btn-amber";
          hb.textContent = `Random Hand Card (${tgt.hand_count})`;
          hb.onclick = () => {
            net.sendCmd({ type: "play_card", card_uid: card.uid, target_id: tgt.id, target_zone: "hand" });
            clearSelection();
          };
          box.appendChild(hb);
        }
        const boardCards = [...tgt.in_play, ...(tgt.weapon ? [tgt.weapon] : [])];
        for (const bc of boardCards) {
          const b = document.createElement("button");
          b.className = "btn btn-sm btn-cyan";
          b.textContent = CARD_DEFS[bc.def_id].name;
          b.onclick = () => {
            net.sendCmd({
              type: "play_card",
              card_uid: card.uid,
              target_id: tgt.id,
              target_zone: "in_play",
              target_card_uid: bc.uid,
            });
            clearSelection();
          };
          box.appendChild(b);
        }
        const cancel = document.createElement("button");
        cancel.className = "btn btn-sm btn-ghost";
        cancel.textContent = "Cancel";
        cancel.onclick = () => {
          clearSelection();
          render(currentView, null);
        };
        box.appendChild(cancel);
        return;
      }
    }

    if (selectedCardUid) {
      const card = v.hand.find((c) => c.uid === selectedCardUid);
      const sp = document.createElement("span");
      sp.innerHTML = `<strong>${card ? CARD_DEFS[card.def_id].name : "Card"}</strong> — click a glowing target bay on the ring.`;
      const cancel = document.createElement("button");
      cancel.className = "btn btn-sm btn-ghost";
      cancel.textContent = "Cancel";
      cancel.onclick = () => {
        clearSelection();
        render(currentView, null);
      };
      box.append(sp, cancel);
      return;
    }

    const sp = document.createElement("span");
    sp.textContent = "Your Turn — play cards or end turn.";
    box.appendChild(sp);

    if (v.can_doc_heal) {
      const db = document.createElement("button");
      db.className = "btn btn-sm btn-cyan";
      db.textContent = `Doc Heal (+1 HP, ${multiSelect.length}/2)`;
      db.disabled = multiSelect.length !== 2;
      db.onclick = () => {
        net.sendCmd({ type: "doc_heal", card_uids: multiSelect.slice() });
        clearSelection();
      };
      box.appendChild(db);
    }

    const endBtn = document.createElement("button");
    endBtn.className = "btn btn-sm btn-amber";
    endBtn.style.marginLeft = "auto";
    endBtn.textContent =
      v.hand.length > me.hp ? `End Turn (discard ${v.hand.length - me.hp})` : "End Turn";
    endBtn.onclick = () => {
      clearSelection();
      net.sendCmd({ type: "end_turn" });
    };
    box.appendChild(endBtn);
  }

  function renderHandTray(v, me) {
    const tray = $("hand-tray");
    tray.innerHTML = "";
    const pend = v.pending && v.pending.player_id === v.you_id ? v.pending : null;
    const playableSet = new Set(v.playable_uids || []);

    for (const c of v.hand) {
      let enabled = false;
      let isSelected = selectedCardUid === c.uid || multiSelect.includes(c.uid);
      let onClick = null;

      if (pend) {
        if (pend.kind === "defend_blast" && isDodgeLike(me, c)) {
          enabled = true;
          onClick = () => {
            const idx = multiSelect.indexOf(c.uid);
            if (idx >= 0) multiSelect.splice(idx, 1);
            else if (multiSelect.length < pend.required_dodge) multiSelect.push(c.uid);
            renderLocalHud(currentView);
          };
        } else if (pend.kind === "drone_raid_response" && isBlastLike(me, c)) {
          enabled = true;
          onClick = () => net.sendCmd({ type: "respond", action: "discard_blast", card_uid: c.uid });
        } else if (pend.kind === "quickdraw_response" && isBlastLike(me, c)) {
          enabled = true;
          onClick = () => net.sendCmd({ type: "respond", action: "discard_blast", card_uid: c.uid });
        } else if (pend.kind === "lethal_save") {
          if (pend.can_synth_brew && c.def_id === "card.synth_brew") {
            enabled = true;
            onClick = () => net.sendCmd({ type: "respond", action: "use_synth_brew", card_uid: c.uid });
          } else if (pend.can_doc) {
            enabled = true;
            onClick = () => {
              const idx = multiSelect.indexOf(c.uid);
              if (idx >= 0) multiSelect.splice(idx, 1);
              else if (multiSelect.length < 2) multiSelect.push(c.uid);
              renderLocalHud(currentView);
            };
          }
        } else if (pend.kind === "phase3_discard") {
          enabled = true;
          onClick = () => {
            const idx = multiSelect.indexOf(c.uid);
            if (idx >= 0) multiSelect.splice(idx, 1);
            else if (multiSelect.length < pend.excess) multiSelect.push(c.uid);
            renderLocalHud(currentView);
          };
        }
      } else if (v.can_act) {
        const canDocSelect = v.can_doc_heal && !playableSet.has(c.uid);
        if (playableSet.has(c.uid)) {
          enabled = true;
          onClick = () => onHandCardClicked(c);
        } else if (canDocSelect) {
          enabled = true;
          onClick = () => {
            const idx = multiSelect.indexOf(c.uid);
            if (idx >= 0) multiSelect.splice(idx, 1);
            else if (multiSelect.length < 2) multiSelect.push(c.uid);
            renderLocalHud(currentView);
          };
        }
      }

      const cls = isSelected ? "selected" : enabled ? "playable" : "";
      tray.appendChild(renderCardEl(c, { extraClass: cls, disabled: !enabled, onClick }));
    }
  }

  function onHandCardClicked(card) {
    const v = currentView;
    const targets = v.valid_targets[card.uid] || [];
    if (targets.length === 0) {
      net.sendCmd({ type: "play_card", card_uid: card.uid });
      clearSelection();
      return;
    }
    if (selectedCardUid === card.uid) {
      clearSelection();
    } else {
      clearSelection();
      selectedCardUid = card.uid;
    }
    render(currentView, null);
  }

  function onTargetClicked(targetId) {
    const v = currentView;
    const card = v.hand.find((c) => c.uid === selectedCardUid);
    if (!card) return;
    if (card.def_id === "card.mag_snatch" || card.def_id === "card.sabotage") {
      pickedTargetId = targetId;
      renderActionConsole(currentView, v.players.find((p) => p.id === v.you_id));
      renderTargetingArcs(currentView);
      return;
    }
    net.sendCmd({ type: "play_card", card_uid: card.uid, target_id: targetId });
    clearSelection();
  }

  // ---------------------------------------------------------------------------
  // FX & Event Playback
  // ---------------------------------------------------------------------------
  function spawnFxAtBay(playerId, spriteFile, dur = "1.0s") {
    const stage = $("orbital-stage");
    const stageRect = stage.getBoundingClientRect();
    let xPx = null;
    let yPx = null;
    const bayEl = document.querySelector(`.bay-node[data-player-id="${playerId}"]`);
    if (bayEl) {
      const r = bayEl.getBoundingClientRect();
      xPx = r.left - stageRect.left + r.width / 2;
      yPx = r.top - stageRect.top + r.height / 2;
    } else if (bayPositions.has(playerId)) {
      const pos = bayPositions.get(playerId);
      xPx = (pos.xPct / 100) * stageRect.width;
      yPx = (pos.yPct / 100) * stageRect.height;
    } else if (currentView && playerId === currentView.you_id) {
      xPx = stageRect.width / 2;
      yPx = stageRect.height - 32;
    }
    if (xPx == null) return;
    const fx = makeSprite(spriteFile, "fx-burst", dur);
    fx.style.left = `${xPx}px`;
    fx.style.top = `${yPx}px`;
    $("fx-layer").appendChild(fx);
    setTimeout(() => fx.remove(), 1150);
  }

  function processEvents(v) {
    if (!Array.isArray(v.events)) return;
    const fresh = v.events.filter((e) => e.seq > lastEventSeq);
    if (fresh.length === 0) return;
    lastEventSeq = Math.max(lastEventSeq, ...fresh.map((e) => e.seq));
    // Skip replaying old animations on initial join/refresh
    if (fresh.length > 6) return;
    for (const ev of fresh) {
      if (ev.type === "fx_plasma_blast") spawnFxAtBay(ev.target_id, "fx_plasma_blast_idle.png", "0.9s");
      else if (ev.type === "fx_dodge_shield") spawnFxAtBay(ev.target_id, "fx_dodge_shield_idle.png", "0.9s");
      else if (ev.type === "fx_holo_decoy") spawnFxAtBay(ev.target_id, "fx_holo_decoy_idle.png", "1.0s");
      else if (ev.type === "fx_antimatter_explode") spawnFxAtBay(ev.target_id, "fx_antimatter_orb_idle.png", "1.0s");
      else if (ev.type === "scan_result" || ev.type === "nova_reveal") {
        const sb = $("scan-banner");
        sb.classList.remove("hidden");
        sb.textContent =
          ev.type === "nova_reveal"
            ? `Nova revealed: ${cardLabel(ev.card)}${ev.warm ? " (WARM +1!)" : ""}`
            : `Scan: ${cardLabel(ev.card)} → ${ev.label}`;
        clearTimeout(scanTimer);
        scanTimer = setTimeout(() => sb.classList.add("hidden"), 3500);
      }
    }
  }

  function renderComms(v) {
    const log = $("chat-log");
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 50;
    log.innerHTML = "";
    for (const e of v.log) {
      const li = document.createElement("li");
      if (e.from) {
        const b = document.createElement("b");
        b.textContent = `${e.from}: `;
        li.append(b, document.createTextNode(e.text));
      } else {
        li.className = "sys";
        li.textContent = e.text;
      }
      log.appendChild(li);
    }
    if (nearBottom) log.scrollTop = log.scrollHeight;
    const isCollapsed = $("comms-sidebar").classList.contains("collapsed");
    if (isCollapsed) {
      if (v.log.length > lastSeenLogCount) $("comms-unread").classList.remove("hidden");
    } else {
      lastSeenLogCount = v.log.length;
      $("comms-unread").classList.add("hidden");
    }
  }

  function maybeShowEndOverlay(v) {
    if (v.phase !== "finished" && v.phase !== "aborted") {
      $("end-overlay").classList.add("hidden");
      return;
    }
    const key = `${v.room_code}#${v.round}#${v.phase}`;
    if (lastEndKey === key) return;
    lastEndKey = key;

    const card = $("end-overlay").querySelector(".end-card");
    card.classList.toggle("aborted", v.phase === "aborted");
    if (v.phase === "aborted") {
      const r = v.abort_reason;
      if (r && r.cause === "host_ended") {
        $("end-title").textContent = "MATCH ENDED";
        $("end-subtitle").textContent = "Host ended the showdown — all roles revealed.";
      } else {
        $("end-title").textContent = "MATCH ABORTED";
        $("end-subtitle").textContent = r
          ? `${r.dropped_name} ${r.cause === "left" ? "left the game" : r.cause === "removed" ? "was removed" : "dropped connection"} — showdown ended immediately.`
          : "Match ended early.";
      }
    } else {
      $("end-title").textContent = v.winner ? v.winner.label : "SHOWDOWN OVER";
      $("end-subtitle").textContent =
        v.winner && v.winner.winner_ids.includes(v.you_id)
          ? "Victory! Your faction owns Ring-9."
          : "Roles revealed across the station.";
    }

    const roster = v.final_roster || v.players;
    const winSet = new Set((v.winner && v.winner.winner_ids) || []);
    const box = $("end-roster");
    box.innerHTML = "";
    for (const r of roster) {
      const role = ROLES[r.role];
      const ch = CHAR_BY_ID[r.char_id];
      const tile = document.createElement("div");
      tile.className = "roster-tile" + (winSet.has(r.id) ? " winner" : "") + (r.dropped ? " dropped" : "");
      if (role) {
        const img = document.createElement("img");
        img.src = `./assets/images/${role.badge}`;
        tile.appendChild(img);
      }
      const txt = document.createElement("div");
      txt.innerHTML = `<div><strong>${r.name}</strong>${r.dropped ? ' <span style="color:#FF3B6B">(dropped)</span>' : ""}</div>
        <div class="tiny" style="color:${role ? role.color : "#8FA0C4"}">${role ? role.name : "—"}</div>
        <div class="tiny muted">${ch ? ch.name : ""}</div>`;
      tile.appendChild(txt);
      box.appendChild(tile);
    }

    const canRematch = v.is_host && v.players.length >= 4 && v.players.every((p) => p.connected);
    $("end-rematch-btn").classList.toggle("hidden", !canRematch);
    $("end-lobby-btn").classList.toggle("hidden", !v.is_host);
    $("end-overlay").classList.remove("hidden");
  }

  function openDiscardModal() {
    if (!currentView) return;
    $("discard-modal-count").textContent = `(${currentView.discard_pile.length})`;
    const grid = $("discard-modal-grid");
    grid.innerHTML = "";
    for (let i = currentView.discard_pile.length - 1; i >= 0; i--) {
      grid.appendChild(renderCardEl(currentView.discard_pile[i], { extraClass: "playable" }));
    }
    $("discard-modal").classList.remove("hidden");
  }

  // ---------------------------------------------------------------------------
  // DOM Event Wiring
  // ---------------------------------------------------------------------------
  function readName() {
    const n = $("name-input").value.trim();
    if (!n) {
      showToast("Enter your callsign first.", "bad");
      $("name-input").focus();
      return null;
    }
    net.setName(n);
    return n;
  }
  function readCode() {
    const c = $("code-input").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (c.length !== 4) {
      showToast("Enter the 4-character table code.", "bad");
      $("code-input").focus();
      return null;
    }
    return c;
  }

  $("name-input").value = net.displayName;
  $("code-input").value = net.initialRoom;
  $("create-btn").onclick = () => {
    if (!readName()) return;
    net.startAsHost(generateRoomCode());
  };
  $("join-btn").onclick = () => {
    const code = readCode();
    if (readName() && code) net.joinAsGuest(code, false);
  };
  $("watch-btn").onclick = () => {
    const code = readCode();
    if (code) net.joinAsGuest(code, true);
  };
  $("code-input").addEventListener("keydown", (e) => e.key === "Enter" && $("join-btn").click());
  $("back-btn").onclick = () => net.leave("", true);
  $("end-match-btn").onclick = () => {
    if (!window.confirm("End the current showdown and reveal all roles?")) return;
    net.sendCmd({ type: "end_game" });
  };
  $("leave-btn").onclick = () => {
    if (currentView && currentView.phase === "playing" && !currentView.spectator) {
      const msg = currentView.is_host
        ? "Closing the table will end the current match for all players. Close table?"
        : "Leave the table? Your seat will stay open as offline until you reconnect or the host ends the match.";
      if (!window.confirm(msg)) return;
    }
    net.leave(net.isHostNode ? "Table closed." : "");
  };

  $("copy-link-btn").onclick = () => {
    navigator.clipboard?.writeText(net.inviteUrl());
    showToast(`Invite link for table ${net.roomCode} copied.`, "good");
  };
  $("copy-watch-btn").onclick = () => {
    navigator.clipboard?.writeText(net.inviteUrl("&spectator=1"));
    showToast("Spectator watch link copied.", "good");
  };

  $("variant-select").onchange = () =>
    net.sendCmd({ type: "update_settings", variant: $("variant-select").value });
  $("carry-over-check").onchange = () =>
    net.sendCmd({ type: "update_settings", carry_over: $("carry-over-check").checked });
  $("start-btn").onclick = () =>
    net.sendCmd({
      type: "start_game",
      variant: $("variant-select").value,
      carry_over: $("carry-over-check").checked,
    });

  $("mute-btn").onclick = () => {
    audioMuted = !audioMuted;
    localStorage.setItem("blast_muted", audioMuted ? "1" : "0");
    if (!audioMuted) {
      audioUnlocked = true;
      bgm.unlock();
    }
    syncAudio();
  };
  $("comms-toggle-btn").onclick = () => {
    const willOpen = $("comms-sidebar").classList.contains("collapsed");
    setCommsOpen(willOpen);
  };
  $("comms-close-btn").onclick = () => setCommsOpen(false);
  $("comms-backdrop").onclick = () => setCommsOpen(false);
  $("discard-btn").onclick = openDiscardModal;
  $("discard-modal-close").onclick = () => $("discard-modal").classList.add("hidden");
  $("discard-modal").addEventListener("click", (e) => {
    if (e.target === $("discard-modal")) $("discard-modal").classList.add("hidden");
  });
  $("rules-btn").onclick = () => {
    window.BlastRules?.initRulesModal();
    $("rules-modal").classList.remove("hidden");
  };
  $("gate-rules-btn").onclick = () => {
    window.BlastRules?.initRulesModal();
    $("rules-modal").classList.remove("hidden");
  };
  $("rules-modal-close").onclick = () => $("rules-modal").classList.add("hidden");
  $("rules-modal").addEventListener("click", (e) => {
    if (e.target === $("rules-modal")) $("rules-modal").classList.add("hidden");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      $("rules-modal").classList.add("hidden");
      $("discard-modal").classList.add("hidden");
    }
  });
  $("end-close-btn").onclick = () => $("end-overlay").classList.add("hidden");
  $("end-lobby-btn").onclick = () => {
    $("end-overlay").classList.add("hidden");
    net.sendCmd({ type: "back_to_lobby" });
  };
  $("end-rematch-btn").onclick = () => {
    $("end-overlay").classList.add("hidden");
    net.sendCmd({ type: "start_game" });
  };

  $("chat-form").onsubmit = (e) => {
    e.preventDefault();
    const text = $("chat-input").value.trim();
    if (text) net.sendCmd({ type: "chat", text });
    $("chat-input").value = "";
  };

  window.addEventListener("resize", () => {
    const nowMobile = isMobileArena();
    if (nowMobile !== lastMobileMode) {
      lastMobileMode = nowMobile;
      if (currentView && currentView.phase !== "lobby") render(currentView, null);
    } else if (currentView && currentView.phase !== "lobby") {
      renderTargetingArcs(currentView);
    }
    const open = !$("comms-sidebar").classList.contains("collapsed");
    $("comms-backdrop").classList.toggle("hidden", !(open && isDrawerViewport()));
  });

  if (isDrawerViewport()) setCommsOpen(false);
  window.BlastRules?.initRulesModal();
  syncAudio();
  net.boot();
})();
