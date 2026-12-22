# BLAST! — Showdown on Ring-9: Complete Game Rules Specification

**Status:** Implementation-Ready Specification  
**Scope:** Core game (`BLAST! — Showdown on Ring-9`, 4–7 players)  
**Target Audience:** Rules-engine implementers, AI/simulation authors, UI designers, and tabletop rules adjudicators

---

## 1. Overview, Setting & Variants

**BLAST! — Showdown on Ring-9** is a clockwise, hidden-role neon space-western shootout card game for **4–7 players** (ages 8+).

Set aboard **Ring-9**, a lawless orbital station encircling a dying red giant — packed with neon cantinas, grav-racer lanes, cryo-lockups, and black-market docking bays — each player receives one secret **Role** (except the publicly revealed **`Sector Marshal`**), one face-up **Character** with a Power Cell rating and special ability, and a hand of **Playing Cards**.

### Core Game Components
- **103 Total Cards:**
  - **7 Role Cards:** 1 `Sector Marshal`, 2 `Undercover Agent`, 3 `Syndicate Raider`, 1 `Lone Ghost`.
  - **16 Character Cards:** Unique Ring-9 bounty hunters, androids, hackers, and drifters (3 or 4 base Power Cells).
  - **80 Playing Cards:** 17 blue-bordered ("in play") gear/hazard cards + 63 brown-bordered ("play and discard") action cards.
- **7 Player HUD Boards:** Each holds a player's Role, Character, active Weapon Slot (featuring an innate, unlosable **`Sidearm Mk.I`**, Range `1`), and Power Cells.
- **30 Power Cell Tokens:** Energy cartridge counters tracking current and max health.
- **7 Summary Cards:** Reference cards summarizing card iconography.

### Optional Variants
- **Beginner Protocol Variant:** Before shuffling, remove all playing cards marked with the data-codex icon for a streamlined first few matches.
  - **Standard edition (11 cards removed):** `Black Market` (×2), `Quickdraw` (×3), `Drone Raid` (×2), `Cryo-Lock` (×3), and `Antimatter Charge` (×1).
  - **Classic streamlined edition (13 cards removed):** Also removes `Pulse SMG` (×2).
- **Multi-Match Carry-Over Variant:** When playing multiple consecutive matches:
  - Surviving players at the end of a match may keep their Character card (with freshly dealt cards and reset Power Cells) for the next match; spaced players draw a new Character card randomly.
  - Players may optionally rotate the `Sector Marshal` role around the station between matches and randomize the remaining roles.

---

## 2. Roles, Player Counts & Win Conditions

### Role Distribution Table

| Players | Sector Marshal | Lone Ghost | Syndicate Raiders | Undercover Agents | Total |
| :---: | :---: | :---: | :---: | :---: | :---: |
| **4** | 1 | 1 | 2 | 0 | 4 |
| **5** | 1 | 1 | 2 | 1 | 5 |
| **6** | 1 | 1 | 3 | 1 | 6 |
| **7** | 1 | 1 | 3 | 2 | 7 |

### Visibility & Protection
- Only the **`Sector Marshal`** reveals their role card face up during setup. All other players inspect their role secretly and keep it face down until **Spaced** (eliminated).
- **Protected Identity Cards (R08):** Role cards and Character cards can **never** be targeted, stolen, discarded, or otherwise affected by any playing card.

### Win Conditions
Win conditions are evaluated **immediately** whenever any player is spaced (see Section 8, Stage 5.2). If a win condition is met, the match terminates immediately and no further actions, draws, bounties, or purges execute.

| Winning Faction | Trigger Condition | Notes |
| :--- | :--- | :--- |
| **Sector Marshal & Undercover Agents** | All **`Syndicate Raiders`** AND the **`Lone Ghost`** are spaced. | Undercover Agents share the victory even if they were spaced earlier. |
| **Lone Ghost** | The **`Sector Marshal`** is spaced AND the **`Lone Ghost`** is the **only** living player remaining (`alive_count == 1`). | The Lone Ghost must eliminate everyone else and space the Sector Marshal last. |
| **Syndicate Raiders** | The **`Sector Marshal`** is spaced under **any other condition**. | Syndicate Raiders win even if all Raiders were already spaced earlier (e.g., if an Undercover Agent and the Lone Ghost remain when the Marshal is spaced). |

---

## 3. Game Setup

Execute the following steps in exact order:

1. **Assign Docking Bays:** Seat players clockwise in bay indices `0, 1, ..., N - 1` (`N ∈ {4, 5, 6, 7}`).
2. **Assign Roles:** Select the role subset for `N` players (Section 2). Shuffle and deal 1 role card face down to each player. The player receiving `Sector Marshal` turns their role card face up.
3. **Assign Characters:** Shuffle all 16 character cards and deal 1 face up to each player. Each player announces their character name and ability.
4. **Initialize Power Cells:**
   ```text
   max_hp = character.base_hp + (1 if player.role == SectorMarshal else 0)
   hp     = max_hp
   ```
   The `Sector Marshal` therefore begins with **4** (if base HP is 3) or **5** (if base HP is 4) Power Cells; all other players begin with **3** or **4** Power Cells.
5. **Create Deck & Deal Starting Hands:** Shuffle the 80 playing cards face down to form the `Draw Pile`. Deal `max_hp` cards face down to each player's `Hand`. Leave the `Discard Pile` empty.
6. **Start Match:** The `Sector Marshal` takes Turn 1. Turns proceed clockwise among living players.

---

## 4. Game State Zones, Core Invariants & Play Limits

### Game Zones

| Zone | Orientation | Visibility | Rules |
| :--- | :--- | :--- | :--- |
| **`Draw Pile`** | Face-down ordered stack | Order hidden; count public | Cards are drawn and `"Scan!"` flips come from the top. |
| **`Discard Pile`** | Face-up ordered stack | **Fully public & inspectable** | Top card is eligible for `Rico "Junkyard" Dax`. Any player may inspect the entire Discard Pile at any time. |
| **`Hand`** (per player) | Private list of cards | Cards private; **count public** | Order is irrelevant; hand-targeted steals/discards pick uniformly at random. |
| **`In Play`** (per player) | Face-up blue cards | Public | Includes equipped gear (`Holo-Decoy`, `Grav-Bike`, `Cyber-Optic`), pending status cards (`Cryo-Lock`, `Antimatter Charge`), and at most 1 weapon card. |
| **Weapon Slot** (per player) | On HUD over `Sidearm Mk.I` | Public | If empty, the innate unlosable **`Sidearm Mk.I`** (Range `1`) is active. |

### Core Invariants
1. **Power Cell Bounds:** For every living player, `1 <= hp <= max_hp` outside transient damage resolution. Healing effects never raise `hp` above `max_hp`.
2. **End-of-Turn Hand Limit:** At Phase 3, a player's maximum hand size equals their **current** `hp` (not `max_hp`).
3. **Immediate Reshuffle:** Whenever the `Draw Pile` becomes empty and another card must be drawn or flipped (see also Section 14.6 for brown resolving-slot timing and total exhaustion), immediately shuffle the entire `Discard Pile` face down to form a new `Draw Pile`.
4. **Sequential Resolution (R13):** No playing card may be played while another card's effect is still resolving. A card must finish all of its effects before the next card is played (exceptions: explicit response windows inside that card, such as `DODGE!` / `Holo-Decoy` / `Synth-Brew` / `Quickdraw` discards / `Doc "Patchwork" Mercer` lethal save).
5. **No Voluntary Discarding (R12):** Players may **never** voluntarily discard cards from their hand or from in play, except:
   - During **Phase 3** (mandatory excess discard down to current `hp`),
   - When replacing an equipped weapon with a new weapon card, or
   - Using **`Doc "Patchwork" Mercer`**'s ability (discarding exactly 2 hand cards to restore 1 Power Cell).

