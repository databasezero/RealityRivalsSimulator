/* ===== Reality Rivals Simulator – script.js ===== */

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
const weekTitle = document.getElementById("week-title");
const weekEvents = document.getElementById("week-events");
const finaleEvents = document.getElementById("finale-events");

let cast = [];
let alliances = [];
let week = 1;
let eliminationOrder = [];
let lastHouseCaptain = null;

/* ---------- Utility helpers ---------- */
function shuffle(arr){ return arr.sort(()=>Math.random()-0.5); }
function randPick(arr){ return arr[Math.floor(Math.random()*arr.length)]; }
function randPickMany(arr,n){
  if(n<=0) return [];
  if(arr.length<=n) return [...arr];
  return shuffle([...arr]).slice(0,n);
}

/* ---------- Load default cast ---------- */
async function loadDefaultCast(){
  const res = await fetch("data/cast.json");
  cast = await res.json();
  renderCastEditor();
}

/* ---------- Cast Editor ---------- */
function renderCastEditor(){
  castList.innerHTML = "";
  cast.forEach((r,i)=>{
    const row=document.createElement("div");
    row.className="cast-slot";
    row.innerHTML=`
      <input data-index="${i}" value="${r.name}" />
      <span>Challenge:${r.challenge}</span>
    `;
    castList.appendChild(row);
  });
}

addRivalBtn.onclick=()=>{
  cast.push({name:"New Rival",challenge:3});
  renderCastEditor();
};

function updateCastNames(){
  document.querySelectorAll("#cast-list input").forEach(inp=>{
    const i=+inp.dataset.index;
    cast[i].name=inp.value.trim()||`Rival ${i+1}`;
  });
}

/* ---------- Week Simulation ---------- */
function startGame(){
  updateCastNames();
  castEditor.classList.add("hidden");
  weekScreen.classList.remove("hidden");
  startBtn.classList.add("hidden");
  resetBtn.classList.remove("hidden");
  shuffle(cast);
  alliances = makeInitialAlliances();
  week = 1;
  eliminationOrder = [];
  lastHouseCaptain = null;
  nextWeek();
}

function nextWeek(){
  if(cast.length<=3){ return runFinale(); }

  let log=[];
  log.push(`Week ${week} begins. ${cast.length} rivals remain.`);

  const eligibleForHC = cast.filter(r=>r!==lastHouseCaptain);
  const hc=pickBySkill(eligibleForHC.length?eligibleForHC:cast);
  log.push(`${hc.name} wins the House Captain challenge!`);

  // nominations
  const potentialTargets=cast.filter(r=>r!==hc);
  const targets=randPickMany(potentialTargets,2);
  log.push(`${hc.name} nominates ${targets[0].name} and ${targets[1].name} as Targets.`);

  // safety pass
  const safetyCompetitors = buildSafetyCompetitors(cast, hc, targets);
  const spWinner=pickBySkill(safetyCompetitors);
  const opponents = safetyCompetitors.filter(r=>r!==spWinner).map(r=>r.name);
  const opponentsText = opponents.length ? ` against ${opponents.join(", ")}` : "";
  log.push(`${spWinner.name} wins the Safety Pass challenge${opponentsText}.`);

  const safetyResult = resolveSafetyPass(spWinner, hc, targets, potentialTargets);
  if(safetyResult.saved){
    log.push(`${spWinner.name} grants safety to ${safetyResult.saved.name}.`);
    if(safetyResult.replacement){
      log.push(`${hc.name} names ${safetyResult.replacement.name} as the Replacement Target.`);
    } else {
      log.push(`${hc.name} cannot name a replacement, leaving only one Target for the vote.`);
    }
  } else {
    log.push(`${spWinner.name} keeps nominations the same.`);
  }

  // vote
  const eligibleVoters=cast.filter(r=>!targets.includes(r)&&r!==hc);
  const voteResult=voteOut(eligibleVoters,targets,hc);
  const exiled=voteResult.exiled;
  const voteSummary = Object.entries(voteResult.votes)
    .map(([name,count])=>`${name} (${count})`).join(", ");
  log.push(`Votes: ${voteSummary}.`);
  if(voteResult.tieBreak){
    log.push(`Tie! ${hc.name} breaks the tie, choosing to exile ${exiled.name}.`);
  }
  log.push(`${exiled.name} is exiled from the house.`);

  // update game state
  eliminationOrder.push(exiled);
  cast=cast.filter(r=>r!==exiled);
  alliances = alliances
    .map(group=>group.filter(name=>name!==exiled.name))
    .filter(group=>group.length>0);
  lastHouseCaptain = hc;

  // display
  weekTitle.textContent=`Week ${week}`;
  weekEvents.innerHTML=log.map(l=>`<p>${l}</p>`).join("");
  week++;
}

nextWeekBtn.onclick=()=>nextWeek();

/* ---------- Finale ---------- */
function runFinale(){
  weekScreen.classList.add("hidden");
  finaleScreen.classList.remove("hidden");

  let log=[];
  log.push(`Final 3 reached: ${cast.map(c=>c.name).join(", ")}.`);

  // Council votes (jury)
  const votes={};
  cast.forEach(c=>votes[c.name]=0);
  const council = eliminationOrder.slice(-5);
  if(council.length){
    log.push(`The Council convenes: ${council.map(c=>c.name).join(", ")}.`);
  } else {
    log.push(`With no Council available, the audience crown will be random!`);
  }

  council.forEach(j=>{
    const choice=pickByRelationship(j,cast);
    votes[choice.name]++;
    log.push(`${j.name} votes for ${choice.name}.`);
  });

  const finaleResult=findWinner(votes,cast);
  const winner=finaleResult.winner;
  if(finaleResult.tie.length){
    log.push(`Council tie between ${finaleResult.tie.join(" and ")}. ${finaleResult.breaker.name} holds the deciding vote and selects ${winner.name}.`);
    votes[winner.name]=(votes[winner.name]||0)+1;
  }
  log.push(`Final vote tally: ${Object.entries(votes).map(([n,c])=>`${n} (${c})`).join(", ")}.`);
  log.push(`<strong>${winner.name}</strong> is crowned the Regent Rival!`);

  finaleEvents.innerHTML=log.map(l=>`<p>${l}</p>`).join("");
}

