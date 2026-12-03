/* Counterfactual workload simulation, not an experiment on children's retention. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),out=path.join(root,'tmp/qa');fs.mkdirSync(out,{recursive:true});
const words=JSON.parse(fs.readFileSync(path.join(root,'client/public/words.json')));
const L=require(path.join(root,'client/public/learning.js')),legacy=require('./fixtures/learning-v15.cjs');
const shift=(day,n)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const empty=()=>({records:{},logs:[],attempts:[],progressVersion:3,limit:20,dailyMinutes:10});
function simulate(engine,{length=90,absent=[],wrongEvery=0,skipEvery=0,legacyMode=false,partial=false,seedBacklog=0}={}){
 const s=empty(),days=[];let answers=0;
 for(const w of words.slice(0,seedBacklog))s.records[w[0]]={views:1,completedOn:'2025-12-20',firstSeen:'2025-12-20',due:'2025-12-21',streak:0};
 for(let i=0;i<length;i++){
  const day=shift('2026-01-01',i),next=n=>shift(day,n);
  if(absent.includes(i)){days.push({day,absent:true,dueAfter:engine.due(s,words,day).length});continue}
  const plan=legacyMode?null:engine.ensurePlan(s,words,day);
  const count=legacyMode?1:plan.rounds.length;let newCount=0,reviewed=0,steps=0;
  for(let r=0;r<count;r++){
   const entries=engine.build(s,words,day);
   for(const e of entries){
    if(partial&&steps>=12)break;steps++;
    const id=e.word[0];
    if(e.kind==='learn'){const rec=engine.record(s,id);rec.views=(rec.views||0)+1;rec.firstSeen||=day;rec.completedOn||=day;newCount++;}
    else if(e.kind==='quiz'){
     answers++;if(skipEvery&&answers%skipEvery===0)continue;
     engine.grade(s,id,!(wrongEvery&&answers%wrongEvery===0),day,next,{taskKey:e.key,kind:e.review?'review':'recall',newWord:!!e.sameDay});
     if(e.review){reviewed++;if(legacyMode)engine.record(s,id).autoReviewOfferedOn=day}
    }
   }
   if(!legacyMode)engine.completeRound(s,entries,day,r);
   if(partial)break;
  }
  const after=engine.due(s,words,day),overdue=after.map(w=>s.records[w[0]].due||shift(s.records[w[0]].completedOn,1));
  days.push({day,newCount,reviewed,steps,dueAfter:after.length,oldestOverdueDays:overdue.length?Math.max(...overdue.map(d=>Math.max(0,(new Date(day)-new Date(d))/86400000))):0,plannedNew:plan?.newIds.length,plannedReview:plan?.reviewIds.length,estimatedSeconds:plan?.estimatedSeconds});
 }
 return {days,summary:{introduced:Object.values(s.records).filter(r=>r.completedOn).length,firstAnswers:s.logs.length,peakPending:Math.max(...days.map(d=>d.dueAfter)),endPending:days.at(-1).dueAfter,maxPlannedSeconds:Math.max(...days.map(d=>d.estimatedSeconds||0)),maxDailySteps:Math.max(...days.map(d=>d.steps||0))},state:s};
}
const scenarios={
 legacy14:simulate(legacy,{length:14,legacyMode:true}),adaptive14:simulate(L,{length:14}),
 continuous90:simulate(L),returnAfterThreeDays:simulate(L,{absent:[7,8,9]}),
 incorrect20Percent:simulate(L,{wrongEvery:5}),skipped20Percent:simulate(L,{skipEvery:5}),
 shortVisits:simulate(L,{partial:true}),existing200Overdue:simulate(L,{seedBacklog:200})
};
assert(scenarios.adaptive14.summary.endPending<scenarios.legacy14.summary.endPending,'The new scheduler must reduce backlog in the same all-correct simulation');
assert.equal(scenarios.continuous90.summary.endPending,0,'Completing each scheduled day must not leave a growing backlog in the all-correct model');
assert.equal(scenarios.existing200Overdue.days[0].newCount,0,'Large inherited backlog must stop admission');
assert(scenarios.existing200Overdue.summary.endPending<200,'Inherited backlog must recover instead of being abandoned');
assert.equal(scenarios.returnAfterThreeDays.summary.endPending,0,'Three missed days must recover without duplicating missed slots');
for(const [name,result]of Object.entries(scenarios)){
 if(name==='legacy14')continue;
 assert(result.days.every(d=>d.absent||d.estimatedSeconds<=480),'Base plan must fit 80% of the 10 minute budget: '+name);
 assert(result.days.every(d=>d.absent||d.plannedNew<=20),'New word ceiling must hold: '+name);
}
// Freeze within a day, keep unseen tasks after skips, and cover every new word.
const s=empty(),date='2026-11-24',p=L.ensurePlan(s,words,date),serialized=JSON.stringify(p);
assert.equal(JSON.stringify(L.ensurePlan(s,words,date)),serialized);
for(const round of p.rounds){const fresh=round.filter(e=>e.kind==='learn');for(const e of fresh){const check=round.findIndex(c=>c.id===e.id&&c.kind==='quiz');assert(check>round.indexOf(e));assert.equal(round.filter(c=>c.id===e.id&&c.kind==='quiz').length,1)}}
assert.equal(L.pending(s,L.build(s,words,date),date).length,p.rounds[0].filter(e=>e.kind==='quiz').length);
// Different time budgets and a low-success history must affect admission.
for(const minutes of [5,10,15]){
 const limited=empty();limited.dailyMinutes=minutes;limited.limit=5;
 const plan=L.ensurePlan(limited,words,date);
 assert(plan.estimatedSeconds<=minutes*60*.8);assert(plan.newIds.length<=5);
}
// Parent settings apply today; the active daily round keeps its saved checkpoint.
const settings=empty();settings.limit=10;assert.equal(L.ensurePlan(settings,words,date).newIds.length,10);
settings.limit=20;assert.equal(L.ensurePlan(settings,words,date).newIds.length,16);
settings.dailyMinutes=15;const twenty=L.ensurePlan(settings,words,date);assert.equal(twenty.newIds.length,20);
settings.activeRound={date,dailyRound:0,entries:twenty.rounds[0],index:3};
settings.limit=5;assert.equal(L.ensurePlan(settings,words,date),twenty);assert(L.planChangePending(settings,date));
L.applyAfterRound(settings,date);assert.equal(settings.activeRound.index,3);
settings.dailyPlan.completed.push(0);
L.applyAfterRound(settings,date);assert.equal(settings.activeRound,undefined);
assert.equal(L.ensurePlan(settings,words,date).newIds.length,5);assert.equal(L.planChangePending(settings,date),false);
const afterFive=empty();afterFive.dailyMinutes=15;
for(const w of words.slice(0,5)){
 afterFive.records[w[0]]={views:1,firstSeen:date,completedOn:date};
 L.grade(afterFive,w[0],true,date,n=>shift(date,n),{newWord:true});
}
const remaining=L.planProgress(afterFive,date,L.ensurePlan(afterFive,words,date));
assert.deepEqual(remaining,{learned:5,fresh:15,recall:0,review:0});
const slower=empty();slower.dailyMinutes=15;L.observe(slower,'learn',35000);
assert.equal(L.ensurePlan(slower,words,date).newIds.length,15);
assert.equal(slower.dailyPlan.newConstraint,'time');
slower.dailyMinutes=20;
assert.equal(L.ensurePlan(slower,words,date).newIds.length,20);
const struggling=empty();struggling.logs=words.slice(0,10).map(w=>({id:w[0],day:shift(date,-1),ok:false}));
assert.equal(L.ensurePlan(struggling,words,date).newIds.length,0);
const slow=empty();L.observe(slow,'quiz',24000);L.observe(slow,'learn',40000);
assert(L.ensurePlan(slow,words,date).newIds.length<p.newIds.length,'Observed slower work must reduce admission');
const exposed=empty();for(const w of words.slice(0,20))exposed.records[w[0]]={views:1,completedOn:shift(date,-1),firstSeen:shift(date,-1),autoReviewOfferedOn:date};
assert.equal(L.reviewPlan(exposed,words,date).length,20,'Legacy exposure flags may not hide pending review');
assert.equal(new Set(L.reviewPlan(exposed,words,date).map(w=>w[0])).size,20);
assert.notDeepEqual(L.reviewPlan(exposed,words,date).map(w=>w[0]),L.reviewPlan(exposed,words,shift(date,1)).map(w=>w[0]),'Equal-priority reviews must not always start at the same word');
const spiral=empty();spiral.limit=5;spiral.dailyMinutes=15;
for(const w of words.slice(0,5))spiral.records[w[0]]={views:1,completedOn:shift(date,-7),firstSeen:shift(date,-7),last:shift(date,-3),due:date,correct:2,streak:2};
const spiralPlan=L.ensurePlan(spiral,words,date);assert(spiralPlan.rounds.flat().some(e=>e.kind==='context'&&spiral.records[e.id]?.streak>=2),'Stable old words should appear in a sentence when there is time');
const issue=[],result={checkedAt:new Date().toISOString(),checks:['14 day legacy comparison','90 day continuous workload','three missed days','20% first-answer errors','20% skips','short visits','200 inherited overdue words','time budget','stable daily plan','every new word has a recall'],scenarios:Object.fromEntries(Object.entries(scenarios).map(([name,r])=>[name,{days:r.days,summary:r.summary}])),issues:issue,limits:['Simulation uses stated response assumptions; it cannot measure actual learning, attention or pronunciation.','Timing uses initial cost estimates and excludes voluntary extra practice; retries use reserved time but actual sessions can exceed estimates.']};
fs.writeFileSync(path.join(out,'scheduler.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify(Object.fromEntries(Object.entries(scenarios).map(([k,r])=>[k,r.summary])),null,2));
