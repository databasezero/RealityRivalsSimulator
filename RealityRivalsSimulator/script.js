/* Reality Rivals Simulator – Interactive Edition */

// DOM references
const editCastBtn = document.getElementById("editCastBtn");
const startBtn = document.getElementById("startBtn");
const resetBtn = document.getElementById("resetBtn");
const addRivalBtn = document.getElementById("addRivalBtn");
const nextWeekBtn = document.getElementById("nextWeekBtn");
const restartBtn = document.getElementById("restartBtn");

const castEditor = document.getElementById("cast-editor");
const weekScreen = document.getElementById("week-screen");
const finaleScreen = document.getElementById("finale-screen");
const castList = document.getElementById("cast-list");
const playerSelect = document.getElementById("playerSelect");
const weekTitle = document.getElementById("week-title");
const weekEvents = document.getElementById("week-events");
const decisionArea = document.getElementById("decision-area");
const alliancesDisplay = document.getElementById("alliances-display");
const finaleEvents = document.getElementById("finale-events");
const finaleDecision = document.getElementById("finale-decision");

const DEFAULT_STATS = { loyalty: 3, strategy: 3, social: 3, anger: 2, challenge: 3 };
const MAX_RIVALS = 12; // player + 11 NPCs
const FALLBACK_CAST = Array.from({ length: MAX_RIVALS }, (_, index) => ({
  name: `Rival ${index + 1}`,
  challenge: DEFAULT_STATS.challenge,
  loyalty: DEFAULT_STATS.loyalty,
  strategy: DEFAULT_STATS.strategy,
  social: DEFAULT_STATS.social,
  anger: DEFAULT_STATS.anger,
  isPlayer: index === 0,
}));

let editCast = [];
let game = null;

