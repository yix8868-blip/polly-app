const assert=require('node:assert/strict'),{phone,words,key}=require('./helpers/phone.cjs');
(async()=>{
 const p=phone();p.run(`state.records=Object.fromEntries(words.slice(0,200).map(w=>[w[0],{views:1,firstSeen:day(-5),completedOn:day(-5),due:day(-4)}]));delete state.dailyPlan;Learning.ensurePlan(state,words,day());startStudy('new')`);
 assert.equal(p.run('state.dailyPlan.newIds.length'),0,'The recommendation may advise no new words during backlog');assert.equal(p.run('current()[0]'),words[200][0]);assert.equal(p.run('stream.filter(e=>e.review).length'),0,'Explicit new-word mode must never be replaced by old reviews');
 const recommendation=p.run('JSON.stringify(state.dailyPlan)'),introduced=[];
 for(let r=0;r<10;r++){
  const ids=JSON.parse(p.run('JSON.stringify(extraInfo.newIds)'));assert.equal(ids.length,5);introduced.push(...ids);
  p.run('while(current()){if(mode==="quiz")grade(true);move()}');
  assert.equal(p.run('pendingRound().length'),0);if(r<9)p.run("startStudy('new',true)");
 }
 assert.equal(new Set(introduced).size,50);assert.equal(p.run('JSON.stringify(state.dailyPlan)'),recommendation);assert.equal(p.run('Learning.fresh(state,words).length'),350);
 console.log('PASS: 50 distinct new words despite 200 overdue words; each new word recalled; daily recommendations do not gate learning');
 const home=phone();home.run("nav('home')");assert.equal(home.run('preloadWords()[0][0]'),words[0][0]);home.run("startStudy('new');while(mode!=='quiz')move()");assert(home.run('preloadWords().some(w=>w[0]===words[5][0])'),'Next batch should warm while current recall is in progress');
 const q=phone();q.run("startStudy('new');move();move()");const saved=q.run('stream[index].key'),id=q.run('current()[0]');
 q.setDay('2026-11-21');q.listeners.visibilitychange();assert.equal(q.run('current()[0]'),id);assert.equal(q.run('stream[index].key'),saved);assert.equal(q.run('index'),2);
 const reopened=phone(q.storage,'2026-11-22');assert.equal(reopened.run('current()[0]'),id);assert.equal(reopened.run('index'),2);assert.equal(reopened.run('studyKind'),'new');
 reopened.run("startStudy('review');if(mode==='quiz')grade(true);move()");const reviewKey=reopened.run('stream[index]?.key');reopened.run("startStudy('new')");assert.equal(reopened.run('stream[index].key'),saved);reopened.run("startStudy('review')");assert.equal(reopened.run('stream[index]?.key'),reviewKey);
 const archive=await reopened.exported();const imported=phone();await imported.import(archive);assert.equal(imported.run('studyKind'),'review');imported.run("startStudy('new')");assert.equal(imported.run('stream[index].key'),saved);
 console.log('PASS: midnight and next-day restart retain the same new-word cursor; independent review/new queues; backup restores both modes');
 const wrong=phone();wrong.run("startStudy('new');while(mode!=='quiz')move();grade(false)");const failed=wrong.run('current()[0]'),due=wrong.run('state.records[current()[0]].due');
 wrong.setDay('2026-11-21');wrong.listeners.visibilitychange();assert(wrong.run('answered'));wrong.run('move();while(current()&&!stream[index].retry){if(mode==="quiz")grade(true);move()}');assert(wrong.run('!!stream[index]?.retry'));wrong.run('grade(true)');assert.equal(wrong.run(`state.logs.filter(a=>a.id===${JSON.stringify(failed)}).length`),1);assert.equal(wrong.run(`state.records[${JSON.stringify(failed)}].streak`),0);assert.equal(wrong.run(`state.records[${JSON.stringify(failed)}].due`),due);
 const legacyState={progressVersion:3,records:{cat:{views:1,completedOn:'2026-11-18',firstSeen:'2026-11-18',correct:2,due:'2026-11-20'}},logs:[],attempts:[],favorites:['cat']};
 const legacyEntries=[{id:'cat',kind:'quiz',review:true,key:'legacy:cat'},{id:'dog',kind:'learn',key:'legacy:dog:learn'},{id:'dog',kind:'quiz',sameDay:true,key:'legacy:dog:quiz'}];
 legacyState.activeRound={version:1,date:'2026-11-19',extra:true,practice:true,dailyRound:-1,index:0,extraInfo:{newIds:['dog'],reviewIds:['cat']},entries:legacyEntries};
 const upgraded=phone(new Map([[key,JSON.stringify(legacyState)]]));assert.equal(upgraded.run('studyKind'),'new');assert.equal(upgraded.run('current()[0]'),'dog');assert.equal(upgraded.run('stream.filter(e=>e.review).length'),0);assert.equal(upgraded.run('state.records.cat.correct'),2);assert(upgraded.run('state.favorites.includes("cat")'));
 console.log('PASS: a v15 mixed extra archive migrates its new words without forcing old review cards or losing scores/favourites');
 const exhausted=phone();exhausted.run("state.records=Object.fromEntries(words.map(w=>[w[0],{views:1,completedOn:day(-1),firstSeen:day(-1)}]));startStudy('new')");assert.equal(exhausted.run('current()'),undefined);assert(exhausted.run('sessionEnd().includes("词库的新词都认识过啦")'));assert.equal(exhausted.run('Learning.fresh(state,words).length'),0);
 console.log('PASS: correction after midnight cannot create another first score; exhausted vocabulary never silently restarts');
})().catch(error=>{console.error(error);process.exitCode=1});