### Phase 2 Hard Play Limitations
During Phase 2, playing any number of cards is optional, subject to exactly **three hard limitations**:

1. **Maximum 1 `BLAST!` Card Played per Turn:**
   - Applies strictly to playing cards named **`BLAST!`** (including **`Vex "Switchblade" Korr`** playing a `DODGE!` *as* a `BLAST!`).
   - Does **not** restrict cards that merely carry the `BLAST!` icon, such as **`Turret Sweep`** (R03).
   - Does **not** count `BLAST!` cards discarded to answer a **`Quickdraw`** (R06) or **`Drone Raid`**.
   - **Overrides:** Ignored while the player has **`Pulse SMG`** in play (limited to bay distance `1`) or is playing **`Kidd "Trigger-Loop" Zero`** (unlimited `BLAST!` cards at full equipped weapon range).
2. **Maximum 1 Copy of Any Card Name In Play per Player:**
   - A player may not have two blue-bordered cards with the same name in front of them simultaneously.
   - This applies to **`Cryo-Lock`** as well: a player may not attach a second `Cryo-Lock` to a target who is already locked.
   - Innate character abilities (`Mirage-7` ↔ `Holo-Decoy`, `Drift "Ghost-Line" Sato` ↔ `Grav-Bike`, `Lyra "Hawkeye" Chen` ↔ `Cyber-Optic`) are **not** cards in play, so those characters **may** equip 1 real copy and **stack both effects**.
3. **Maximum 1 Weapon Card In Play:**
   - Playing a new weapon card automatically discards the previously equipped weapon card (a player may replace even with a different copy of the same weapon name, discarding the old one).
   - The innate **`Sidearm Mk.I`** (Range `1`) is not a card and can never be stolen, discarded, or permanently lost.

---

## 5. Bay Distance, Weapon Range & Card Iconography

### Exact Distance Formulas
Only **living** players occupy the Ring-9 docking ring. When a player is spaced, their bay is sealed and removed from the ring immediately, reducing bay distances between remaining neighbors.

Let `alive_ring = [p_0, p_1, ..., p_{M-1}]` be the living players in clockwise order (`M = alive_count`), and `idx(p)` be player `p`'s index in `alive_ring`:

```text
bay_distance(A, B) = min(
    (idx(B) - idx(A)) mod M,
    (idx(A) - idx(B)) mod M
)

effective_distance(A -> B) = max(
    1,
    bay_distance(A, B) + B.grav_bike_bonus - A.cyber_optic_bonus
)
```

Where:
- `B.grav_bike_bonus ∈ {0, 1, 2}` = `(1 if B has Grav-Bike card in play else 0) + (1 if B is Drift "Ghost-Line" Sato else 0)`
- `A.cyber_optic_bonus ∈ {0, 1, 2}` = `(1 if A has Cyber-Optic card in play else 0) + (1 if A is Lyra "Hawkeye" Chen else 0)`

**Asymmetry:** `effective_distance(A -> B)` is directional and need not equal `effective_distance(B -> A)`.  
**Minimum Distance:** For distinct players `A ≠ B`, `effective_distance(A -> B)` is always at least `1`.

### Weapon Range vs. Bay Distance (R04)
- **Weapons never alter `effective_distance`.** They define only `A.weapon_range ∈ {1, 2, 3, 4, 5}` for `BLAST!` targeting:
  - Target `B` is reachable with `BLAST!` iff `B ≠ A`, `B.alive`, and `effective_distance(A -> B) <= A.weapon_range`.
- **`Mag-Snatch`** checks `effective_distance(A -> B) <= 1`, using `Grav-Bike` / `Cyber-Optic` / `Drift "Ghost-Line" Sato` / `Lyra "Hawkeye" Chen`, **never** weapon range (R04).

### Card Iconography Reference (9 Standard Icons)

| Icon Meaning | Formal Rule |
| :--- | :--- |
| **`BLAST!` icon** (plasma burst) | Counts as a `BLAST!` attack: target must cancel with `DODGE!` effect(s) or lose 1 Power Cell. |
| **`DODGE!` icon** (evasion chevron) | Cancels one `BLAST!` icon aimed at you. |
| **`+1` Power Cell** (emerald cell) | Restore 1 Power Cell (capped at `max_hp`). Applies to caster unless another target line states otherwise. |
| **Extract / Draw card** (claw grabbing card) | If paired with a player target icon: draw 1 **random** card from target's hand OR 1 **chosen** card from target's in-play zone, adding it to your hand. If no player target icon: draw 1 card from top of `Draw Pile`. |
| **Purge / Force discard** (crossed card) | Force target player to discard 1 **random** card from their hand OR 1 **chosen** card from their in-play zone. |
| **Single beacon** (solo silhouette) | Target any **one** player, **regardless of bay distance**. |
| **Station broadcast** (group silhouette) | Affects **all other living** players (excluding the caster), **regardless of bay distance**. Never affects spaced players (R11). |
| **Open reticle** (empty sight) | Target any one living player within **weapon range** (`effective_distance <= weapon_range`). |
| **Numbered reticle (`N`)** | Target any one living player at **`effective_distance <= N`** (`Grav-Bike`/`Cyber-Optic` apply; **weapons do not**). |

*Multi-line cards (e.g., `Cantina Round`):* Each line specifies a separate effect applied together.

---

## 6. Turn Structure & Phase Lifecycle

Turns proceed clockwise among living players, starting with the `Sector Marshal`. Each turn follows this exact sequence:

### Pre-Phase 1: Start-of-Turn Checks
1. **`Antimatter Charge` Check (Always Before `Cryo-Lock`):**
   - Triggers only if `Antimatter Charge` is already in front of the active player when their turn begins (a newly deployed `Antimatter Charge` sits armed for 1 full round).
   - Perform a **`"Scan!"`** (Section 7):
     - **If `2–9 VOID` (inclusive):** Discard `Antimatter Charge` **first** (R14), then apply **3 Power Cell damage** to the active player with `source_player = None` via the Damage Pipeline (Section 8). If the player is spaced, **their turn ends immediately** (skip `Cryo-Lock` and Phases 1–3).
     - **Otherwise:** Pass `Antimatter Charge` clockwise to the **next living player** (do not discard it).
