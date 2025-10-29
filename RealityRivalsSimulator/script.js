/* ===== Reality Rivals Simulator – Interactive Edition ===== */

const editCastBtn = document.getElementById("editCastBtn");
const startBtn = document.getElementById("startBtn");
const resetBtn = document.getElementById("resetBtn");
const addRivalBtn = document.getElementById("addRivalBtn");
const continueBtn = document.getElementById("nextWeekBtn");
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

let editCast = [];
let game = null;

/* ---------- Utility helpers ---------- */
function shuffle(arr){ return arr.sort(()=>Math.random()-0.5); }
function randPick(arr){ return arr[Math.floor(Math.random()*arr.length)]; }
function clamp(v,min,max){ return Math.max(min, Math.min(max, v)); }

function deepCloneCast(list){
  return list.map(r=>({
    name: r.name,
    challenge: Number(r.challenge) || DEFAULT_STATS.challenge,
    loyalty: Number(r.loyalty) || DEFAULT_STATS.loyalty,
    strategy: Number(r.strategy) || DEFAULT_STATS.strategy,
    social: Number(r.social) || DEFAULT_STATS.social,
    anger: Number(r.anger) || DEFAULT_STATS.anger,
    isPlayer: false
  }));
}

function createRelationshipMap(roster){
  const map=new Map();
  roster.forEach(a=>{
    const inner=new Map();
    roster.forEach(b=>{
      if(a===b) return;
      const base=clamp(45 + (a.social-3)*6 + (Math.random()*20-10), 10, 90);
      inner.set(b.name, base);
    });
    map.set(a.name, inner);
  });
  return map;
}

function getRelationship(map, source, target){
  const inner = map.get(source);
  if(!inner) return 40;
  return inner.get(target) ?? 40;
}

function adjustRelationship(map, a, b, delta){
  if(!map.has(a)) map.set(a,new Map());
  if(!map.has(b)) map.set(b,new Map());
  const innerA=map.get(a);
  const innerB=map.get(b);
  innerA.set(b, clamp((innerA.get(b)??40)+delta, 0, 100));
  innerB.set(a, clamp((innerB.get(a)??40)+delta*0.75, 0, 100));
}

function sameAlliance(alliances, aName, bName){
  return alliances.some(a=>a.members.includes(aName)&&a.members.includes(bName));
}

function appendLog(gameState, text){
  gameState.weekLog.push(text);
  weekEvents.innerHTML = gameState.weekLog.map(l=>`<p>${l}</p>`).join("");
}

function clearDecision(target=decisionArea){
  target.innerHTML="";
  game.awaitingInput=false;
}

function promptButtons(message, options, target=decisionArea){
  target.innerHTML = `
    <p class="decision-text">${message}</p>
    <div class="decision-options">
      ${options.map((opt,i)=>`<button class="btn option" data-index="${i}">${opt.label}</button>`).join("")}
    </div>`;
  game.awaitingInput=true;
  Array.from(target.querySelectorAll("button.option")).forEach((btn,i)=>{
    btn.onclick=()=>{
      if(!game.awaitingInput) return;
      const choice=options[i];
      if(choice && typeof choice.onSelect==="function"){
        choice.onSelect(choice.value);
      }
    };
  });
}

function promptChecklist(message, options, requiredCount, callback, target=decisionArea){
  const optionMarkup = options.map((opt,i)=>`
    <label class="check-option">
      <input type="checkbox" value="${opt.value}" data-index="${i}" />
      <span>${opt.label}</span>
    </label>`).join("");
  target.innerHTML = `
    <p class="decision-text">${message}</p>
    <div class="checklist">${optionMarkup}</div>
    <button id="confirmChecklist" class="btn" disabled>Confirm</button>`;
  const confirmBtn=target.querySelector("#confirmChecklist");
  const boxes=Array.from(target.querySelectorAll("input[type='checkbox']"));
  boxes.forEach(box=>{
    box.onchange=()=>{
      const checked=boxes.filter(b=>b.checked);
      confirmBtn.disabled=checked.length!==requiredCount;
    };
  });
  confirmBtn.onclick=()=>{
    const checked=boxes.filter(b=>b.checked).map(b=>options[+b.dataset.index].value);
    callback(checked);
  };
  game.awaitingInput=true;
}

