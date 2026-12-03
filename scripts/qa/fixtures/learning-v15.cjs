/* Learning state is browser-local; daily first recall alone changes the schedule. */
(function(root){
 const L={};
 L.record=(s,id)=>s.records[id]||(s.records[id]={correct:0,wrong:0,streak:0});
 L.status=(s,id,date)=>{const r=s.records[id];if(r?.excluded)return ['paused','暂不学习'];if(r?.known)return ['known','自报已会 · 待抽检'];const attempts=s.logs.filter(l=>l.id===id).slice(-3);if(attempts.length===3&&attempts.every(l=>!l.ok))return ['difficult','重点困难词'];if(r?.streak>=3)return ['familiar','回忆稳定'];if(r?.due&&r.due<=date||r?.views&&(r.completedOn||r.firstSeen)&&(r.completedOn||r.firstSeen)<date&&!r.last)return ['due','到期复习'];if(r?.last)return ['learning','正在巩固'];if(r?.views)return ['seen','看过 · 待验证'];return ['new','新词'];};
 L.grade=(s,id,ok,date,next,extra={})=>{const first=!s.logs.some(l=>l.id===id&&l.day===date);const r=L.record(s,id);if(['listen','read','phrase'].includes(extra.ability)){r.abilities=r.abilities||{};const a=r.abilities[extra.ability]||(r.abilities[extra.ability]={correct:0,wrong:0});if(a.last!==date){a.last=date;a.ok=ok;a.correct+=ok?1:0;a.wrong+=ok?0:1;}}s.attempts.push({id,ok,day:date,time:Date.now(),first,...extra});if(first){r.correct=(r.correct||0)+(ok?1:0);r.wrong=(r.wrong||0)+(ok?0:1);r.streak=ok?(r.streak||0)+1:0;r.known=false;r.last=date;r.due=next(ok?[1,3,7,14,30][Math.min(r.streak-1,4)]:1);s.logs.push({id,ok,day:date,...extra});}return first;};
 L.introduced=(s,r)=>!!(r&&(r.completedOn||r.last||r.known||s.progressVersion!==3&&r.views&&r.firstSeen));
 L.due=(s,words,date)=>words.filter(w=>{const r=s.records[w[0]];return r&&!r.excluded&&L.introduced(s,r)&&(r.due?r.due<=date:!r.known&&!r.last&&r.views&&(r.completedOn||r.firstSeen)&&(r.completedOn||r.firstSeen)<date)});
 L.fresh=(s,words)=>words.filter(w=>{const r=s.records[w[0]];return !r?.excluded&&!r?.known&&!L.introduced(s,r)});
 L.reviewPlan=(s,words,date)=>{
  const dueKey=r=>{if(r.due)return r.due;const d=new Date((r.completedOn||r.firstSeen)+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10)};
  const shown=Object.values(s.records).filter(r=>r.autoReviewOfferedOn===date).length;
  return L.due(s,words,date).filter(w=>s.records[w[0]].autoReviewOfferedOn!==date).sort((a,b)=>{
   const x=s.records[a[0]],y=s.records[b[0]];
   // Words skipped yesterday are seen first; error/effort break ties without starving older dates.
   return dueKey(x).localeCompare(dueKey(y))||Number(!!y.wrong||!!y.effort)-Number(!!x.wrong||!!x.effort);
  }).slice(0,Math.max(0,5-shown));
 };
 // Daily review is capped at five offered words; the full backlog remains available on demand.
 // Seeing a review card does not count as answering it or change its due date.
 L.build=(s,words,date)=>{
  const due=L.due(s,words,date),reviews=L.reviewPlan(s,words,date);
  const fresh=L.fresh(s,words);
  const available=fresh.slice(0,20);
  if(!available.length)return reviews.map(word=>({word,kind:'quiz',review:true}));
  const ids=new Set(available.map(w=>w[0]));
  const revisit=words.filter(w=>{const r=s.records[w[0]];return !ids.has(w[0])&&!due.some(d=>d[0]===w[0])&&r&&!r.excluded&&!r.known&&(r.views||r.last)}).sort((a,b)=>(s.records[b[0]].wrong||0)-(s.records[a[0]].wrong||0));
  const learning=[...available,...revisit.slice(0,Math.max(0,20-available.length))];
  const entries=[],tested=new Set();let blockStart=0,reviewIndex=0;
  function review(){const word=reviews[reviewIndex++];if(word)entries.push({word,kind:'quiz',review:true})}
  function check(end){if(tested.size>=2)return;const w=learning.slice(blockStart,end-2).find(w=>!tested.has(w[0]));if(w){entries.push({word:w,kind:'quiz',quizType:tested.size?'listening':'meaning'});tested.add(w[0])}}
  // Start with the next new word; label old friends and place one after every five new words.
  learning.forEach((word,i)=>{entries.push({word,kind:'learn'});if((i+1)%10===0){check(i);blockStart=i+1}if((i+1)%5===0&&reviewIndex<reviews.length)review()});
  while(reviewIndex<reviews.length)review();
  return entries;
 };
 if(typeof module!=='undefined')module.exports=L;else root.Learning=L;
})(typeof window!=='undefined'?window:globalThis);