2. **`Cryo-Lock` Check (if active player is still alive and has `Cryo-Lock` in front of them):**
   - Perform a **`"Scan!"`** (Section 7).
   - Discard `Cryo-Lock` immediately regardless of result:
     - **If `PULSE`:** The player thaws out and proceeds normally to Phase 1.
     - **Otherwise:** **Skip Phases 1, 2, and 3 entirely** (no drawing, no playing cards, no Phase 3 excess discard). Turn passes immediately clockwise to the next living player.
   - **While Cryo-Locked (R15):** A locked player remains a legal target for all cards and can still play out-of-turn responses (`DODGE!`, `Synth-Brew` on lethal damage, `Quickdraw`/`Drone Raid` discards, `Doc "Patchwork" Mercer` on lethal damage). On their own turn, a locked player may play `Synth-Brew` **only** if losing their last Power Cell (e.g., from `Antimatter Charge` detonating before the `Cryo-Lock` check).

### Phase 1: Draw Phase
- Draw **2 cards** from the top of the `Draw Pile` into the active player's hand (modified by `Nova "Double-Down" Reyes`, `Sable "Siphon" Cross`, `Orin "Stargazer" Pike`, or `Rico "Junkyard" Dax`; see Section 11).

### Phase 2: Play Phase
- Play **0 or more cards** sequentially from hand, respecting all Phase 2 Play Limitations (Section 4) and the Sequential Resolution Invariant (R13).
- **Brown-bordered action cards** resolve their effect and go to the `Discard Pile`.
- **Blue-bordered gear/hazard cards** are placed face up in front of the active player (exception: **`Cryo-Lock`** is placed face up in front of another living player who is not the `Sector Marshal`).
- If the active player is spaced during their own turn (e.g., losing a self-initiated `Quickdraw`), Phases 2 and 3 end immediately.

### Phase 3: Discard Phase
- If `len(active_player.hand) > active_player.hp`, the active player discards excess cards of their choice down to exactly `active_player.hp` (player chooses the discard order).
- Turn passes clockwise to the next living player.

---

## 7. The `"Scan!"` Mechanic & Telemetry Channels

Every playing card carries a **Telemetry Channel** and **Signal Rank** in its bottom-left corner:
- **4 Telemetry Channels:** `PULSE` (magenta), `CREDIT` (amber), `VOID` (cyan/black), `CIRCUIT` (violet/steel).
- **Warm Signal Group:** `PULSE` or `CREDIT`.
- **Signal Rank Ordering (low to high):** **`2 < 3 < 4 < 5 < 6 < 7 < 8 < 9 < 10 < J < Q < K < A`**.

Whenever a card or ability instructs a player to **`"Scan!"`**:
1. Flip the top card of the `Draw Pile` face up (reshuffling `Discard Pile` first if empty).
2. Read the bottom-left Telemetry Channel and Signal Rank.
3. Discard the flipped card onto the `Discard Pile` **without** applying its normal card effect.

### `"Scan!"` Trigger Conditions (Fresh 80-Card Deck)

| Card / Ability | Condition | Matching Cards | Exact Odds (Fresh Deck) | Effect on Match |
| :--- | :--- | :---: | :---: | :--- |
| **`Holo-Decoy`** / **`Mirage-7`** | Channel is **`PULSE`** | 20 / 80 | **25.0%** | Counts as `1 DODGE!` against a `BLAST!` icon |
| **`Cryo-Lock`** | Channel is **`PULSE`** | 20 / 80 | **25.0%** | Thaw out; take turn normally |
| **`Antimatter Charge`** | Channel is **`VOID`** AND rank in **`2–9`** | 10 / 80 | **12.5%** | Detonates! Discard charge, take 3 damage (`source = None`) |
| **`Nova "Double-Down" Reyes`** *(Phase 1 check, not a true `"Scan!"`)* | 2nd drawn card is **`PULSE`** or **`CREDIT`** (Warm Signal) | 40 / 80 | **50.0%** | Reveal 2nd card (keep it in hand) and draw 1 extra card (hidden) |

### `Ace "Quantum" Bellamy` Override
Whenever **`Ace "Quantum" Bellamy`** is required to `"Scan!"`, he flips **2 cards** from the top of the `Draw Pile`, chooses whichever flipped card's result he prefers, and discards **both** cards to the `Discard Pile`. *(See Section 14.3 for discard ordering and 1-card deck reshuffle convention.)*

---

## 8. Damage, Defense, Survival & Spacing Resolution Pipeline

Every attack and damage event executes through the following deterministic 6-stage pipeline.

### Stage 1: Attack Cancellation
*Applies **only** to `BLAST!`-icon attacks (`BLAST!` and `Turret Sweep`). Skipped entirely for `Drone Raid`, `Quickdraw`, and `Antimatter Charge`.*

1. Determine `required_dodge`:
   - `2` if the attack is a **`BLAST!` card** played by **`Brutus "Twin-Core" Hale`**.
   - `1` otherwise (including **`Turret Sweep`** played by `Brutus "Twin-Core" Hale` — R19).
2. **Optional `Holo-Decoy` Checks:** The target may invoke each **distinct** decoy source at most once:
   - Real `Holo-Decoy` card in play: up to 1 `"Scan!"` check.
   - `Mirage-7` innate ability: up to 1 `"Scan!"` check.
   - A single `Holo-Decoy` may **never** `"Scan!"` twice (R02).
   - Each `"Scan!"` matching **`PULSE`** decrements `required_dodge` by `1`. Stop immediately if `required_dodge == 0`.
3. **Optional `DODGE!` Cards from Hand:** If `required_dodge > 0`, the target may play `DODGE!` card(s) from hand (or `BLAST!` card(s) if `Vex "Switchblade" Korr`) to decrement `required_dodge` to `0`. *(See Section 14.5 regarding partial `DODGE!` plays against `Brutus "Twin-Core" Hale`.)*
4. If `required_dodge == 0`, the attack is **cancelled**; proceed directly to Stage 6.

### Stage 2: Apply Damage
- Subtract `dmg` from `target.hp` (`dmg = 1` for `BLAST!`, `Turret Sweep`, `Drone Raid`, `Quickdraw`; `dmg = 3` for `Antimatter Charge`).
- Note: For `Antimatter Charge`, the charge card has **already** been placed in the `Discard Pile` prior to this stage (R14).

### Stage 3: Lethal Survival Check
*Executes **only** if `target.hp <= 0`.*

- The target may immediately perform any combination of the following until `target.hp >= 1`:
  - Play **`Synth-Brew`** from hand (`+1` Power Cell per card **only if `alive_count > 2`**; during **2-player Last-Call Lockdown**, `alive_count == 2`, `Synth-Brew` has **no effect** — R25).
  - Activate **`Doc "Patchwork" Mercer`**'s ability (discard 2 hand cards per `+1` Power Cell; **remains active even during 2-player Last-Call Lockdown** — R26).
- **`Cantina Round` is forbidden here**, even if it is the target's own turn (R10).
- **Multi-damage example:** If a player at `2` Power Cells takes `3` damage from `Antimatter Charge` (`hp = -1`), playing `1 Synth-Brew` brings `hp` to `0` (still spaced); playing `2 Synth-Brews` brings `hp` to `1` (survives).
- **`Jax "Scrapper" Vance` and `Kael "Pickpocket" Solis` do NOT draw before surviving** (R17).

### Stage 4: Survival Triggers
*Executes **only** if `target.hp >= 1` after Stage 3.*