/* ---------- Logic helpers ---------- */
function pickBySkill(arr){
  // weighted by challenge stat (1–5)
  if(!arr.length) return null;
  const total=arr.reduce((s,a)=>s+a.challenge,0);
  let r=Math.random()*total;
  for(const a of arr){
    r-=a.challenge;
    if(r<=0) return a;
  }
  return arr[0];
}

function voteOut(voters,targets,hc){
  // simple majority vote with random + mild alliance bias
  const votes={};
  targets.forEach(t=>votes[t.name]=0);
  voters.forEach(v=>{
    let choice;
    const allies=alliances.find(a=>a.includes(v.name));
    if(allies && Math.random()<0.6){
      // vote opposite alliance
      choice=randPick(targets.filter(t=>!allies.includes(t.name)));
    } else choice=randPick(targets);
    if(!choice){
      choice=randPick(targets);
    }
    votes[choice.name]=(votes[choice.name]||0)+1;
  });
  const sorted=Object.entries(votes).sort((a,b)=>b[1]-a[1]);
  const topScore=sorted[0][1];
  const tied=sorted.filter(([_,count])=>count===topScore).map(([name])=>name);
  if(tied.length>1){
    const tiedTargets=targets.filter(t=>tied.includes(t.name));
    const hcChoice=tieBreakVote(hc,tiedTargets);
    return {exiled:hcChoice,votes,tieBreak:true};
  }
  const exiledName=sorted[0][0];
  const exiled=targets.find(t=>t.name===exiledName);
  return {exiled,votes,tieBreak:false};
}

function makeInitialAlliances(){
  const shuffled=shuffle(cast.map(c=>c.name));
  const groups=[];
  while(shuffled.length>0){
    groups.push(shuffled.splice(0,Math.ceil(Math.random()*3+1)));
  }
  return groups;
}

function pickByRelationship(juror,finalists){
  // preference: favour fellow alliance members, otherwise skill based
  const allies = alliances.find(a=>a.includes(juror.name)) || [];
  const allyFinalists = finalists.filter(f=>allies.includes(f.name));
  if(allyFinalists.length && Math.random()<0.7){
    return pickBySkill(allyFinalists);
  }
  return pickBySkill(finalists);
}

function findWinner(votes,finalists){
  let max=0,leaders=[];
  for(const [n,c] of Object.entries(votes)){
    if(c>max){max=c;leaders=[n];}
    else if(c===max){leaders.push(n);}
  }
  if(leaders.length===1){
    return {winner: finalists.find(c=>c.name===leaders[0]), tie:[], breaker:null};
  }
  const orderedByVotes=Object.entries(votes).sort((a,b)=>a[1]-b[1]);
  const lowestName=orderedByVotes[0][0];
  const thirdPlace=finalists.find(f=>f.name===lowestName) || finalists[0];
  const contenders = finalists.filter(f=>leaders.includes(f.name));
  const breakerChoice = pickByRelationship(thirdPlace, contenders);
  return {winner: breakerChoice, tie: leaders.map(n=>n), breaker: thirdPlace};
}

function buildSafetyCompetitors(allPlayers, hc, targets){
  const competitorSet = new Set([...targets, hc]);
  const remaining = allPlayers.filter(r=>!competitorSet.has(r));
  randPickMany(remaining,3).forEach(r=>competitorSet.add(r));
  return Array.from(competitorSet);
}

function resolveSafetyPass(spWinner, hc, targets, pool){
  const result={saved:null,replacement:null};
  const currentTargets=[...targets];
  if(currentTargets.includes(spWinner)){
    result.saved=spWinner;
  } else {
    const allies=alliances.find(a=>a.includes(spWinner.name))||[];
    const allyTargets=currentTargets.filter(t=>allies.includes(t.name));
    if(allyTargets.length && Math.random()<0.7){
      result.saved=pickBySkill(allyTargets);
    } else if(Math.random()<0.3){
      result.saved=randPick(currentTargets);
    }
  }

  if(result.saved){
    const savedIndex=targets.indexOf(result.saved);
    if(savedIndex>-1){
      targets.splice(savedIndex,1);
    }
    const eligibleReplacements=pool.filter(r=>r!==hc && r!==spWinner && r!==result.saved && !targets.includes(r));
    const fallbackPool=pool.filter(r=>r!==hc && r!==result.saved && !targets.includes(r));
    const replacement=pickBySkill(eligibleReplacements.length?eligibleReplacements:fallbackPool);
    if(replacement){
      targets.push(replacement);
      result.replacement=replacement;
    }
  }

  return result;
}

function tieBreakVote(hc,tiedTargets){
  const allies=alliances.find(a=>a.includes(hc.name))||[];
  const nonAllies=tiedTargets.filter(t=>!allies.includes(t.name));
  if(nonAllies.length){
    return pickBySkill(nonAllies);
  }
  return pickBySkill(tiedTargets);
}

/* ---------- Navigation ---------- */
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