function renderAlliances(alliances){
  if(!alliances.length){
    alliancesDisplay.innerHTML = "<p>No active alliances.</p>";
    return;
  }
  alliancesDisplay.innerHTML = alliances.map(a=>{
    const trust=Math.round(a.trust);
    return `<div class="alliance">
      <strong>Alliance (${a.members.length})</strong>
      <p>Members: ${a.members.join(", ")}</p>
      <p>Trust: ${trust}/100</p>
    </div>`;
  }).join("");
}

/* ---------- Load & Edit Cast ---------- */
async function loadDefaultCast(){
  const res = await fetch("data/cast.json");
  editCast = await res.json();
  renderCastEditor();
}

function renderCastEditor(){
  castList.innerHTML="";
  const previousSelection = playerSelect.value || "0";
  editCast.forEach((r,i)=>{
    const row=document.createElement("div");
    row.className="cast-slot";
    row.innerHTML = `
      <div class="cast-row">
        <label>Name <input data-field="name" data-index="${i}" value="${r.name}" /></label>
        <label>Challenge <input type="number" min="1" max="5" data-field="challenge" data-index="${i}" value="${r.challenge??DEFAULT_STATS.challenge}" /></label>
        <label>Loyalty <input type="number" min="1" max="5" data-field="loyalty" data-index="${i}" value="${r.loyalty??DEFAULT_STATS.loyalty}" /></label>
        <label>Strategy <input type="number" min="1" max="5" data-field="strategy" data-index="${i}" value="${r.strategy??DEFAULT_STATS.strategy}" /></label>
        <label>Social <input type="number" min="1" max="5" data-field="social" data-index="${i}" value="${r.social??DEFAULT_STATS.social}" /></label>
        <label>Anger <input type="number" min="1" max="5" data-field="anger" data-index="${i}" value="${r.anger??DEFAULT_STATS.anger}" /></label>
        <label class="player-radio">
          <input type="radio" name="player-choice" value="${i}" ${playerSelect.value==i.toString()?"checked":""} />
          Play as
        </label>
      </div>`;
    castList.appendChild(row);
  });

  if(!playerSelect.dataset.bound){
    playerSelect.dataset.bound="true";
    playerSelect.onchange=()=>{
      const index=parseInt(playerSelect.value,10);
      const radio=document.querySelector(`input[name='player-choice'][value='${index}']`);
      if(radio) radio.checked=true;
    };
  }

  playerSelect.innerHTML = editCast.map((r,i)=>`<option value="${i}">${r.name}</option>`).join("");
  if(playerSelect.querySelector(`option[value='${previousSelection}']`)){
    playerSelect.value=previousSelection;
  }
  if(!playerSelect.value){
    playerSelect.value="0";
  }
  const selectedRadio=document.querySelector(`input[name='player-choice'][value='${playerSelect.value}']`);
  if(selectedRadio){
    selectedRadio.checked=true;
  }

  castList.querySelectorAll("input[data-field]").forEach(inp=>{
    inp.oninput=()=>{
      const idx=parseInt(inp.dataset.index,10);
      const field=inp.dataset.field;
      if(field==="name"){
        editCast[idx].name=inp.value.trim()||`Rival ${idx+1}`;
        playerSelect.options[idx].textContent=editCast[idx].name;
      }else{
        editCast[idx][field]=clamp(Number(inp.value)||DEFAULT_STATS[field],1,5);
        inp.value=editCast[idx][field];
      }
    };
  });

  castList.querySelectorAll("input[name='player-choice']").forEach(radio=>{
    radio.onchange=()=>{
      if(radio.checked){
        playerSelect.value=radio.value;
      }
    };
  });
}

addRivalBtn.onclick=()=>{
  const newRival={ name:`Rival ${editCast.length+1}`, ...DEFAULT_STATS };
  editCast.push(newRival);
  renderCastEditor();
};