- **`Jax "Scrapper" Vance`:** Draws **`dmg` cards** from the `Draw Pile` (i.e., **3 cards** if he survived `Antimatter Charge` — R24).
- **`Kael "Pickpocket" Solis`:** If `source_player != None` AND `source_player != target`, steals up to **`dmg` random cards** from `source_player`'s hand (as many as available). Does **not** trigger on `Antimatter Charge` (`source_player == None`) or on a **`Quickdraw`** initiated by `Kael "Pickpocket" Solis` (`source_player == target` — R21).

### Stage 5: Spacing Sequence (Elimination)
*Executes **only** if `target.hp <= 0` after Stage 3.*

1. **Mark Spaced & Reveal Role:** Set `target.alive = False` (sealing their docking bay, removing `target` from `alive_ring`, and updating bay distances) and reveal `target.role` face up.
2. **Evaluate Win Conditions Immediately:** Check Section 2. If any faction has won, **terminate the match immediately**.
3. **Transfer or Discard Spaced Player's Cards** *(detonated `Antimatter Charge` is already discarded — R14)*:
   - **If a living `Valkor the Scavenger` exists** (and `target ≠ Valkor the Scavenger`): Move **all** cards from `target.hand` and `target.in_play` (including equipped weapon, `Holo-Decoy`, `Grav-Bike`, `Cyber-Optic`, `Cryo-Lock`, undetonated `Antimatter Charge`) into **`Valkor the Scavenger`'s hand**. *(If `Valkor` is the `Sector Marshal` who spaced an `Undercover Agent`, this transfer completes **before** Step 5.4 — R18.)*
   - **Otherwise:** Move all cards from `target.hand` and `target.in_play` to the `Discard Pile` in the **exact order chosen by the spaced player** (R07).
4. **Apply Attribution Bounties & Purges:**
   - Definition of `source_player`:
     - `BLAST!`, `Turret Sweep`, `Drone Raid` → the player who played that card (R05).
     - `Quickdraw` → the player who **played the `Quickdraw` card** (even if the caster lost the showdown — R21, R23).
     - `Antimatter Charge` → `None` (no player source).
   - **3-Card Guild Bounty:** If `target.role == SyndicateRaider` AND `source_player != None` AND `source_player != target` AND `source_player.alive`, `source_player` immediately draws **3 cards** from the `Draw Pile`. *(Applies even if `source_player` is another `Syndicate Raider`. Does **not** trigger if a `Syndicate Raider` plays `Quickdraw` and loses — R23.)*
   - **Internal Affairs Purge:** If `target.role == UndercoverAgent` AND `source_player != None` AND `source_player.role == SectorMarshal` AND `source_player.alive`, the `Sector Marshal` immediately discards **all** cards in their `hand` and `in_play` (including cards just collected from that Agent if the Marshal is `Valkor the Scavenger` — R18).

### Stage 6: Post-Card Resolution Triggers
- Once the **entire** resolving card/effect concludes (e.g., after a `Quickdraw` ends, not mid-`Quickdraw` — R22), check **`Echo "Fast-Hands" Vale`**: if she is alive and `len(echo.hand) == 0`, she immediately draws 1 card from the `Draw Pile`. *(See Section 14.4 for the generalized resolution boundary.)*

---

## 9. Complete Playing Card Reference (22 Unique Card Types)

### A. Blue-Bordered Gear & Hazard Cards (10 Types — Stay In Play)

| Card | Qty | Range / Effect | Placement & Key Rules |
| :--- | :---: | :--- | :--- |
| **`Pulse SMG`** | 2 | Weapon, Range **`1`** | Replaces `Sidearm Mk.I` or current weapon. Allows firing **any number of `BLAST!` cards per turn** at targets within bay distance `1`. |
| **`Plasma Pistol`** | 3 | Weapon, Range **`2`** | Replaces `Sidearm Mk.I` or current weapon. |
| **`Ion Carbine`** | 1 | Weapon, Range **`3`** | Replaces `Sidearm Mk.I` or current weapon. |
| **`Gauss Rifle`** | 1 | Weapon, Range **`4`** | Replaces `Sidearm Mk.I` or current weapon. |
| **`Rail-Sniper`** | 1 | Weapon, Range **`5`** | Replaces `Sidearm Mk.I` or current weapon. |
| **`Holo-Decoy`** | 2 | Defensive Gear | When targeted by a `BLAST!` icon (`BLAST!` or `Turret Sweep`), `"Scan!"` once: **`PULSE`** counts as `1 DODGE!`. Cannot `"Scan!"` twice per attack (R02). Ineffective against `Drone Raid`, `Quickdraw`, and `Antimatter Charge`. |
| **`Grav-Bike`** | 2 | Distance Gear | Other players see you at `effective_distance +1` (asymmetric). Does not change how you see others. Stacks with `Drift "Ghost-Line" Sato`. |
| **`Cyber-Optic`** | 1 | Distance Gear | You see all other players at `effective_distance -1`, minimum `1` (asymmetric). Does not change how others see you. Stacks with `Lyra "Hawkeye" Chen`. |
| **`Cryo-Lock`** | 3 | Status (Offensive) | Played face up in front of **any other living player except the `Sector Marshal`** (Command Override) regardless of bay distance, provided they do not already have `Cryo-Lock` in play. Cannot target self. Resolved before Phase 1 (after `Antimatter Charge`): `"Scan!"` **`PULSE`** thaws out, else skip entire turn; discarded either way. |
| **`Antimatter Charge`** | 1 | Status (Delayed Hazard) | Deployed face up in front of **yourself**. Stays armed for 1 full round. At start of your next turn (before `Cryo-Lock`), `"Scan!"`: **`2–9 VOID`** detonates (discard first, then take 3 damage, `source = None`); else pass clockwise to next living player. Can be removed early by `Mag-Snatch` or `Sabotage` without `"Scan!"`. |

### B. Brown-Bordered Action Cards (12 Types — Play & Discard)

