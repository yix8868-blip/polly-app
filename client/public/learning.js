/* Device-local scheduling. Exposure never counts as retrieval. */
(function(root){
 const L={},VERSION=1,INTERVALS=[1,3,7,14,30];
 const shift=(date,n)=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
 const age=(date,earlier)=>Math.max(0,Math.round((new Date(date)-new Date(earlier))/86400000)||0);
 const hash=text=>{let n=2166136261;for(const c of text)n=Math.imul(n^c.charCodeAt(0),16777619);return n>>>0};
 L.record=(s,id)=>s.records[id]||(s.records[id]={correct:0,wrong:0,streak:0});
 L.status=(s,id,date)=>{const r=s.records[id];if(r?.excluded)return ['paused','暂不学习'];if(r?.known)return ['known','自报已会 · 待抽检'];const attempts=s.logs.filter(l=>l.id===id).slice(-3);if(attempts.length===3&&attempts.every(l=>!l.ok))return ['difficult','重点困难词'];if(r?.streak>=3)return ['familiar','回忆稳定'];if(r?.due&&r.due<=date||r?.views&&(r.completedOn||r.firstSeen)&&(r.completedOn||r.firstSeen)<date&&!r.last)return ['due','到期复习'];if(r?.last)return ['learning','正在巩固'];if(r?.views)return ['seen','看过 · 待验证'];return ['new','新词'];};
 L.grade=(s,id,ok,date,next,extra={})=>{
  const baseKey=extra.taskKey?.replace(/:retry$/,'');
  const repeatedTask=baseKey&&s.attempts.some(a=>a.id===id&&a.taskKey?.replace(/:retry$/,'')===baseKey);
  const first=!repeatedTask&&!s.logs.some(l=>l.id===id&&l.day===date),r=L.record(s,id);
  if(!repeatedTask&&['listen','read','phrase'].includes(extra.ability)){
   r.abilities=r.abilities||{};const a=r.abilities[extra.ability]||(r.abilities[extra.ability]={correct:0,wrong:0});
   if(a.last!==date){a.last=date;a.ok=ok;a.correct+=ok?1:0;a.wrong+=ok?0:1;}
  }
  s.attempts.push({id,ok,day:date,time:Date.now(),first,...extra});
  if(first){
   r.correct=(r.correct||0)+(ok?1:0);r.wrong=(r.wrong||0)+(ok?0:1);
   r.streak=ok?(r.streak||0)+1:0;r.known=false;r.last=date;
   r.due=next(ok?INTERVALS[Math.min(r.streak-1,4)]:1);
   s.logs.push({id,ok,day:date,...extra});
  }
  return first;
 };
 L.introduced=(s,r)=>!!(r&&(r.completedOn||r.last||r.known||s.progressVersion!==3&&r.views&&r.firstSeen));
 L.due=(s,words,date)=>words.filter(w=>{const r=s.records[w[0]];return r&&!r.excluded&&L.introduced(s,r)&&(r.due?r.due<=date:!r.known&&!r.last&&r.views&&(r.completedOn||r.firstSeen)<date)});
 L.fresh=(s,words)=>words.filter(w=>{const r=s.records[w[0]];return !r?.excluded&&!r?.known&&!L.introduced(s,r)});
 L.dailyMinuteOptions=[5,10,15,20];
 const learnedToday=(s,r,date)=>L.introduced(s,r)&&(r.completedOn||r.firstSeen)===date;
 L.planProgress=(s,date,plan)=>{
  const answered=new Set(s.logs.filter(log=>log.day===date).map(log=>log.id));
  const learned=Object.values(s.records).filter(r=>learnedToday(s,r,date)).length;
  const fresh=plan.newIds.filter(id=>!s.records[id]?.excluded&&!L.introduced(s,s.records[id])).length;
  const recall=plan.newIds.filter(id=>!s.records[id]?.excluded&&!s.records[id]?.known&&learnedToday(s,s.records[id],date)&&!answered.has(id)).length;
  const review=plan.reviewIds.filter(id=>!s.records[id]?.excluded&&!answered.has(id)).length;
  return {learned,fresh,recall,review};
 };
 // Risk ordering, with every fourth place reserved for the oldest due word.
 // Date-seeded ties vary between days; a saved plan never reshuffles on reload.
 L.reviewPlan=(s,words,date)=>{
  const dueKey=w=>s.records[w[0]].due||shift(s.records[w[0]].completedOn||s.records[w[0]].firstSeen,1);
  const score=w=>{const r=s.records[w[0]],last=s.logs.filter(l=>l.id===w[0]).at(-1);return age(date,dueKey(w))*2+(!r.last?12:0)+(last&&!last.ok?12:0)+(r.effort?4:0)};
  const tie=(a,b)=>hash(date+a[0])-hash(date+b[0]);
  const pending=L.due(s,words,date).filter(w=>!s.logs.some(l=>l.id===w[0]&&l.day===date));
  const risk=[...pending].sort((a,b)=>score(b)-score(a)||tie(a,b));
  const oldest=[...pending].sort((a,b)=>dueKey(a).localeCompare(dueKey(b))||tie(a,b));
  const result=[],used=new Set();
  while(result.length<pending.length){const list=result.length%4===3?oldest:risk;while(list.length&&used.has(list[0][0]))list.shift();const w=list.shift();if(w){used.add(w[0]);result.push(w)}}
  return result;
 };
 L.observe=(s,kind,ms)=>{
  if(!['learn','quiz'].includes(kind)||!Number.isFinite(ms)||ms<1000||ms>120000)return;
  s.learningPace=s.learningPace||{};const p=s.learningPace,key=kind+'Ms';
  p[key]=Math.round((p[key]||ms)*.8+ms*.2);
 };
 L.capacity=s=>{
  const minutes=L.dailyMinuteOptions.includes(s.dailyMinutes)?s.dailyMinutes:10;
  const quiz=Math.max(8,Math.min(25,(s.learningPace?.quizMs||12000)/1000));
  const learn=Math.max(12,Math.min(45,(s.learningPace?.learnMs||18000)/1000));
  return {minutes,seconds:minutes*60*.8,quiz,learn,newCost:learn+quiz};
 };
 // Forecast only already admitted words and this candidate cohort, assuming
 // correct answers. Errors/absence can add work; this is admission control,
 // not a claim to predict a child's memory or guarantee zero overdue words.
 L.forecast=(s,words,date,newCount=0)=>{
  const loads=Array(7).fill(0);
  for(const w of words){const r=s.records[w[0]];if(r?.excluded||!L.introduced(s,r))continue;
   let due=r.due||(!r.last&&!r.known?shift(r.completedOn||r.firstSeen,1):null),streak=r.streak||0;
   if(!due)continue;if(due<=date){due=shift(date,INTERVALS[Math.min(streak,4)]);streak++}
   for(let guard=0;guard<7&&due<=shift(date,7);guard++){
    const offset=age(due,date);if(offset>=1&&offset<=7)loads[offset-1]++;
    due=shift(due,INTERVALS[Math.min(streak,4)]);streak++;
   }
  }
  if(newCount){loads[0]+=newCount;loads[3]+=newCount}
  return loads;
 };
 const newLimit=s=>Math.max(0,Math.min(20,Number(s.limit)||10));
 function dailyCheckpoint(s,date){
  const active=s.activeRound;
  if(active?.date===date&&!active.queue&&!active.practice&&!active.extra&&active.dailyRound>=0)return active;
  return null;
 }
 L.planChangePending=(s,date)=>{
  const plan=s.dailyPlan;
  return plan?.version===VERSION&&plan.date===date&&
   (plan.newLimit!==newLimit(s)||plan.minutes!==L.capacity(s).minutes);
 };
 L.applyAfterRound=(s,date)=>{
  const active=dailyCheckpoint(s,date);
  if(active&&L.planChangePending(s,date)&&s.dailyPlan.completed.includes(active.dailyRound))delete s.activeRound;
 };
 L.ensurePlan=(s,words,date)=>{
  const previous=s.dailyPlan,active=dailyCheckpoint(s,date);
  if(previous?.version===VERSION&&previous.date===date){
   if(!L.planChangePending(s,date))return previous;
   // Reuse the current round until its remaining questions are done.
   if(active&&previous.rounds[active.dailyRound])return previous;
   if(active)delete s.activeRound;
  }
  const cap=L.capacity(s),reviews=L.reviewPlan(s,words,date);
  const carry=words.filter(w=>{const r=s.records[w[0]];return r&&!r.excluded&&!r.known&&L.introduced(s,r)&&(r.completedOn||r.firstSeen)===date&&!s.logs.some(l=>l.id===w[0]&&l.day===date)});
  const introduced=words.filter(w=>learnedToday(s,s.records[w[0]],date)).length;
  const spent=(s.attempts||[]).filter(a=>a.day===date&&!a.retry).length*cap.quiz+introduced*cap.learn;
  const budget=Math.max(0,cap.seconds-spent-carry.length*cap.quiz);
  const reviewCount=Math.min(reviews.length,Math.floor(budget/cap.quiz));
  const chosen=reviews.slice(0,reviewCount),recent=s.logs.filter(l=>l.day>=shift(date,-3)&&l.day<date);
  const accuracy=recent.length?recent.filter(l=>l.ok&&!l.uncertain).length/recent.length:1;
  const ceiling=newLimit(s);
  const available=L.fresh(s,words),remainingGoal=Math.max(0,ceiling-introduced);
  const fitsTime=Math.floor((budget-reviewCount*cap.quiz)/cap.newCost);
  let n=Math.min(available.length,remainingGoal,fitsTime),newConstraint='';
  if(n<remainingGoal)newConstraint=n===available.length?'catalog':reviewCount?'review-time':'time';
  if(reviews.length>reviewCount){n=0;newConstraint='backlog'}
  else if(accuracy<.6&&n>0){n=0;newConstraint='accuracy'}
  else if(accuracy<.8&&n>5){n=5;newConstraint='accuracy'}
  const beforeForecast=n;
  while(n>0&&Math.max(...L.forecast(s,words,date,n))*cap.quiz>cap.seconds*.85)n--;
  if(n<beforeForecast)newConstraint='future-review';
  const fresh=available.slice(0,n),newWords=[...carry,...fresh],rounds=[];
  const baseSeconds=spent+newWords.length*cap.quiz+fresh.length*cap.learn+chosen.length*cap.quiz;let sceneSeconds=0;
  const count=Math.max(Math.ceil(newWords.length/5),Math.ceil(chosen.length/10));
  const chunk=(list,i)=>list.slice(Math.floor(i*list.length/count),Math.floor((i+1)*list.length/count));
  for(let i=0;i<count;i++){
   const nw=chunk(newWords,i),old=chunk(chosen,i),entries=[];
   const add=(w,kind,extra={})=>entries.push({id:w[0],kind,key:date+':'+i+':'+kind+':'+w[0],...extra});
   const learn=nw.filter(w=>!L.introduced(s,s.records[w[0]]));
   old.slice(0,3).forEach(w=>add(w,'quiz',{review:true}));
   learn.slice(0,2).forEach(w=>add(w,'learn'));
   old.slice(3,6).forEach(w=>add(w,'quiz',{review:true}));
   learn.slice(2).forEach(w=>add(w,'learn'));
   old.slice(6).forEach(w=>add(w,'quiz',{review:true}));
   // For very small new-only rounds, use a short scene before recall.
   if(learn.length&&entries.length<4){
    for(let k=entries.length;k<4&&baseSeconds+sceneSeconds+cap.learn<=cap.seconds;k++){add(nw[k%nw.length],'context');sceneSeconds+=cap.learn}
   }else{
    const stable=old.find(w=>(s.records[w[0]]?.streak||0)>=2);
    if(stable&&baseSeconds+sceneSeconds+cap.learn<=cap.seconds){add(stable,'context');sceneSeconds+=cap.learn}
   }
   nw.forEach((w,j)=>add(w,'quiz',{sameDay:true,quizType:s.readingMode==='read'&&j%2?'meaning':'listening'}));
   rounds.push(entries);
  }
  s.dailyPlan={version:VERSION,date,minutes:cap.minutes,newLimit:ceiling,newConstraint,newIds:newWords.map(w=>w[0]),reviewIds:chosen.map(w=>w[0]),rounds,completed:[],deferred:Math.max(0,reviews.length-reviewCount),forecast:L.forecast(s,words,date,n),estimatedSeconds:Math.round(baseSeconds+sceneSeconds),reason:reviews.length>reviewCount?'backlog':accuracy<.6?'reinforce':n===0&&reviews.length?'review':'mixed'};
  return s.dailyPlan;
 };
 L.nextRound=(s,words,date)=>{const p=L.ensurePlan(s,words,date);return p.rounds.findIndex((_,i)=>!p.completed.includes(i))};
 L.build=(s,words,date)=>{const p=L.ensurePlan(s,words,date),i=L.nextRound(s,words,date),map=new Map(words.map(w=>[w[0],w]));return i<0?[]:p.rounds[i].map(e=>({...e,word:map.get(e.id)})).filter(e=>e.word)};
 // An extra round is created only by an explicit click. It never edits the daily plan.
 L.extra=(s,words,date)=>{
  s.extraSerial=(Number.isSafeInteger(s.extraSerial)?s.extraSerial:0)+1;
  const pending=L.reviewPlan(s,words,date),newWords=L.fresh(s,words).slice(0,5);
  const freshIds=new Set(newWords.map(w=>w[0])),dueIds=new Set(pending.map(w=>w[0]));
  const lastAttempt=new Map();s.attempts.forEach((a,i)=>lastAttempt.set(a.id,i));
  const pool=words.filter(w=>!s.records[w[0]]?.excluded&&!freshIds.has(w[0])&&L.introduced(s,s.records[w[0]]));
  const old=pool.sort((a,b)=>Number(dueIds.has(b[0]))-Number(dueIds.has(a[0]))||(lastAttempt.get(a[0])??-1)-(lastAttempt.get(b[0])??-1)||hash(date+s.extraSerial+a[0])-hash(date+s.extraSerial+b[0])).slice(0,5);
  const entries=[],add=(w,kind,extra={})=>entries.push({word:w,kind,key:date+':extra:'+s.extraSerial+':'+kind+':'+w[0],...extra});
  old.slice(0,3).forEach(w=>add(w,'quiz',{review:true}));
  newWords.forEach(w=>add(w,'learn'));
  old.slice(3).forEach(w=>add(w,'quiz',{review:true}));
  newWords.forEach(w=>add(w,'quiz',{sameDay:true,quizType:s.readingMode==='read'?'meaning':'listening'}));
  return {entries,newIds:newWords.map(w=>w[0]),reviewIds:old.map(w=>w[0])};
 };
 // Explicit study modes are independent of daily admission recommendations.
 L.study=(s,words,date,kind)=>{
  s.studySerial=(Number.isSafeInteger(s.studySerial)?s.studySerial:0)+1;
  const newWords=kind==='new'?L.fresh(s,words).slice(0,5):[];
  const pending=kind==='review'?L.reviewPlan(s,words,date):[];
  const last=new Map();s.attempts.forEach((a,i)=>last.set(a.id,i));
  const old=kind==='review'?(pending.length?pending:words.filter(w=>!s.records[w[0]]?.excluded&&L.introduced(s,s.records[w[0]])).sort((a,b)=>(last.get(a[0])??-1)-(last.get(b[0])??-1))).slice(0,10):[];
  const entries=[],add=(w,type,extra={})=>entries.push({word:w,kind:type,key:date+':study:'+s.studySerial+':'+type+':'+w[0],...extra});
  newWords.forEach(w=>add(w,'learn'));
  old.forEach(w=>add(w,'quiz',{review:true}));
  newWords.forEach(w=>add(w,'quiz',{sameDay:true,quizType:'listening'}));
  return {entries,newIds:newWords.map(w=>w[0]),reviewIds:old.map(w=>w[0])};
 };
 L.pending=(s,entries,date,includeKnown=false)=>entries.filter(e=>{
  const id=e.id||e.word?.[0],r=s.records[id];
  return e.kind==='quiz'&&!e.retry&&!r?.excluded&&!(r?.known&&r.due>date&&!includeKnown)&&!s.attempts.some(a=>a.id===id&&a.taskKey===e.key);
 });
 L.completeRound=(s,entries,date,round)=>{
  if(s.dailyPlan?.date!==date||round<0||L.pending(s,entries,date).length)return false;
  if(!s.dailyPlan.completed.includes(round))s.dailyPlan.completed.push(round);return true;
 };
 L.summary=(s,words,date)=>{
  const p=L.ensurePlan(s,words,date),next=L.nextRound(s,words,date);
  const answered=id=>s.attempts.some(a=>a.id===id&&a.day===date);
  return {plan:p,next,done:next<0,newSeen:p.newIds.filter(id=>L.introduced(s,s.records[id])).length,newChecked:p.newIds.filter(answered).length,reviewed:p.reviewIds.filter(answered).length,remainingRounds:p.rounds.length-p.completed.length};
 };
 if(typeof module!=='undefined')module.exports=L;else root.Learning=L;
})(typeof window!=='undefined'?window:globalThis);