/* ---------- Utility helpers ---------- */
function shuffle(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function randRange(min, max) {
  return Math.random() * (max - min) + min;
}

function deepCloneCast(list) {
  return list.map((rival) => ({
    name: rival.name.trim() || "Rival",
    challenge: clamp(Number(rival.challenge) || DEFAULT_STATS.challenge, 1, 5),
    loyalty: clamp(Number(rival.loyalty) || DEFAULT_STATS.loyalty, 1, 5),
    strategy: clamp(Number(rival.strategy) || DEFAULT_STATS.strategy, 1, 5),
    social: clamp(Number(rival.social) || DEFAULT_STATS.social, 1, 5),
    anger: clamp(Number(rival.anger) || DEFAULT_STATS.anger, 1, 5),
    isPlayer: Boolean(rival.isPlayer),
  }));
}

function createRelationshipMap(roster) {
  const map = new Map();
  roster.forEach((source) => {
    const inner = new Map();
    roster.forEach((target) => {
      if (source === target) return;
      const base = clamp(
        50 + (source.social - 3) * 7 + randRange(-12, 12),
        5,
        95,
      );
      inner.set(target.name, base);
    });
    map.set(source.name, inner);
  });
  return map;
}

function getRelationship(map, sourceName, targetName) {
  const row = map.get(sourceName);
  if (!row) return 40;
  const value = row.get(targetName);
  return typeof value === "number" ? value : 40;
}

function adjustRelationship(map, source, target, delta) {
  if (!map.has(source)) map.set(source, new Map());
  if (!map.has(target)) map.set(target, new Map());
  const rowA = map.get(source);
  const rowB = map.get(target);
  const nextA = clamp((rowA.get(target) ?? 40) + delta, 0, 100);
  const nextB = clamp((rowB.get(source) ?? 40) + delta * 0.75, 0, 100);
  rowA.set(target, nextA);
  rowB.set(source, nextB);
}

function sameAlliance(alliances, nameA, nameB) {
  return alliances.some((alliance) =>
    alliance.members.includes(nameA) && alliance.members.includes(nameB)
  );
}

function removeFromAlliances(alliances, eliminated) {
  const dissolved = [];
  alliances.forEach((alliance) => {
    if (alliance.members.includes(eliminated)) {
      const beforeMembers = [...alliance.members];
      alliance.members = alliance.members.filter((name) => name !== eliminated);
      if (alliance.members.length < 2) {
        dissolved.push(beforeMembers);
      }
    }
  });
  return dissolved;
}

function renderWeekLog(lines) {
  weekEvents.innerHTML = lines.map((line) => `<p>${line}</p>`).join("");
}

function clearDecisionArea(target = decisionArea) {
  target.innerHTML = "";
  if (game) {
    game.awaitingInput = false;
  }
}

function renderAlliancesPanel(alliances) {
  if (!alliances.length) {
    alliancesDisplay.innerHTML = "<p>No active alliances.</p>";
    return;
  }
  alliancesDisplay.innerHTML = alliances
    .map(
      (alliance) => `
        <div class="alliance">
          <strong>Alliance (${alliance.members.length})</strong>
          <p>Members: ${alliance.members.join(", ")}</p>
          <p>Trust: ${Math.round(alliance.trust)}</p>
        </div>`
    )
    .join("");
}

function switchScreen(target) {
  const screens = [castEditor, weekScreen, finaleScreen];
  screens.forEach((screen) => screen.classList.add("hidden"));
  if (target === "cast") castEditor.classList.remove("hidden");
  if (target === "week") weekScreen.classList.remove("hidden");
  if (target === "finale") finaleScreen.classList.remove("hidden");
}

function waitForButton(button) {
  return new Promise((resolve) => {
    const handler = () => {
      button.removeEventListener("click", handler);
      button.classList.add("hidden");
      resolve();
    };
    button.classList.remove("hidden");
    button.addEventListener("click", handler, { once: true });
  });
}

function promptChoice(message, options, target = decisionArea) {
  return new Promise((resolve) => {
    const markup = `
      <p class="decision-text">${message}</p>
      <div class="decision-options">
        ${options
          .map(
            (opt, index) =>
              `<button class="btn option" data-index="${index}">${opt.label}</button>`
          )
          .join("")}
      </div>`;
    target.innerHTML = markup;
    if (game) game.awaitingInput = true;
    Array.from(target.querySelectorAll("button.option")).forEach((button, idx) => {
      button.onclick = () => {
        if (game && !game.awaitingInput) return;
        if (game) game.awaitingInput = false;
        const chosen = options[idx];
        clearDecisionArea(target);
        resolve(chosen.value);
      };
    });
  });
}

function promptMultiSelect(message, options, required, target = decisionArea) {
  return new Promise((resolve) => {
    const markup = `
      <p class="decision-text">${message}</p>
      <div class="checklist">
        ${options
          .map(
            (opt, index) => `
              <label class="check-option">
                <input type="checkbox" value="${opt.value}" data-index="${index}" />
                <span>${opt.label}</span>
              </label>`
          )
          .join("")}
      </div>
      <button class="btn" id="confirmSelection" disabled>Confirm</button>`;

    target.innerHTML = markup;
    if (game) game.awaitingInput = true;
    const checkboxes = Array.from(target.querySelectorAll("input[type='checkbox']"));
    const confirmBtn = target.querySelector("#confirmSelection");

    const update = () => {
      const selected = checkboxes.filter((box) => box.checked);
      confirmBtn.disabled = selected.length !== required;
    };

    checkboxes.forEach((box) => {
      box.onchange = update;
    });
    confirmBtn.onclick = () => {
      const selected = checkboxes
        .filter((box) => box.checked)
        .map((box) => options[Number(box.dataset.index)].value);
      if (game) game.awaitingInput = false;
      clearDecisionArea(target);
      resolve(selected);
    };
  });
}

function promptEffort(rivalName, phase) {
  return promptChoice(`${rivalName}: choose your effort for the ${phase} challenge.`, [
    { label: "Conserve Energy", value: { modifier: 0.85, label: "conserve" } },
    { label: "Steady Push", value: { modifier: 1.0, label: "steady" } },
    { label: "All-Out", value: { modifier: 1.2, label: "all-out" } },
  ]);
}

function formatList(names) {
  if (!names.length) return "";
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/* ---------- GameState class ---------- */
class GameState {
  constructor(roster) {
    this.roster = roster;
    this.active = roster.map((rival) => ({ ...rival }));
    this.player = this.active.find((rival) => rival.isPlayer);
    this.week = 1;
    this.previousHC = null;
    this.currentHC = null;
    this.targets = [];
    this.safetyPassHolder = null;
    this.relationships = createRelationshipMap(this.active);
    this.alliances = [];
    this.exileOrder = [];
    this.council = [];
    this.weekLog = [];
    this.awaitingInput = false;
  }

  log(message) {
    this.weekLog.push(message);
    renderWeekLog(this.weekLog);
  }

  async start() {
    switchScreen("week");
    editCastBtn.disabled = true;
    addRivalBtn.disabled = true;
    startBtn.classList.add("hidden");
    resetBtn.classList.remove("hidden");
    restartBtn.classList.add("hidden");

    renderAlliancesPanel(this.alliances);
    while (this.active.length > 3) {
      await this.playWeek();
      if (this.active.length > 3) {
        await waitForButton(nextWeekBtn);
        this.week += 1;
      }
    }
    await this.playFinale();
  }

  async playWeek() {
    this.weekLog = [];
    this.targets = [];
    this.safetyPassHolder = null;
    this.currentHC = null;
    weekTitle.textContent = `Week ${this.week}`;
    renderWeekLog(this.weekLog);
    clearDecisionArea();

    this.updateAlliances();
    this.log(`Week ${this.week} begins. Remaining rivals: ${formatList(this.active.map((r) => r.name))}.`);

    await this.houseCaptainPhase();
    await this.nominationPhase();
    await this.safetyPassPhase();
    await this.socialPhase();
    await this.votingPhase();

    renderAlliancesPanel(this.alliances);
  }

  getEligibleForHC() {
    return this.active.filter((rival) => rival.name !== this.previousHC?.name);
  }

  scoreChallenge(rival, effortModifier, stakes) {
    const base = rival.challenge * 10 + rival.strategy * 4;
    const angerBoost = rival.anger >= 4 ? randRange(0, 8) : randRange(-3, 5);
    const socialBoost = stakes === "captain" ? rival.social * 2 : rival.social;
    const allianceBoost = this.alliances.reduce((total, alliance) => {
      if (alliance.members.includes(rival.name)) {
        return total + alliance.trust * 0.05;
      }
      return total;
    }, 0);
    const randomness = randRange(0, 25);
    return base * effortModifier + socialBoost + allianceBoost + angerBoost + randomness;
  }

  aiEffortChoice(rival, stakes) {
    if (stakes === "captain") {
      if (rival.strategy >= 4 || rival.challenge >= 4) return { modifier: 1.1, label: "push" };
      if (rival.anger >= 4) return { modifier: 1.15, label: "revenge" };
      return { modifier: 1.0, label: "steady" };
    }
    if (stakes === "safety") {
      if (this.targets.some((target) => target.name === rival.name)) {
        return { modifier: 1.2, label: "fight" };
      }
      if (this.targets.some((target) => sameAlliance(this.alliances, rival.name, target.name))) {
        return { modifier: 1.15, label: "protect" };
      }
      return { modifier: 0.95, label: "coast" };
    }
    return { modifier: 1.0, label: "steady" };
  }

  async houseCaptainPhase() {
    const eligible = this.getEligibleForHC();
    if (!eligible.length) {
      this.log("All rivals are ineligible; randomizing House Captain.");
      this.currentHC = randRange(0, 1) > 0.5 ? this.active[0] : this.active[1];
      return;
    }

    this.log("House Captain challenge begins!");
    const effortChoices = new Map();

    for (const rival of eligible) {
      let effort = { modifier: 1.0, label: "steady" };
      if (rival.isPlayer) {
        effort = await promptEffort(rival.name, "House Captain");
      } else {
        effort = this.aiEffortChoice(rival, "captain");
      }
      effortChoices.set(rival.name, effort);
    }

    const results = eligible.map((rival) => ({
      rival,
      score: this.scoreChallenge(rival, effortChoices.get(rival.name).modifier, "captain"),
      effort: effortChoices.get(rival.name),
    }));
    results.sort((a, b) => b.score - a.score);

    const winner = results[0];
    this.currentHC = winner.rival;
    this.previousHC = winner.rival;
    this.log(
      `${winner.rival.name} becomes the House Captain with a ${winner.effort.label} effort!`
    );
  }

  async nominationPhase() {
    const hc = this.currentHC;
    const eligibleTargets = this.active.filter((rival) => rival.name !== hc.name);
    if (eligibleTargets.length < 2) return;

    if (hc.isPlayer) {
      const options = eligibleTargets.map((rival) => ({ label: rival.name, value: rival }));
      const selected = await promptMultiSelect(
        "Select two rivals to nominate as Targets.",
        options,
        2,
      );
      this.targets = selected;
    } else {
      this.targets = this.pickTargetsForAI(hc, eligibleTargets);
    }

    this.targets.forEach((target) => {
      adjustRelationship(this.relationships, target.name, hc.name, -18 - target.anger * 2);
      if (sameAlliance(this.alliances, hc.name, target.name)) {
        this.adjustAllianceTrust(hc.name, target.name, -35);
        this.log(`Alliance tension: ${hc.name} betrays ${target.name}.`);
      }
    });

    this.log(`${hc.name} nominates ${formatList(this.targets.map((t) => t.name))}.`);
    renderAlliancesPanel(this.alliances);
  }

  pickTargetsForAI(hc, candidates) {
    const scored = candidates.map((candidate) => {
      const threat = candidate.challenge * 12 + candidate.strategy * 10 + candidate.social * 4;
      const relationship = getRelationship(this.relationships, hc.name, candidate.name);
      const angerFactor = (hc.anger - 3) * 5;
      const alliancePenalty = sameAlliance(this.alliances, hc.name, candidate.name) ? 30 : 0;
      const score = threat - relationship + angerFactor + alliancePenalty;
      return { candidate, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 2).map((entry) => entry.candidate);
  }

  getSafetyParticipants() {
    const participants = new Map();
    this.targets.forEach((target) => participants.set(target.name, target));
    participants.set(this.currentHC.name, this.currentHC);

    const remaining = this.active.filter(
      (rival) => !participants.has(rival.name)
    );
    const extraCount = Math.min(3, remaining.length);
    shuffle(remaining)
      .slice(0, extraCount)
      .forEach((rival) => participants.set(rival.name, rival));

    return Array.from(participants.values());
  }

  async safetyPassPhase() {
    if (!this.targets.length) return;
    const participants = this.getSafetyParticipants();
    this.log(`Safety Pass challenge: ${formatList(participants.map((r) => r.name))} compete.`);

    const efforts = new Map();
    for (const rival of participants) {
      let effort = { modifier: 1.0, label: "steady" };
      if (rival.isPlayer) {
        effort = await promptEffort(rival.name, "Safety Pass");
      } else {
        effort = this.aiEffortChoice(rival, "safety");
      }
      efforts.set(rival.name, effort);
    }

    const results = participants.map((rival) => ({
      rival,
      score: this.scoreChallenge(rival, efforts.get(rival.name).modifier, "safety"),
      effort: efforts.get(rival.name),
    }));
    results.sort((a, b) => b.score - a.score);

    const winner = results[0];
    this.safetyPassHolder = winner.rival;
    this.log(`${winner.rival.name} wins the Safety Pass!`);

    await this.resolveSafetyDecision();
  }

  async resolveSafetyDecision() {
    const holder = this.safetyPassHolder;
    if (!holder) return;
    const targets = [...this.targets];
    if (!targets.length) return;

    if (holder.isPlayer) {
      const options = [
        { label: "Keep nominations the same", value: null },
        ...targets.map((target) => ({ label: `Save ${target.name}`, value: target })),
      ];
      const choice = await promptChoice("Use your Safety Pass?", options);
      if (choice) {
        this.log(`${holder.name} saves ${choice.name}.`);
        this.targets = this.targets.filter((t) => t.name !== choice.name);
        this.adjustAllianceTrust(holder.name, choice.name, 12);
        await this.replaceNominee(choice);
      } else {
        this.log(`${holder.name} keeps nominations the same.`);
      }
      renderAlliancesPanel(this.alliances);
    } else {
      const priority = targets
        .map((target) => {
          const relationship = getRelationship(this.relationships, holder.name, target.name);
          const loyalty = holder.loyalty * 10;
          const allianceBonus = sameAlliance(this.alliances, holder.name, target.name) ? 25 : 0;
          const desireToSave = relationship + loyalty + allianceBonus - target.anger * 5;
          return { target, desireToSave };
        })
        .sort((a, b) => b.desireToSave - a.desireToSave);

      if (priority[0].desireToSave > 70) {
        const saved = priority[0].target;
        this.log(`${holder.name} saves ${saved.name} with the Safety Pass.`);
        this.targets = this.targets.filter((t) => t.name !== saved.name);
        this.adjustAllianceTrust(holder.name, saved.name, 12);
        await this.replaceNominee(saved);
      } else {
        this.log(`${holder.name} chooses not to use the Safety Pass.`);
      }
      renderAlliancesPanel(this.alliances);
    }
  }

  async replaceNominee(savedTarget) {
    const hc = this.currentHC;
    const eligible = this.active.filter(
      (rival) =>
        rival.name !== hc.name &&
        rival.name !== savedTarget.name &&
        rival.name !== this.safetyPassHolder.name &&
        !this.targets.some((target) => target.name === rival.name)
    );
    if (!eligible.length) return;

    let replacement = null;
    if (hc.isPlayer) {
      const options = eligible.map((rival) => ({ label: rival.name, value: rival }));
      replacement = await promptChoice("Choose a replacement Target.", options);
    } else {
      replacement = this.pickTargetsForAI(hc, eligible)[0];
    }
    this.targets.push(replacement);
    adjustRelationship(this.relationships, replacement.name, hc.name, -12 - replacement.anger * 2);
    this.log(`${hc.name} names ${replacement.name} as the replacement Target.`);
  }

  async socialPhase() {
    if (!this.player || !this.active.some((rival) => rival.name === this.player.name)) {
      this.log("With no player in the house, social phase resolves automatically.");
      this.resolveAISocial();
      return;
    }

    this.log("Social phase: time to influence relationships.");
    const options = this.active
      .filter((rival) => rival.name !== this.player.name)
      .map((rival) => ({ label: `Spend time with ${rival.name}`, value: rival }));

    if (options.length) {
      const choice = await promptChoice("Who will you socialize with?", options);
      adjustRelationship(this.relationships, this.player.name, choice.name, 12);
      this.log(`${this.player.name} bonds with ${choice.name}.`);
    }

    const secondOptions = [
      { label: "Maintain calm", value: "calm" },
      { label: "Plant seeds against a Target", value: "seed" },
      { label: "Confront a rival", value: "confront" },
    ];
    const tactic = await promptChoice("Choose an additional tactic.", secondOptions);
    if (tactic === "seed") {
      const targetOptions = this.targets.map((t) => ({ label: t.name, value: t }));
      if (targetOptions.length) {
        const selected = await promptChoice("Whom do you campaign against?", targetOptions);
        this.active
          .filter((r) => r.name !== this.player.name && r.name !== selected.name)
          .forEach((rival) => {
            adjustRelationship(this.relationships, rival.name, selected.name, -5);
            adjustRelationship(this.relationships, rival.name, this.player.name, 4);
          });
        this.log(`${this.player.name} campaigns against ${selected.name}.`);
      }
    } else if (tactic === "confront") {
      const optionsConfront = this.active
        .filter((r) => r.name !== this.player.name)
        .map((r) => ({ label: r.name, value: r }));
      const rival = await promptChoice("Who do you confront?", optionsConfront);
      adjustRelationship(this.relationships, this.player.name, rival.name, -10);
      adjustRelationship(this.relationships, rival.name, this.player.name, -12 + rival.anger * -1);
      this.log(`${this.player.name} confronts ${rival.name}, tensions rise.`);
    } else {
      this.log(`${this.player.name} keeps a low profile this round.`);
    }

    this.resolveAISocial();
  }

  resolveAISocial() {
    this.active.forEach((rival) => {
      if (rival.isPlayer) return;
      const partners = this.active.filter((other) => other.name !== rival.name);
      if (!partners.length) return;
      const ally = partners.reduce((best, current) => {
        const rel = getRelationship(this.relationships, rival.name, current.name);
        const loyalty = rival.loyalty * 12;
        const angerPenalty = rival.anger * -4;
        const score = rel + loyalty + angerPenalty;
        if (!best || score > best.score) return { target: current, score };
        return best;
      }, null);
      if (ally) {
        adjustRelationship(this.relationships, rival.name, ally.target.name, 6 + rival.social * 0.5);
      }
    });

    this.updateAlliances();
    renderAlliancesPanel(this.alliances);
  }

  votePreference(voter, target) {
    const relationship = getRelationship(this.relationships, voter.name, target.name);
    const threat = target.challenge * 9 + target.strategy * 12 + target.social * 5;
    const loyalty = voter.loyalty * 10;
    const alliancePenalty = sameAlliance(this.alliances, voter.name, target.name) ? 45 : 0;
    const angerSwing = voter.anger >= 4 ? randRange(0, 12) : randRange(-4, 6);
    return threat - relationship - loyalty + alliancePenalty + angerSwing;
  }

  async votingPhase() {
    const hc = this.currentHC;
    if (this.targets.length < 2) return;

    this.log("Voting phase begins.");
    const voters = this.active.filter(
      (rival) => rival.name !== hc.name && !this.targets.some((t) => t.name === rival.name)
    );

    const voteLog = [];
    const tallies = new Map(this.targets.map((target) => [target.name, 0]));

    for (const voter of voters) {
      let choice = null;
      if (voter.isPlayer) {
        const options = this.targets.map((target) => ({ label: target.name, value: target }));
        choice = await promptChoice("Cast your vote to Exile.", options);
      } else {
        const [targetA, targetB] = this.targets;
        const scoreA = this.votePreference(voter, targetA);
        const scoreB = this.votePreference(voter, targetB);
        choice = scoreA > scoreB ? targetA : targetB;
      }
      tallies.set(choice.name, tallies.get(choice.name) + 1);
      voteLog.push(`${voter.name} votes to exile ${choice.name}.`);
      if (sameAlliance(this.alliances, voter.name, choice.name)) {
        this.adjustAllianceTrust(voter.name, choice.name, -25);
      } else {
        const otherTarget = this.targets.find((t) => t.name !== choice.name);
        if (otherTarget) {
          this.adjustAllianceTrust(voter.name, otherTarget.name, 8);
        }
      }
    }

    renderAlliancesPanel(this.alliances);
    voteLog.forEach((entry) => this.log(entry));

    const [targetA, targetB] = this.targets;
    const votesA = tallies.get(targetA.name);
    const votesB = tallies.get(targetB.name);

    let eliminated = null;
    if (votesA === votesB) {
      this.log(`Vote is tied ${votesA}-${votesB}. ${hc.name} must break the tie.`);
      if (hc.isPlayer) {
        const tieChoice = await promptChoice("Break the tie.", [
          { label: targetA.name, value: targetA },
          { label: targetB.name, value: targetB },
        ]);
        eliminated = tieChoice;
      } else {
        const scoreA = this.votePreference(hc, targetA);
        const scoreB = this.votePreference(hc, targetB);
        eliminated = scoreA >= scoreB ? targetA : targetB;
      }
      this.log(`${hc.name}'s tiebreaker sends ${eliminated.name} to Exile.`);
    } else {
      eliminated = votesA > votesB ? targetA : targetB;
      this.log(`${eliminated.name} receives the most votes and is Exiled.`);
    }

    this.exileRival(eliminated);
  }

  exileRival(rival) {
    this.active = this.active.filter((r) => r.name !== rival.name);
    this.exileOrder.push(rival);
    if (this.council.length >= 5) {
      this.council.shift();
    }
    this.council.push(rival);
    const dissolved = removeFromAlliances(this.alliances, rival.name);
    this.alliances = this.alliances.filter((alliance) => alliance.members.length >= 2 && alliance.trust > 30);
    dissolved.forEach((members) => {
      if (members.length >= 2) {
        this.log(`Alliance between ${formatList(members)} collapses after ${rival.name}'s exit.`);
      }
    });
    this.log(`${rival.name} leaves the house.`);

    this.relationships.delete(rival.name);
    this.relationships.forEach((inner) => inner.delete(rival.name));
    renderAlliancesPanel(this.alliances);
  }

  adjustAllianceTrust(nameA, nameB, delta) {
    this.alliances.forEach((alliance) => {
      if (alliance.members.includes(nameA) && alliance.members.includes(nameB)) {
        alliance.trust = clamp(alliance.trust + delta, 0, 100);
      }
    });
  }

  updateAlliances() {
    const activeSet = new Set(this.active.map((rival) => rival.name));
    const surviving = [];

    this.alliances.forEach((alliance) => {
      const beforeMembers = [...alliance.members];
      alliance.members = alliance.members.filter((name) => activeSet.has(name));
      alliance.trust -= 2;
      if (alliance.members.length < 2 || alliance.trust <= 25) {
        if (beforeMembers.length >= 2) {
          this.log(`Alliance between ${formatList(beforeMembers)} dissolves.`);
        }
      } else {
        surviving.push(alliance);
      }
    });

    this.alliances = surviving;

    const activeNames = this.active.map((rival) => rival.name);
    const pairings = [];
    for (let i = 0; i < activeNames.length; i += 1) {
      for (let j = i + 1; j < activeNames.length; j += 1) {
        pairings.push([activeNames[i], activeNames[j]]);
      }
    }

    pairings.forEach(([a, b]) => {
      const relAB = getRelationship(this.relationships, a, b);
      const relBA = getRelationship(this.relationships, b, a);
      if (relAB > 72 && relBA > 72 && !sameAlliance(this.alliances, a, b)) {
        this.alliances.push({ members: [a, b], trust: (relAB + relBA) / 2 });
        this.log(`${a} and ${b} form a new alliance.`);
      }
    });

    renderAlliancesPanel(this.alliances);
  }

  async playFinale() {
    switchScreen("finale");
    finaleEvents.innerHTML = "";
    finaleDecision.innerHTML = "";

    const finalists = [...this.active];
    const council = [...this.council];
    finaleEvents.innerHTML += `<p>Finalists: ${formatList(finalists.map((f) => f.name))}.</p>`;
    finaleEvents.innerHTML += `<p>The Council (${council.length}): ${formatList(council.map((j) => j.name))}.</p>`;

    const voteTotals = new Map(finalists.map((f) => [f.name, 0]));
    const councilVotes = [];

    for (const juror of council) {
      let voteTarget = null;
      if (juror.isPlayer) {
        const options = finalists.map((f) => ({ label: f.name, value: f }));
        voteTarget = await promptChoice("Cast your Council vote.", options, finaleDecision);
      } else {
        const evaluations = finalists.map((f) => ({
          finalist: f,
          score:
            getRelationship(this.relationships, juror.name, f.name) * 0.5 +
            f.strategy * 15 +
            f.social * 10 +
            f.loyalty * 8 -
            juror.anger * 4,
        }));
        evaluations.sort((a, b) => b.score - a.score);
        voteTarget = evaluations[0].finalist;
      }
      voteTotals.set(voteTarget.name, voteTotals.get(voteTarget.name) + 1);
      councilVotes.push(`${juror.name} votes for ${voteTarget.name}.`);
    }

    finaleEvents.innerHTML += councilVotes.map((line) => `<p>${line}</p>`).join("");

    const sortedResults = [...voteTotals.entries()].sort((a, b) => b[1] - a[1]);
    const topVotes = sortedResults[0][1];
    const winners = sortedResults.filter((entry) => entry[1] === topVotes);

    if (winners.length === 1) {
      finaleEvents.innerHTML += `<p>${winners[0][0]} wins ${topVotes}-${sortedResults[1]?.[1] ?? 0} and is crowned Regent Rival!</p>`;
    } else {
      const tiedNames = winners.map((entry) => entry[0]);
      const thirdPlace = sortedResults.find((entry) => !tiedNames.includes(entry[0]));
      let decider = null;
      if (thirdPlace) {
        const juror = finalists.find((f) => f.name === thirdPlace[0]);
        if (juror) {
          finaleEvents.innerHTML += `<p>Tie detected! ${tiedNames.join(" & ")} each have ${topVotes} votes.</p>`;
          if (juror.isPlayer) {
            const options = winners.map((entry) => ({ label: entry[0], value: entry[0] }));
            const choice = await promptChoice(
              "As the third-place finalist, you cast the deciding vote.",
              options,
              finaleDecision,
            );
            decider = choice;
          } else {
            const evaluations = winners.map((entry) => {
              const finalist = finalists.find((f) => f.name === entry[0]);
              return {
                finalist: entry[0],
                score:
                  getRelationship(this.relationships, juror.name, entry[0]) * 0.6 +
                  finalists.find((f) => f.name === entry[0]).strategy * 15,
              };
            });
            evaluations.sort((a, b) => b.score - a.score);
            decider = evaluations[0].finalist;
          }
          finaleEvents.innerHTML += `<p>${juror.name} breaks the tie in favor of ${decider}!</p>`;
          finaleEvents.innerHTML += `<p>${decider} is crowned Regent Rival!</p>`;
        }
      } else {
        finaleEvents.innerHTML += `<p>The finalists remain deadlocked. ${tiedNames[0]} claims victory by Council momentum.</p>`;
      }
    }

    restartBtn.classList.remove("hidden");
  }
}

/* ---------- Cast editing ---------- */
async function loadDefaultCast() {
  try {
    const response = await fetch("data/cast.json");
    if (!response.ok) {
      throw new Error(`Failed to fetch cast.json: ${response.status}`);
    }
    const parsed = await response.json();
    if (!Array.isArray(parsed) || parsed.length !== MAX_RIVALS) {
      throw new Error("Default cast file is malformed");
    }
    editCast = deepCloneCast(parsed);
  } catch (error) {
    console.error("Reality Rivals: falling back to generated cast.", error);
    editCast = deepCloneCast(FALLBACK_CAST);
    alert("Couldn't load cast.json, so a placeholder roster was created.");
  }
  renderCastEditor();
}

function renderCastEditor() {
  castList.innerHTML = "";
  playerSelect.innerHTML = "";

  editCast.forEach((rival, index) => {
    const row = document.createElement("div");
    row.className = "cast-slot";
    row.innerHTML = `
      <div class="cast-row">
        <label>Name <input data-field="name" data-index="${index}" value="${rival.name}" /></label>
        <label>Challenge <input type="number" min="1" max="5" data-field="challenge" data-index="${index}" value="${rival.challenge}" /></label>
        <label>Loyalty <input type="number" min="1" max="5" data-field="loyalty" data-index="${index}" value="${rival.loyalty}" /></label>
        <label>Strategy <input type="number" min="1" max="5" data-field="strategy" data-index="${index}" value="${rival.strategy}" /></label>
        <label>Social <input type="number" min="1" max="5" data-field="social" data-index="${index}" value="${rival.social}" /></label>
        <label>Anger <input type="number" min="1" max="5" data-field="anger" data-index="${index}" value="${rival.anger}" /></label>
        <label class="player-radio">
          <input type="radio" name="player-choice" value="${index}" ${rival.isPlayer ? "checked" : ""} />
          Play as
        </label>
      </div>`;
    castList.appendChild(row);

    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = rival.name;
    if (rival.isPlayer) option.selected = true;
    playerSelect.appendChild(option);
  });

  if (!editCast.some((rival) => rival.isPlayer)) {
    editCast[0].isPlayer = true;
    const firstRadio = castList.querySelector("input[name='player-choice']");
    if (firstRadio) firstRadio.checked = true;
  }
  playerSelect.value = String(editCast.findIndex((rival) => rival.isPlayer));

  castList.querySelectorAll("input[data-field]").forEach((input) => {
    input.addEventListener("input", () => {
      const { field, index } = input.dataset;
      if (!field) return;
      if (field === "name") {
        editCast[Number(index)].name = input.value;
        playerSelect.options[Number(index)].textContent = input.value || `Rival ${Number(index) + 1}`;
      } else {
        editCast[Number(index)][field] = clamp(Number(input.value), 1, 5);
        input.value = editCast[Number(index)][field];
      }
    });
  });

  castList.querySelectorAll("input[name='player-choice']").forEach((radio) => {
    radio.addEventListener("change", () => {
      editCast.forEach((rival) => {
        rival.isPlayer = false;
      });
      const index = Number(radio.value);
      editCast[index].isPlayer = true;
      playerSelect.value = radio.value;
    });
  });

  playerSelect.onchange = () => {
    const index = Number(playerSelect.value);
    editCast.forEach((rival, i) => {
      rival.isPlayer = i === index;
    });
    const radio = castList.querySelector(`input[name='player-choice'][value='${index}']`);
    if (radio) radio.checked = true;
  };

  addRivalBtn.disabled = editCast.length >= MAX_RIVALS;
}

function addRival() {
  if (editCast.length >= MAX_RIVALS) {
    alert(`Reality Rivals requires exactly ${MAX_RIVALS} competitors including you.`);
    return;
  }
  editCast.push({
    name: `Rival ${editCast.length + 1}`,
    challenge: DEFAULT_STATS.challenge,
    loyalty: DEFAULT_STATS.loyalty,
    strategy: DEFAULT_STATS.strategy,
    social: DEFAULT_STATS.social,
    anger: DEFAULT_STATS.anger,
    isPlayer: false,
  });
  renderCastEditor();
}

function getPreparedCast() {
  if (editCast.length !== MAX_RIVALS) {
    alert(`Reality Rivals needs exactly ${MAX_RIVALS} Rivals. Currently set: ${editCast.length}.`);
    return null;
  }
  const selectedIndex = editCast.findIndex((rival) => rival.isPlayer);
  if (selectedIndex < 0) {
    alert("Select yourself before starting the simulation.");
    return null;
  }
  const cleaned = deepCloneCast(editCast);
  cleaned.forEach((rival, index) => {
    rival.isPlayer = index === selectedIndex;
  });
  return cleaned;
}

/* ---------- Event bindings ---------- */
startBtn.addEventListener("click", () => {
  const roster = getPreparedCast();
  if (!roster) return;
  game = new GameState(roster);
  game.start();
});

resetBtn.addEventListener("click", () => {
  window.location.reload();
});

restartBtn.addEventListener("click", () => {
  window.location.reload();
});

editCastBtn.addEventListener("click", () => {
  switchScreen("cast");
});

addRivalBtn.addEventListener("click", addRival);

// Initial load
switchScreen("cast");
loadDefaultCast();