| Card | Qty | Target | Out of Turn? | Effect & Exact Rules |
| :--- | :---: | :--- | :---: | :--- |
| **`BLAST!`** | 25 | 1 living other player within `weapon_range` | Only as `DODGE!` (`Vex`) or discard (`Quickdraw`/`Drone Raid`) | Deals 1 `BLAST!`-icon attack through Section 8 pipeline. Subject to 1-`BLAST!`/turn limit unless `Pulse SMG` or `Kidd "Trigger-Loop" Zero`. Discarded even if cancelled. |
| **`DODGE!`** | 12 | Self (response) | **Yes** | Cancels 1 `BLAST!`-icon attack aimed at you. Cannot cancel `Drone Raid`, `Quickdraw`, or `Antimatter Charge`. *(Cannot be played on your turn except as `BLAST!` by `Vex "Switchblade" Korr`.)* |
| **`Synth-Brew`** | 6 | Self | **Lethal hit only** | Restores `+1` Power Cell (capped at `max_hp`). **Last-Call Lockdown:** no effect when `alive_count == 2`, though still legally playable on your turn (R25) and playable at full HP for no effect (R16). Out of turn: playable **only** when reduced to `hp <= 0` (must restore `hp >= 1` to survive). Cannot heal other players. |
| **`Cantina Round`** | 1 | All living players (incl. caster) | **No** (R10) | Every living player restores `+1` Power Cell (capped at `max_hp`). Works when `alive_count == 2` on your turn (R09). Never revives spaced players (R11). Cannot save from lethal damage even on your own turn (R10). |
| **`Cargo Shuttle`** | 2 | Self | No | Draw 2 cards from the top of `Draw Pile`. |
| **`Smuggler's Haul`** | 1 | Self | No | Draw 3 cards from the top of `Draw Pile`. |
| **`Black Market`** | 2 | All living players | No | Reveal `alive_count` cards face up from top of `Draw Pile`. Starting with caster and proceeding clockwise, each living player drafts 1 revealed card into their hand. |
| **`Mag-Snatch`** | 4 | 1 living other player at `effective_distance <= 1` | No | Caster extracts either 1 **random** card from target's hand OR 1 **specific** face-up card in play (including weapon, `Cryo-Lock`, or `Antimatter Charge`) and adds it to caster's hand. Target must have ≥ 1 card in hand or in play. Weapons do **not** extend range (R04). |
| **`Sabotage`** | 4 | Any 1 living player (any bay distance) | No | Caster forces target to discard 1 card via remote EMP: caster chooses either 1 **random** card from target's hand OR 1 **specific** face-up card in play (including weapon, `Cryo-Lock`, or `Antimatter Charge`). Target must have ≥ 1 card in hand or in play. *(See Section 14.2 for self-targeting.)* |
| **`Turret Sweep`** | 1 | All other living players (any bay distance) | No | Fires a 1-damage `BLAST!`-icon attack at every other living player clockwise starting left of caster. **Not** a `BLAST!` card (no 1/turn limit — R03). Blocked by `Holo-Decoy` / **1** `DODGE!` even from `Brutus "Twin-Core" Hale` (R19). Caster is attribution source (R05). |
| **`Drone Raid`** | 2 | All other living players (any bay distance) | No | Every other living player clockwise starting left of caster must discard a `BLAST!` card (or `DODGE!` for `Vex "Switchblade" Korr`) to shoot down the drones, or take 1 damage via Section 8 Stages 2–5. `DODGE!` and `Holo-Decoy` do **not** work. Caster is attribution source (R05). |
| **`Quickdraw`** | 3 | 1 living other player (any bay distance) | No | Challenged player may discard a `BLAST!` card; if they do, caster may discard a `BLAST!` card, alternating until one player fails to discard and takes 1 damage via Section 8 Stages 2–5. `DODGE!` and `Holo-Decoy` do **not** work. `Vex "Switchblade" Korr` may discard `DODGE!` as `BLAST!` (R20). Discarded `BLAST!`s do **not** count toward 1-`BLAST!`/turn limit (R06). **The player who played `Quickdraw` is always `source_player`** (R21, R23). |

---

## 10. Canonical 103-Card Manifest (Exact 80-Card Playing Deck)

Every card's exact copy count, Telemetry Channel, and Signal Rank preserves balanced `20 / 20 / 20 / 20` probability math.

### Blue-Bordered Gear & Hazard Cards (17)

| Card | Qty | Exact Telemetry Channels & Ranks | Range / Type |
| :--- | :---: | :--- | :--- |
| `Holo-Decoy` | 2 | `Q VOID, K VOID` | Gear (matches `PULSE`) |
| `Antimatter Charge` | 1 | `2 PULSE` | Hazard (detonates on `2–9 VOID`) |
| `Cryo-Lock` | 3 | `4 PULSE, 10 VOID, J VOID` | Status (thaws on `PULSE`) |
| `Grav-Bike` | 2 | `8 PULSE, 9 PULSE` | Gear (`+1` bay distance) |
| `Cyber-Optic` | 1 | `A VOID` | Gear (`-1` bay distance) |
| `Pulse SMG` | 2 | `10 VOID, 10 CIRCUIT` | Weapon (Range 1) |
| `Plasma Pistol` | 3 | `J CIRCUIT, Q CIRCUIT, K VOID` | Weapon (Range 2) |
| `Ion Carbine` | 1 | `K CIRCUIT` | Weapon (Range 3) |
| `Gauss Rifle` | 1 | `A CIRCUIT` | Weapon (Range 4) |
| `Rail-Sniper` | 1 | `8 VOID` | Weapon (Range 5) |
| **Subtotal (Blue)** | **17** | | |

### Brown-Bordered Action Cards (63)

| Card | Qty | Exact Telemetry Channels & Ranks |
| :--- | :---: | :--- |
| `BLAST!` | 25 | `A VOID`, `2–A CREDIT`, `2–9 CIRCUIT`, `Q–A PULSE` |
| `DODGE!` | 12 | `10–A CIRCUIT`, `2–8 VOID` |
| `Synth-Brew` | 6 | `6–J PULSE` |
| `Sabotage` | 4 | `K PULSE, 9–J CREDIT` |
| `Mag-Snatch` | 4 | `J PULSE, Q PULSE, A PULSE, 8 CREDIT` |
| `Quickdraw` | 3 | `Q CREDIT, J VOID, 8 CIRCUIT` |
| `Black Market` | 2 | `9 CIRCUIT, Q VOID` |
| `Drone Raid` | 2 | `K CREDIT, A CREDIT` |
| `Cargo Shuttle` | 2 | `9 VOID, 9 VOID` |
| `Turret Sweep` | 1 | `10 PULSE` |
| `Cantina Round` | 1 | `5 PULSE` |
| `Smuggler's Haul` | 1 | `3 PULSE` |
| **Subtotal (Brown)** | **63** | |

### Non-Deck Cards (23)
- **Character Cards:** **16** (1 copy each — see Section 11).
- **Role Cards:** **7** (`1 Sector Marshal`, `2 Undercover Agent`, `3 Syndicate Raider`, `1 Lone Ghost`).
- **Grand Total:** `17 + 63 + 16 + 7 =` **103 cards**.

### Verified Telemetry Distribution (80 Playing Cards)
- **`VOID`:** **20** cards (`25.0%`)
- **`PULSE`:** **20** cards (`25.0%`) — `Holo-Decoy` / `Cryo-Lock` hit rate
- **`CIRCUIT`:** **20** cards (`25.0%`)
- **`CREDIT`:** **20** cards (`25.0%`)
- **Warm Signal (`PULSE` + `CREDIT`):** **40** cards (`50.0%`) — `Nova "Double-Down" Reyes` bonus-draw rate
- **`Antimatter Charge` Triggers (`2–9 VOID`):** **10** cards (`12.5%`): `DODGE!` (`2–8 VOID`, 7) + `Rail-Sniper` (`8 VOID`, 1) + `Cargo Shuttle` (`9 VOID`, 2)

---

## 11. Complete 16-Character Reference

*Note: All listed Power Cell values are base ratings; add `+1` Power Cell if the player is the `Sector Marshal`.*