/* ---------- Game Setup ---------- */
function startGame(){
  const startIndex=parseInt(playerSelect.value,10)||0;
  const roster=deepCloneCast(editCast);
  roster.forEach((r,i)=>{
    if(!r.name.trim()) r.name=`Rival ${i+1}`;
  });

  const player=roster[startIndex];
  player.isPlayer=true;

  const relationships = createRelationshipMap(roster);

  game={
    roster,
    living: [...roster],
    player,
    alliances: makeInitialAlliances(roster, relationships),
    relationships,
    week: 1,
    lastHC: null,
    hc: null,
    targets: [],
    safetyWinner: null,
    eliminationOrder: [],
    awaitingInput: false,
    phase: "idle",
    weekLog: [],
    resentments: new Map(),
    history: { nominations: new Map(), saves: new Map() }
  };

  game.living = shuffle(game.living);

  renderAlliances(game.alliances);

  castEditor.classList.add("hidden");
  weekScreen.classList.remove("hidden");
  startBtn.classList.add("hidden");
  resetBtn.classList.remove("hidden");

  startWeek();
}

function startWeek(){
  if(game.living.length<=3){
    return runFinale();
  }
  game.weekLog=[];
  game.hc=null;
  game.targets=[];
  game.safetyWinner=null;
  weekTitle.textContent=`Week ${game.week}`;
  decisionArea.innerHTML="";
  appendLog(game, `Week ${game.week} begins. ${game.living.length} rivals remain.`);
  renderAlliances(game.alliances);
  game.phase="hcChallenge";
  continueBtn.textContent="Continue";
  advancePhase();
}

continueBtn.onclick=()=>{
  if(!game) return;
  if(game.phase==="awaitingNextWeek"){
    game.week++;
    startWeek();
    return;
  }
  if(game.awaitingInput){
    return;
  }
  advancePhase();
};

function advancePhase(){
  switch(game.phase){
    case "hcChallenge":
      runHCChallenge();
      break;
    case "nominations":
      runNominations();
      break;
    case "safetyChallenge":
      runSafetyChallenge();
      break;
    case "safetyDecision":
      resolveSafetyDecision();
      break;
    case "social":
      runSocialPhase();
      break;
    case "voting":
      runVoting();
      break;
    case "postVote":
      concludeWeek();
      break;
    default:
      break;
  }
}

/* ---------- Challenges ---------- */
function challengeWeight(rival, context){
  const base = rival.challenge*1.6 + rival.strategy*1.1;
  const morale = (getAverageRelationship(rival.name) - 50)/10;
  let modifier = 0.8 + Math.random()*0.4 + morale*0.05;
  if(context?.type==="hc" && game.lastHC && game.lastHC.name===rival.name){
    modifier*=0.7;
  }
  if(rival.isPlayer && context?.playerEffort){
    const effort=context.playerEffort;
    if(effort==="low") modifier*=0.7;
    else if(effort==="high") modifier*=1.35;
  } else {
    const instinct = 0.9 + rival.strategy*0.04 + Math.random()*0.2;
    modifier*=instinct;
  }
  return base*modifier;
}

function getAverageRelationship(name){
  const rels = game.relationships.get(name);
  if(!rels) return 50;
  const vals=[...rels.values()];
  if(!vals.length) return 50;
  return vals.reduce((a,b)=>a+b,0)/vals.length;
}

function pickWeighted(participants, context){
  const weights=participants.map(p=>challengeWeight(p, context));
  const total=weights.reduce((a,b)=>a+b,0);
  let r=Math.random()*total;
  for(let i=0;i<participants.length;i++){
    r-=weights[i];
    if(r<=0) return participants[i];
  }
  return participants[0];
}

