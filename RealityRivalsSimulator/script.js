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
let jury = [];

/* ---------- Utility helpers ---------- */
function shuffle(arr){ return arr.sort(()=>Math.random()-0.5); }
function randPick(arr){ return arr[Math.floor(Math.random()*arr.length)]; }
function randPickMany(arr,n){ return shuffle([...arr]).slice(0,n); }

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
  nextWeek();
}

function nextWeek(){
  if(cast.length<=3){ return runFinale(); }

  let log=[];
  log.push(`Week ${week} begins. ${cast.length} rivals remain.`);

  const hc=pickBySkill(cast);
  log.push(`${hc.name} wins the House Captain challenge!`);

  // nominations
  const potentialTargets=cast.filter(r=>r!==hc);
  const targets=randPickMany(potentialTargets,2);
  log.push(`${hc.name} nominates ${targets[0].name} and ${targets[1].name} as Targets.`);

  // safety pass
  const spWinner=pickBySkill(cast);
  log.push(`${spWinner.name} wins the Safety Pass challenge!`);

  if(targets.includes(spWinner)){
    log.push(`${spWinner.name} uses the Safety Pass and is safe!`);
    const replacement=randPick(potentialTargets.filter(r=>!targets.includes(r)&&r!==spWinner));
    targets[targets.indexOf(spWinner)]=replacement;
    log.push(`${hc.name} names ${replacement.name} as the new Target.`);
  }

  // vote
  const eligibleVoters=cast.filter(r=>!targets.includes(r)&&r!==hc);
  const votes=voteOut(eligibleVoters,targets);
  const [exiled]=votes;
  log.push(`${exiled.name} is exiled from the house.`);

  // update game state
  jury.push(exiled);
  cast=cast.filter(r=>r!==exiled);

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
  jury.forEach(j=>{
    const choice=pickByRelationship(j,cast);
    votes[choice.name]++;
    log.push(`${j.name} votes for ${choice.name}.`);
  });

  const winner=findWinner(votes);
  log.push(`<strong>${winner.name}</strong> is crowned the Regent Rival!`);

  finaleEvents.innerHTML=log.map(l=>`<p>${l}</p>`).join("");
}

/* ---------- Logic helpers ---------- */
function pickBySkill(arr){
  // weighted by challenge stat (1–5)
  const total=arr.reduce((s,a)=>s+a.challenge,0);
  let r=Math.random()*total;
  for(const a of arr){
    r-=a.challenge;
    if(r<=0) return a;
  }
  return arr[0];
}

function voteOut(voters,targets){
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
    votes[choice.name]++;
  });
  const sorted=Object.entries(votes).sort((a,b)=>b[1]-a[1]);
  const exiledName=sorted[0][0];
  const exiled=targets.find(t=>t.name===exiledName);
  return [exiled,votes];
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
  // simple preference randomizer
  return pickBySkill(finalists);
}

function findWinner(votes){
  let max=0,win=null;
  for(const [n,c] of Object.entries(votes)){
    if(c>max){max=c;win=n;}
  }
  return cast.find(c=>c.name===win);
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