| Character | Base HP | Hook / Timing | Archetype & Exact Ability Rules |
| :--- | :---: | :--- | :--- |
| **`Jax "Scrapper" Vance`** | 4 | Damage Stage 4 | *Emergency loot-feed.* Draws `dmg` cards from `Draw Pile` whenever he loses Power Cells **and survives** (3 cards on survived `Antimatter Charge`, R24). Does **not** draw before lethal `Synth-Brew` check (R17). |
| **`Nova "Double-Down" Reyes`** | 4 | Phase 1 | *Cantina card-shark.* Draws 1st card hidden, draws and **reveals** 2nd card (keeps it in hand — not discarded). If 2nd card is a **Warm Signal** (`PULSE` or `CREDIT`), draws a 3rd card (hidden). |
| **`Vex "Switchblade" Korr`** | 4 | Play & Response | *Kinetic-shield gunslinger.* May use `BLAST!` cards as `DODGE!` cards and `DODGE!` cards as `BLAST!` cards. May discard `DODGE!` as `BLAST!` in `Quickdraw` (R20) and `Drone Raid`. Playing a `DODGE!` as a `BLAST!` **still consumes** her 1-`BLAST!`/turn limit (unless `Pulse SMG`). |
| **`Kael "Pickpocket" Solis`** | 3 | Damage Stage 4 | *Micro-drone thief.* Whenever he loses Power Cells **and survives** from a card played by another player, steals up to `dmg` random cards from that player's hand. Does **not** draw before lethal `Synth-Brew` check (R17), on `Antimatter Charge`, or when losing a `Quickdraw` he initiated (R21). If attacker has 0 cards, steals 0. |
| **`Sable "Siphon" Cross`** | 4 | Phase 1 | *Tele-hacker.* May take her 1st Phase 1 card randomly from another living player's non-empty hand (else from `Draw Pile`); always draws 2nd card from `Draw Pile`. |
| **`Mirage-7`** | 4 | Attack Stage 1 | *Hologram android.* Counts as having an innate `Holo-Decoy` at all times. Stacks with 1 real `Holo-Decoy` card in play for **2 independent `"Scan!"` attempts** (even against `Brutus "Twin-Core" Hale`). |
| **`Orin "Stargazer" Pike`** | 4 | Phase 1 | *Jump-navigator.* Looks at top **3** cards of `Draw Pile`, chooses **2** to add to hand, and returns the remaining **1** face down to the top of `Draw Pile`. |
| **`Ace "Quantum" Bellamy`** | 4 | `"Scan!"` | *Probability gambler.* Whenever required to `"Scan!"`, flips **2** cards, selects preferred result, and discards both. *(See Section 14.3 for discard order and 1-card reshuffle.)* |
| **`Drift "Ghost-Line" Sato`** | 3 | Distance | *Zero-G racer.* Counts as having an innate `Grav-Bike` at all times (`+1` to bay distance others see him). Stacks with 1 real `Grav-Bike` card (`+2` total). |
| **`Rico "Junkyard" Dax`** | 4 | Phase 1 | *Scrap-rat mechanic.* May take his 1st Phase 1 card from the top of the non-empty `Discard Pile` (else from `Draw Pile`); always draws 2nd card from `Draw Pile`. |
| **`Lyra "Hawkeye" Chen`** | 4 | Distance | *Bionic sharpshooter.* Counts as having an innate `Cyber-Optic` at all times (`-1` to bay distance she sees others, min `1`). Stacks with 1 real `Cyber-Optic` card (`-2` total, min `1`). |
| **`Doc "Patchwork" Mercer`** | 4 | Any time / Stage 3 | *Back-alley cyber-doc.* Repeatable: discard **2** hand cards to restore **`+1` Power Cell** (up to `max_hp`). Usable **outside his turn like `Synth-Brew`** — i.e., on lethal damage (R26). Unlike `Synth-Brew`, **still works during 2-player Last-Call Lockdown**. Cannot combine with Phase 3 excess discards. *(See Section 14.5 for full-HP rule.)* |
| **`Brutus "Twin-Core" Hale`** | 4 | Attack Stage 1 | *Twin-linked plasma bruiser.* Targets need **2 `DODGE!` effects** to cancel his **`BLAST!` cards** (each successful `Holo-Decoy` `"Scan!"` counts as `1`). Does **not** apply to **`Turret Sweep`** (only 1 `DODGE!` required — R19). |
| **`Echo "Fast-Hands" Vale`** | 4 | Post-Resolution Stage 6 | *Auto-loader rig specialist.* Whenever her hand becomes empty (`len(hand) == 0`), immediately draws 1 card from `Draw Pile`. During a `Quickdraw`, waits until the `Quickdraw` ends before drawing (R22). *(See Section 14.4 for generalized boundary.)* |
| **`Valkor the Scavenger`** | 4 | Spacing Stage 5.3 | *Salvage captain.* Whenever another character is spaced, takes **all** remaining cards from their hand and in-play zone into his hand. Does **not** receive a detonated `Antimatter Charge` (R14). If `Valkor` is the `Sector Marshal` spacing an `Undercover Agent`, he collects first and then purges everything (R18). |
| **`Kidd "Trigger-Loop" Zero`** | 4 | Phase 2 | *Overclocked synth-slinger.* May play **any number of `BLAST!` cards** during his turn (using his full equipped weapon range, not limited to bay distance `1`). |

---

## 12. Information Visibility & Communication Rules

### Visibility Matrix (for Digital Engines / AI State Masking)

| Data Element | Visible to Owner | Visible to Other Living Players | Visible to Spaced Players |
| :--- | :---: | :---: | :---: |
| `Sector Marshal` Role | Yes | Yes | Yes |
| Non-`Sector Marshal` Role (while alive) | Yes | **Hidden** | **Hidden** |
| Spaced Player's Role | Yes | Yes | Yes |
| Character Card & Abilities | Yes | Yes | Yes |
| Current HP & Max HP (Power Cells) | Yes | Yes | Yes |
| Hand Card Identities | Yes | **Hidden** | **Hidden** |
| Hand Card Count | Yes | Yes | Yes |
| In-Play Blue Cards & Weapon | Yes | Yes | Yes |
| `Draw Pile` Order | **Hidden** | **Hidden** | **Hidden** |
| `Draw Pile` Count | Yes | Yes | Yes |
| `Discard Pile` (All Cards & Order) | Yes | Yes | Yes |
| `Orin "Stargazer" Pike` Returned Card | Yes | **Hidden** | **Hidden** |
| `Nova "Double-Down" Reyes` 2nd Drawn Card | Yes | **Yes** (revealed on draw) | Yes |

### Station Comms & Table Talk (R01)
- Discussion, accusation, deduction, and bluffing are allowed at all times.
- **Restriction:** Players may **not** ask questions directly related to the playing of cards (e.g., asking the `Sector Marshal` whether they are allowed to play a `Turret Sweep`).

---

## 13. Rules Adjudication Reference (R01–R26)