function runHCChallenge(){
  const eligible = game.living.filter(r=>!game.lastHC || r.name!==game.lastHC.name);
  const participants = eligible.length?eligible:game.living;
  const includesPlayer = participants.some(p=>p.isPlayer && game.living.includes(game.player));

  if(includesPlayer){
    promptButtons("You are eligible for the House Captain challenge. Choose your effort level.",[ 
      {label:"Lay Low", value:"low", onSelect:effort=>{clearDecision(); resolveHCChallenge(participants, effort);} },
      {label:"Balanced", value:"normal", onSelect:effort=>{clearDecision(); resolveHCChallenge(participants, effort);} },
      {label:"All Out", value:"high", onSelect:effort=>{clearDecision(); resolveHCChallenge(participants, effort);} }
    ]);
  } else {
    resolveHCChallenge(participants, null);
  }
}

function resolveHCChallenge(participants, playerEffort){
  const winner = pickWeighted(participants, {type:"hc", playerEffort});
  game.hc=winner;
  game.lastHC=winner;
  appendLog(game, `${winner.name} wins the House Captain challenge!`);
  if(!winner.isPlayer){
    const otherCompetitors=participants.filter(p=>p!==winner);
    if(otherCompetitors.length){
      const partner=randPick(otherCompetitors);
      adjustRelationship(game.relationships, winner.name, partner.name, 2);
    }
  }
  clearDecision();
  game.phase="nominations";
  advancePhase();
}

/* ---------- Nominations ---------- */
function runNominations(){
  const candidates = game.living.filter(r=>r!==game.hc);
  if(game.hc.isPlayer && game.living.includes(game.player)){
    promptChecklist("You are House Captain. Choose two rivals to nominate.", candidates.map(c=>({label:c.name,value:c})),2,(selected)=>{
      clearDecision();
      nominateTargets(selected);
    });
  } else {
    const picks = aiNomination(game.hc, candidates);
    nominateTargets(picks);
  }
}

function aiNomination(hc, candidates){
  const scored = candidates.map(c=>({
    rival: c,
    score: aiThreatScore(hc, c) + (sameAlliance(game.alliances,hc.name,c.name)?40*hc.loyalty*-1:0)
  }));
  scored.sort((a,b)=>b.score-a.score);
  return scored.slice(0,2).map(s=>s.rival);
}

function nominateTargets(targets){
  game.targets=[...targets];
  game.targets.forEach(t=>{
    appendLog(game, `${game.hc.name} nominates ${t.name}.`);
    adjustRelationship(game.relationships, t.name, game.hc.name, -12 - t.anger*2);
    addResentment(t.name, game.hc.name, 12 + t.anger*5);
  });
  game.phase="safetyChallenge";
  advancePhase();
}

function aiThreatScore(actor, target){
  const rel=getRelationship(game.relationships, actor.name, target.name);
  const allied=sameAlliance(game.alliances, actor.name, target.name);
  let score = target.challenge*2.1 + target.strategy*1.8;
  score -= rel*(0.05 + actor.loyalty*0.02 + actor.social*0.01);
  if(allied) score -= 45*actor.loyalty;
  score += (actor.anger-3)*4;
  const resentment = getResentment(actor.name, target.name);
  score += resentment*0.6;
  return score;
}

/* ---------- Safety Pass ---------- */
function runSafetyChallenge(){
  const competitors = buildSafetyCompetitors();
  const includesPlayer = competitors.some(p=>p.isPlayer && game.living.includes(game.player));
  if(includesPlayer){
    promptButtons("Safety Pass challenge time! Choose your effort.",[ 
      {label:"Lay Low", value:"low", onSelect:effort=>{clearDecision(); resolveSafetyChallenge(competitors, effort);} },
      {label:"Balanced", value:"normal", onSelect:effort=>{clearDecision(); resolveSafetyChallenge(competitors, effort);} },
      {label:"All Out", value:"high", onSelect:effort=>{clearDecision(); resolveSafetyChallenge(competitors, effort);} }
    ]);
  } else {
    resolveSafetyChallenge(competitors, null);
  }
}

function buildSafetyCompetitors(){
  const set=new Set([...game.targets, game.hc]);
  const others=game.living.filter(r=>!set.has(r));
  shuffle(others).slice(0, Math.min(3, others.length)).forEach(r=>set.add(r));
  return Array.from(set);
}

function resolveSafetyChallenge(competitors, playerEffort){
  const winner = pickWeighted(competitors, {type:"safety", playerEffort});
  game.safetyWinner=winner;
  const opp = competitors.filter(c=>c!==winner).map(c=>c.name).join(", ");
  appendLog(game, `${winner.name} wins the Safety Pass challenge${opp?` against ${opp}`:""}.`);
  clearDecision();
  game.phase="safetyDecision";
  advancePhase();
}

function resolveSafetyDecision(){
  const winner=game.safetyWinner;
  if(!winner){
    game.phase="social";
    advancePhase();
    return;
  }

  if(winner.isPlayer && game.living.includes(game.player)){
    if(game.targets.includes(winner)){
      appendLog(game, `${winner.name} uses the Safety Pass on themselves.`);
      removeTarget(winner);
      requireReplacement(winner);
    } else {
      const targetOptions=game.targets.map(t=>({label:`Save ${t.name}`, value:t}));
      targetOptions.push({label:"Keep nominations", value:null});
      promptButtons("You hold the Safety Pass. What will you do?", targetOptions.map(opt=>({
        label: opt.label,
        value: opt.value,
        onSelect:(choice)=>{
          clearDecision();
          if(choice){
            appendLog(game, `${winner.name} grants safety to ${choice.name}.`);
            removeTarget(choice);
            requireReplacement(winner, choice);
          } else {
            appendLog(game, `${winner.name} keeps nominations the same.`);
            proceedAfterSafety();
          }
        }
      })));
    }
  } else {
    const decision = aiSafetyDecision(winner);
    if(decision){
      appendLog(game, `${winner.name} grants safety to ${decision.name}.`);
      removeTarget(decision);
      requireReplacement(winner, decision);
    } else {
      appendLog(game, `${winner.name} keeps nominations the same.`);
      proceedAfterSafety();
    }
  }
}

function removeTarget(target){
  const idx=game.targets.indexOf(target);
  if(idx>-1){
    game.targets.splice(idx,1);
  }
}

function requireReplacement(saver, saved){
  const pool=game.living.filter(r=>r!==game.hc && r!==saver && r!==saved && !game.targets.includes(r));
  if(!pool.length){
    appendLog(game, `${game.hc.name} cannot name a replacement.`);
    proceedAfterSafety();
    return;
  }
  if(game.hc.isPlayer && game.living.includes(game.player)){
    promptButtons("Choose a replacement nominee.", pool.map(p=>({
      label:p.name,
      value:p,
      onSelect:(choice)=>{
        clearDecision();
        game.targets.push(choice);
        appendLog(game, `${game.hc.name} names ${choice.name} as the replacement nominee.`);
        adjustRelationship(game.relationships, choice.name, game.hc.name, -10-choice.anger*2);
        addResentment(choice.name, game.hc.name, 10 + choice.anger*4);
        proceedAfterSafety();
      }
    })));
  } else {
    const replacement = aiNomination(game.hc, pool)[0];
    game.targets.push(replacement);
    appendLog(game, `${game.hc.name} names ${replacement.name} as the replacement nominee.`);
    adjustRelationship(game.relationships, replacement.name, game.hc.name, -10-replacement.anger*2);
    addResentment(replacement.name, game.hc.name, 10 + replacement.anger*4);
    proceedAfterSafety();
  }
}

function aiSafetyDecision(winner){
  const targets=game.targets;
  const allies=targets.filter(t=>sameAlliance(game.alliances, winner.name, t.name));
  if(allies.length && winner.loyalty>=2){
    const weighted=allies.map(t=>({r:t,score:getRelationship(game.relationships,winner.name,t.name)+winner.loyalty*10}));
    weighted.sort((a,b)=>b.score-a.score);
    return weighted[0].r;
  }
  if(winner.strategy>=4){
    const threat=targets.map(t=>({r:t,score:aiThreatScore(winner,t)}));
    threat.sort((a,b)=>b.score-a.score);
    if(threat[0].score>threat[1]?.score+5) return threat[0].r;
  }
  if(winner.anger>=4){
    const grudges=targets.filter(t=>getResentment(winner.name,t.name)>8);
    if(grudges.length) return randPick(grudges);
  }
  return null;
}