| ID | Summary Ruling | Spec Section |
| :---: | :--- | :--- |
| **R01** | Table talk allowed; cannot ask questions directly about playing cards. | §12 |
| **R02** | Against `Brutus "Twin-Core" Hale`, a `Holo-Decoy` may `"Scan!"` once (never twice); `PULSE` + 1 `DODGE!` avoids the shot. | §8 (Stage 1), §9, §11 |
| **R03** | You can play `BLAST!` and `Turret Sweep` in the same turn (`Turret Sweep` is not a `BLAST!` card). | §4, §9 |
| **R04** | Weapons never extend `Mag-Snatch` distance; only `Grav-Bike`/`Cyber-Optic`/`Drift`/`Lyra` do. | §5, §9 |
| **R05** | Caster of `Turret Sweep` or `Drone Raid` is responsible for spacing (bounties & purges apply). | §8 (Stage 5.4), §9 |
| **R06** | `BLAST!` cards discarded in a `Quickdraw` do not count toward the 1-`BLAST!`/turn limit. | §4, §9 |
| **R07** | Spaced player chooses the order their cards enter the `Discard Pile`. | §8 (Stage 5.3) |
| **R08** | Role and Character cards are never affected by any playing card. | §2 |
| **R09** | `Cantina Round` can be played with 2 players alive (on your turn only). | §9 |
| **R10** | `Cantina Round` cannot be played out of turn or when losing your last Power Cell, even on your own turn. | §8 (Stage 3), §9 |
| **R11** | Spaced players do not regain Power Cells from `Cantina Round`. | §5, §9 |
| **R12** | No voluntary discarding of hand or in-play cards (only `Doc "Patchwork" Mercer` discards 2 to restore 1 HP). | §4 |
| **R13** | Cannot play a card while another card's effect is still resolving (e.g., mid-`Black Market`). | §4 |
| **R14** | Detonated `Antimatter Charge` is discarded before spacing; `Valkor the Scavenger` does not receive it. | §6, §8 (Stage 5.3), §11 |
| **R15** | A Cryo-Locked player may play `Synth-Brew` on their turn only if losing their last Power Cell. | §6 |
| **R16** | `Synth-Brew` may be played at full Power Cells (simply has no effect). | §9 |
| **R17** | `Jax "Scrapper" Vance` / `Kael "Pickpocket" Solis` do not draw on lethal hit unless they first survive via `Synth-Brew`. | §8 (Stages 3–4), §11 |
| **R18** | `Valkor the Scavenger` as `Sector Marshal` spacing an `Undercover Agent` collects the Agent's cards **first**, then purges everything. | §8 (Stages 5.3–5.4), §11 |
| **R19** | `Brutus "Twin-Core" Hale`'s 2-`DODGE!` rule does **not** apply to `Turret Sweep` (only 1 `DODGE!` needed). | §8 (Stage 1), §9, §11 |
| **R20** | `Vex "Switchblade" Korr` may discard `DODGE!` cards as `BLAST!` cards during a `Quickdraw`. | §9, §11 |
| **R21** | If `Kael "Pickpocket" Solis` plays a `Quickdraw` and loses, he does **not** steal a card (he played the `Quickdraw`). | §8 (Stage 4), §9, §11 |
| **R22** | If `Echo "Fast-Hands" Vale` plays `Quickdraw` as her last card, she waits until the `Quickdraw` ends before drawing. | §8 (Stage 6), §11 |
| **R23** | If a `Syndicate Raider` plays a `Quickdraw` and loses, **no one** draws the 3-card Guild Bounty. | §8 (Stage 5.4), §9 |
| **R24** | `Jax "Scrapper" Vance` draws **3 cards** if hit by `Antimatter Charge` and he survives. | §8 (Stage 4), §11 |
| **R25** | `Synth-Brew` may be played with only 2 players alive (Last-Call Lockdown), with **no effect**. | §8 (Stage 3), §9 |
| **R26** | `Doc "Patchwork" Mercer` may use his ability outside his turn, *"like `Synth-Brew`"*. | §8 (Stage 3), §11 |

---

## 14. Engine Conventions for Unspecified Micro-Edge Cases

The following **6 micro-edge cases** are defined here as **configurable engine defaults** to keep a digital rules engine strictly deterministic:

1. **Sequential Clockwise Evaluation for Multi-Target Cards (`Turret Sweep`, `Drone Raid`):**
   - *Default:* Resolve targets one at a time in clockwise order starting with the living player to the caster's left. Apply defense, damage, survival (`Synth-Brew`/`Doc "Patchwork" Mercer`), spacing, win-condition check, and bounty/purge **immediately** before advancing to the next target.
   - *Consequence:* If 3 players remain and the 1st target is spaced, `alive_count` drops to `2` immediately (activating **Last-Call Lockdown** and disabling `Synth-Brew` for the 2nd target). If the `Sector Marshal` is spaced before the last `Syndicate Raider` resolves, the match ends immediately with a Syndicate Raider win.

2. **`Sabotage` Self-Targeting:**
   - *Default:* **Allowed.** The caster may target themselves (choosing a face-up in-play card or a random card from hand). Note that `Cryo-Lock` is never on a player's own board during Phase 2, and `BLAST!`, `Mag-Snatch`, `Quickdraw`, and `Cryo-Lock` **never** allow self-targeting.

3. **`Ace "Quantum" Bellamy` Discard Ordering & 1-Card Deck Reshuffle:**
   - *Default (Discard Order):* After picking the preferred result of the 2 flipped cards, `Ace "Quantum" Bellamy` chooses which of the 2 discarded cards lands on **top** of the `Discard Pile` (relevant for `Rico "Junkyard" Dax`).
   - *Default (1-Card Draw Pile):* If only 1 card remains in `Draw Pile` before flipping 2 cards, hold the 1st flipped card aside temporarily while reshuffling `Discard Pile` to draw the 2nd card, then discard both after choosing.

4. **`Echo "Fast-Hands" Vale` Generalized Resolution Boundary:**
   - *Default:* Extend R22 consistently to **all** cards: `Echo "Fast-Hands" Vale`'s empty-hand draw trigger is deferred until the currently resolving card/effect completely finishes (so playing her last card as `BLAST!` against `Kael "Pickpocket" Solis` leaves her hand empty when `Kael` steals).