function proceedAfterSafety(){
  clearDecision();
  game.phase="social";
  advancePhase();
}

/* ---------- Social Phase ---------- */
function runSocialPhase(){
  if(!game.living.includes(game.player)){
    appendLog(game, `Social maneuvering unfolds without you.`);
    naturalAllianceAdjustments();
    game.phase="voting";
    advancePhase();
    return;
  }
  const options=game.living.filter(r=>r!==game.player).map(r=>({label:`Spend time with ${r.name}`, value:r}));
  options.push({label:"Lay low", value:null});
  promptButtons("Choose someone to connect with before the vote.", options.map(opt=>({
    label: opt.label,
    value: opt.value,
    onSelect:(choice)=>{
      clearDecision();
      if(choice){
        const boost = 8 + game.player.social*2;
        adjustRelationship(game.relationships, game.player.name, choice.name, boost);
        appendLog(game, `You strengthen your bond with ${choice.name}.`);
      } else {
        appendLog(game, `You stay off the radar this week.`);
      }
      naturalAllianceAdjustments();
      game.phase="voting";
      advancePhase();
    }
  })));
}

function naturalAllianceAdjustments(){
  game.alliances = game.alliances.filter(alliance=>{
    const cohesion=alliance.members.reduce((sum,name)=>sum+getAverageRelationship(name),0)/alliance.members.length;
    alliance.trust = clamp(alliance.trust + (cohesion-55)/10, 10, 100);
    if(alliance.trust<25 && Math.random()<0.35){
      alliance.members.forEach(member=>{
        const partner = randPick(alliance.members.filter(n=>n!==member));
        if(partner){
          adjustRelationship(game.relationships, member, partner, -5);
        }
      });
      return false;
    }
    return true;
  });
  game.resentments.forEach((map, name)=>{
    map.forEach((value, target)=>{
      map.set(target, clamp(value-3, 0, 100));
    });
  });
  const currentAlliedNames=new Set(game.alliances.flatMap(a=>a.members));
  const freeAgents=game.living.filter(r=>!currentAlliedNames.has(r.name) && r.social>=4);
  if(freeAgents.length>=2 && Math.random()<0.3){
    const size=clamp(Math.floor(Math.random()*freeAgents.length)+2, 2, Math.min(4, freeAgents.length));
    const picks=shuffle([...freeAgents]).slice(0,size);
    game.alliances.push({
      members: picks.map(p=>p.name),
      trust: clamp(picks.reduce((sum,r)=>sum+getAverageRelationship(r.name),0)/picks.length + 15, 30, 95)
    });
    appendLog(game, `A new alliance forms between ${picks.map(p=>p.name).join(", ")}.`);
  }
  renderAlliances(game.alliances);
}

/* ---------- Voting ---------- */
function runVoting(){
  const voters=game.living.filter(r=>r!==game.hc && !game.targets.includes(r));
  const votes={};
  game.targets.forEach(t=>votes[t.name]=0);

  const playerEligible = voters.includes(game.player);

  function finishVoting(){
    voters.filter(v=>v!==game.player).forEach(v=>{
      const choice=aiVote(v, game.targets);
      votes[choice.name]++;
      appendLog(game, `${v.name} votes to exile ${choice.name}.`);
    });
    tallyVotes(votes);
  }

  if(playerEligible && game.living.includes(game.player)){
    promptButtons("Cast your vote to exile.", game.targets.map(t=>({
      label: t.name,
      value: t,
      onSelect:(choice)=>{
        clearDecision();
        votes[choice.name]++;
        appendLog(game, `You vote to exile ${choice.name}.`);
        finishVoting();
      }
    })));
  } else {
    finishVoting();
  }
}

function aiVote(voter, targets){
  const scored = targets.map(t=>({
    rival:t,
    score: aiThreatScore(voter,t) + (getResentment(voter.name,t.name))*0.7
  }));
  scored.sort((a,b)=>b.score-a.score);
  const pick = scored[0].rival;
  adjustRelationship(game.relationships, pick.name, voter.name, -3);
  return pick;
}

function tallyVotes(votes){
  const sorted=Object.entries(votes).sort((a,b)=>b[1]-a[1]);
  const highest=sorted[0][1];
  const tied=sorted.filter(([_,count])=>count===highest);
  let exiledName;
  if(tied.length>1){
    const tiedTargets=game.targets.filter(t=>tied.some(([name])=>name===t.name));
    appendLog(game, `Votes tie between ${tiedTargets.map(t=>t.name).join(" and ")}.`);
    const breaker = game.hc;
    if(breaker.isPlayer && game.living.includes(game.player)){
      promptButtons("You must break the tie. Who do you exile?", tiedTargets.map(t=>({
        label:t.name,
        value:t,
        onSelect:(choice)=>{
          clearDecision();
          appendLog(game, `${breaker.name} breaks the tie, exiling ${choice.name}.`);
          exiledName=choice.name;
          finalizeEviction(exiledName, votes);
        }
      })));
      return;
    }
    const choice=aiVote(breaker, tiedTargets);
    appendLog(game, `${breaker.name} breaks the tie, exiling ${choice.name}.`);
    exiledName=choice.name;
  } else {
    exiledName=sorted[0][0];
  }
  finalizeEviction(exiledName, votes);
}

function finalizeEviction(name, votes){
  const exiled = game.targets.find(t=>t.name===name);
  if(!exiled) return;
  appendLog(game, `${exiled.name} is exiled from the house.`);
  game.eliminationOrder.push(exiled);
  game.living=game.living.filter(r=>r!==exiled);
  game.targets=[];
  game.safetyWinner=null;
  removeFromAlliances(exiled.name);
  game.relationships.delete(exiled.name);
  game.relationships.forEach(inner=>inner.delete(exiled.name));
  game.resentments.delete(exiled.name);
  game.resentments.forEach(inner=>inner.delete(exiled.name));
  renderAlliances(game.alliances);
  if(exiled.isPlayer){
    appendLog(game, `You have been exiled. You will influence the Council if you make it.`);
  }
  votes[name]=(votes[name]||0);
  appendLog(game, `Vote summary: ${Object.entries(votes).map(([n,c])=>`${n} (${c})`).join(", ")}.`);
  game.phase="postVote";
  advancePhase();
}

function removeFromAlliances(name){
  game.alliances = game.alliances.map(a=>({
    members: a.members.filter(m=>m!==name),
    trust: a.trust
  })).filter(a=>a.members.length>1);
}

function concludeWeek(){
  game.phase="awaitingNextWeek";
  continueBtn.textContent="Next Week";
  if(game.living.length<=3){
    runFinale();
  }
}

/* ---------- Resentment Tracking ---------- */
function getResentment(source, target){
  const map=game.resentments.get(source);
  if(!map) return 0;
  return map.get(target)||0;
}

function addResentment(source, target, amount){
  if(!game.resentments.has(source)) game.resentments.set(source,new Map());
  const map=game.resentments.get(source);
  map.set(target, clamp((map.get(target)||0)+amount, 0, 100));
}