5. **Partial `DODGE!` vs. `Brutus "Twin-Core" Hale` & `Doc "Patchwork" Mercer` at Full HP:**
   - *Default (`Brutus "Twin-Core" Hale`):* A target may **not** discard a single `DODGE!` against `Brutus "Twin-Core" Hale`'s `BLAST!` unless total `DODGE!` effects (including any successful `Holo-Decoy` `"Scan!"`) reach `2` to cancel the shot.
   - *Default (`Doc "Patchwork" Mercer`):* `Doc "Patchwork" Mercer` may activate his ability **only** when `hp < max_hp` (consistent with R12's restriction against voluntary discarding and restoring a Power Cell).

6. **Resolving-Slot Discard Timing & Total 80-Card Exhaustion:**
   - *Default (Resolving Slot):* When a brown card is played, it sits in a temporary `resolving` slot and enters the `Discard Pile` upon completing resolution (preventing `Cargo Shuttle` / `Smuggler's Haul` from being reshuffled and redrawn by their own effect).
   - *Default (Complete Exhaustion):* If both `Draw Pile` and `Discard Pile` are simultaneously empty (all 80 playing cards held in hands or in play), any draw returns `0` cards without error, and any `"Scan!"` check fails to match its trigger condition (`Holo-Decoy` fails, `Cryo-Lock` remains locked, `Antimatter Charge` passes).

---

## 15. Visual Identity & UI Guidelines

### Color Palette Tokens

| Token Name | Hex | Primary Usage |
| :--- | :---: | :--- |
| **Void Indigo** | `#0B0E1A` | Deep space canvas, Ring-9 station backdrop, HUD surfaces |
| **Pulse Magenta** | `#FF2E97` | `PULSE` telemetry channel, `Holo-Decoy` glows, `Sector Marshal` threat alerts |
| **Cyber Cyan** | `#00F0FF` | `VOID` channel highlights, blue gear card borders, `Cryo-Lock` frost effects, range reticles |
| **Credit Amber** | `#FFB800` | `CREDIT` telemetry channel, warm action card borders, Guild Bounty indicators |
| **Circuit Violet** | `#8B5CF6` | `CIRCUIT` telemetry channel, secondary UI accents, EMP `Sabotage` beams |

### Orbital HUD Layout (Ring-9)
- **Circular Docking Ring:** Living players occupy evenly spaced docking bay nodes around a stylized Ring-9 central reactor/star map (`Draw Pile` and face-up `Discard Pile` anchored at the center).
- **Dynamic Range Arcs:** On hovering a `BLAST!` or `Mag-Snatch` card, draw glowing targeting arcs from the active bay to valid targets, clearly showing live `Grav-Bike` (`+1`) and `Cyber-Optic` (`-1`) modifiers.
- **Bay Sealing Animation:** When a player is spaced, their docking bay shutters shut and smoothly collapses out of the ring so remaining bays visibly tighten closer.

### Card Styling & Micro-Feedback
- **Blue-Bordered Gear & Hazard Cards:** High-contrast `#00F0FF` edge glow with clean vector blueprint silhouettes and a bold weapon range badge (`1`–`5`) inside the reticle corner.
- **Brown/Amber-Bordered Action Cards:** Warm `#FFB800` / bronze distressed frame evoking pulp space-western bounty posters.
- **Telemetry Badges:** Distinct crisp icon shapes + color coding in the bottom-left corner so colorblind players can distinguish `PULSE`, `CREDIT`, `VOID`, and `CIRCUIT` instantly by shape alone.
- **Status Effects:**
  - **`Antimatter Charge`:** Pulsing countdown orb that visibly arcs bay-to-bay clockwise when passed.
  - **`Cryo-Lock`:** Translucent holographic frost cage framing the target's bay.
  - **`Holo-Decoy`:** Brief scanline flicker projecting a decoy silhouette when `"Scan!"` triggers.

---

## 16. Appendix: 1:1 Mechanical Traceability (BLAST! ↔ BANG!)

Stable machine-readable identifiers mapping every `BLAST!` element 1:1 to [BANG_GAME_SPEC.md](file:///Users/thakshak/Documents/Projects/bang/BANG_GAME_SPEC.md).

### Roles (`role.*`)
| Engine ID | BLAST! Name | BANG! Equivalent |
| :--- | :--- | :--- |
| `role.marshal` | `Sector Marshal` | `Sheriff` |
| `role.agent` | `Undercover Agent` | `Deputy` |
| `role.raider` | `Syndicate Raider` | `Outlaw` |
| `role.ghost` | `Lone Ghost` | `Renegade` |

### Telemetry Channels (`channel.*`)
| Engine ID | BLAST! Channel | BANG! Suit |
| :--- | :--- | :--- |
| `channel.pulse` | `PULSE` | `♥` (Hearts) |
| `channel.credit` | `CREDIT` | `♦` (Diamonds) |
| `channel.void` | `VOID` | `♠` (Spades) |
| `channel.circuit` | `CIRCUIT` | `♣` (Clubs) |

### Playing Cards (`card.*`) & Innate Board Weapon
| Engine ID | BLAST! Name | BANG! Equivalent | Qty |
| :--- | :--- | :--- | :---: |
| `weapon.innate` | `Sidearm Mk.I` | `Colt .45` | — |
| `card.holo_decoy` | `Holo-Decoy` | `Barrel` | 2 |
| `card.antimatter_charge` | `Antimatter Charge` | `Dynamite` | 1 |
| `card.cryo_lock` | `Cryo-Lock` | `Jail` | 3 |
| `card.grav_bike` | `Grav-Bike` | `Mustang` | 2 |
| `card.cyber_optic` | `Cyber-Optic` | `Scope` | 1 |
| `card.pulse_smg` | `Pulse SMG` | `Volcanic` | 2 |
| `card.plasma_pistol` | `Plasma Pistol` | `Schofield` | 3 |
| `card.ion_carbine` | `Ion Carbine` | `Remington` | 1 |
| `card.gauss_rifle` | `Gauss Rifle` | `Rev. Carabine` | 1 |
| `card.rail_sniper` | `Rail-Sniper` | `Winchester` | 1 |
| `card.blast` | `BLAST!` | `BANG!` | 25 |
| `card.dodge` | `DODGE!` | `Missed!` | 12 |
| `card.synth_brew` | `Synth-Brew` | `Beer` | 6 |
| `card.cantina_round` | `Cantina Round` | `Saloon` | 1 |
| `card.cargo_shuttle` | `Cargo Shuttle` | `Stagecoach` | 2 |
| `card.smugglers_haul` | `Smuggler's Haul` | `Wells Fargo` | 1 |
| `card.black_market` | `Black Market` | `General Store` | 2 |
| `card.mag_snatch` | `Mag-Snatch` | `Panic!` | 4 |
| `card.sabotage` | `Sabotage` | `Cat Balou` | 4 |
| `card.turret_sweep` | `Turret Sweep` | `Gatling` | 1 |
| `card.drone_raid` | `Drone Raid` | `Indians!` | 2 |
| `card.quickdraw` | `Quickdraw` | `Duel` | 3 |

### Characters (`char.*`)
| Engine ID | BLAST! Character | BANG! Equivalent | Base HP |
| :--- | :--- | :--- | :---: |
| `char.jax_vance` | `Jax "Scrapper" Vance` | `Bart Cassidy` | 4 |
| `char.nova_reyes` | `Nova "Double-Down" Reyes` | `Black Jack` | 4 |
| `char.vex_korr` | `Vex "Switchblade" Korr` | `Calamity Janet` | 4 |
| `char.kael_solis` | `Kael "Pickpocket" Solis` | `El Gringo` | 3 |
| `char.sable_cross` | `Sable "Siphon" Cross` | `Jesse Jones` | 4 |
| `char.mirage_7` | `Mirage-7` | `Jourdonnais` | 4 |
| `char.orin_pike` | `Orin "Stargazer" Pike` | `Kit Carlson` | 4 |
| `char.ace_bellamy` | `Ace "Quantum" Bellamy` | `Lucky Duke` | 4 |
| `char.drift_sato` | `Drift "Ghost-Line" Sato` | `Paul Regret` | 3 |
| `char.rico_dax` | `Rico "Junkyard" Dax` | `Pedro Ramirez` | 4 |
| `char.lyra_chen` | `Lyra "Hawkeye" Chen` | `Rose Doolan` | 4 |
| `char.doc_mercer` | `Doc "Patchwork" Mercer` | `Sid Ketchum` | 4 |
| `char.brutus_hale` | `Brutus "Twin-Core" Hale` | `Slab the Killer` | 4 |
| `char.echo_vale` | `Echo "Fast-Hands" Vale` | `Suzy Lafayette` | 4 |
| `char.valkor` | `Valkor the Scavenger` | `Vulture Sam` | 4 |
| `char.kidd_zero` | `Kidd "Trigger-Loop" Zero` | `Willy the Kid` | 4 |