/* ---------- Finale ---------- */
function runFinale(){
  weekScreen.classList.add("hidden");
  finaleScreen.classList.remove("hidden");
  finaleEvents.innerHTML="";
  clearDecision();
  clearDecision(finaleDecision);

  const finalists=[...game.living];
  const council=game.eliminationOrder.slice(-5);
  const log=[];
  log.push(`Finalists: ${finalists.map(f=>f.name).join(", ")}.`);
  if(council.length){
    log.push(`The Council: ${council.map(c=>c.name).join(", ")}.`);
  }

  const votes={};
  finalists.forEach(f=>votes[f.name]=0);

  const processVote=(juror)=>{
    if(juror.isPlayer){
      return new Promise(resolve=>{
        promptButtons("You are on the Council. Cast your vote for the Regent Rival.", finalists.map(f=>({
          label:f.name,
          value:f,
          onSelect:(choice)=>{
            clearDecision(finaleDecision);
            log.push(`You vote for ${choice.name}.`);
            votes[choice.name]++;
            resolve();
          }
        })), finaleDecision);
      });
    }
    const choice=pickFinalVote(juror, finalists);
    votes[choice.name]++;
    log.push(`${juror.name} votes for ${choice.name}.`);
    return Promise.resolve();
  };

  const sequence = council.reduce((p,juror)=>p.then(()=>processVote(juror)), Promise.resolve());

  sequence.then(()=>{
    const result=findWinner(votes, finalists);
    let winner=result.winner;
    if(result.tie.length){
      log.push(`Council tie between ${result.tie.join(" and ")}. ${result.breaker.name} casts the deciding vote for ${result.winner.name}.`);
    }
    log.push(`Final vote tally: ${Object.entries(votes).map(([n,c])=>`${n} (${c})`).join(", ")}.`);
    log.push(`<strong>${winner.name}</strong> is crowned Regent Rival!`);
    finaleEvents.innerHTML=log.map(l=>`<p>${l}</p>`).join("");
  });
}

function pickFinalVote(juror, finalists){
  const allied = finalists.filter(f=>sameAlliance(game.alliances, juror.name, f.name));
  if(allied.length && Math.random()<0.6 + juror.loyalty*0.05){
    return pickWeighted(allied, {type:"jury"});
  }
  const scored=finalists.map(f=>({
    rival:f,
    score: getRelationship(game.relationships, juror.name, f.name)*0.5 + f.strategy*juror.strategy + f.social*juror.social*0.2
  }));
  scored.sort((a,b)=>b.score-a.score);
  return scored[0].rival;
}

function findWinner(votes, finalists){
  let max=0, leaders=[];
  Object.entries(votes).forEach(([name,count])=>{
    if(count>max){max=count;leaders=[name];}
    else if(count===max){leaders.push(name);} });
  if(leaders.length===1){
    return {winner: finalists.find(f=>f.name===leaders[0]), tie:[], breaker:null};
  }
  const sorted=Object.entries(votes).sort((a,b)=>a[1]-b[1]);
  const lowestName=sorted[0][0];
  const breaker=finalists.find(f=>f.name===lowestName) || finalists[0];
  const contenders=finalists.filter(f=>leaders.includes(f.name));
  const choice=pickFinalVote(breaker, contenders);
  votes[choice.name]=(votes[choice.name]||0)+1;
  return {winner: choice, tie: leaders, breaker};
}

/* ---------- Alliance Setup ---------- */
function makeInitialAlliances(roster, relationships){
  const pool=shuffle([...roster]);
  const alliances=[];
  while(pool.length>0){
    const size=clamp(Math.floor(Math.random()*3)+2, 2, Math.min(4, pool.length));
    const groupMembers=pool.splice(0,size);
    const trust=clamp(groupMembers.reduce((sum,r)=>sum+(r.social+r.loyalty)*7,0)/groupMembers.length + Math.random()*10, 25, 90);
    const memberNames=groupMembers.map(r=>r.name);
    if(relationships){
      memberNames.forEach(name=>{
        memberNames.filter(n=>n!==name).forEach(other=>{
          adjustRelationship(relationships, name, other, 5);
        });
      });
    }
    alliances.push({members:memberNames, trust:clamp(trust, 20, 90)});
  }
  return alliances;
}

/* ---------- Event Hooks ---------- */
editCastBtn.onclick=()=>{
  weekScreen.classList.add("hidden");
  finaleScreen.classList.add("hidden");
  castEditor.classList.remove("hidden");
};

startBtn.onclick=startGame;
resetBtn.onclick=()=>location.reload();
restartBtn.onclick=()=>location.reload();

/* ---------- Initialize ---------- */
loadDefaultCast();
