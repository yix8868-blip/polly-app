const $=s=>document.querySelector(s);
let words=[],details={},stream=[],index=0,page='home',revealed=false,answered=false,mode='learn',queue=null,answerOK=false,uncertain=false,swipeBusy=false,exposure=null,lastUndo=null,parentView=false,wordMeaningRevealed=false,practiceRound=false,soundUnlocked=false,audioTimer=null,audioGeneration=0,audioCardKey=null,roundSerial=0,roundAttemptStart=0,roundStarted=Date.now(),roundSeen=new Set(),spritePreload=new Map(),swipeTimer=null,swipeCleanup=null,roundDate="",dailyRoundIndex=-1,extraRound=false,extraInfo=null,studyKind='daily',calendarDate="";
const APP_VERSION='17.14';
const STORAGE_KEY='little-sprout-kids-v1';
let storageWarning=false,soundResumePending=false,soundResumeSerial=0;
let pendingCardAudio=null;
let state;try{state=JSON.parse(localStorage.getItem(STORAGE_KEY));if(!state)state=JSON.parse(localStorage.getItem(STORAGE_KEY+'-backup'))}catch{try{state=JSON.parse(localStorage.getItem(STORAGE_KEY+'-backup'))}catch{}}state=normalizeState(state);
function normalizeState(state){state=state||{};state.records=state.records||{};state.logs=state.logs||[];state.favorites=state.favorites||[];state.attempts=state.attempts||[];state.events=state.events||[];state.limit=5*Math.floor(Math.min(20,Math.max(5,Number(state.limit||state.newLimit)||10))/5);state.dailyMinutes=Learning.dailyMinuteOptions.includes(state.dailyMinutes)?state.dailyMinutes:10;state.readingMode=state.readingMode==='read'?'read':'listen';state.showMeaning=state.showMeaning!==false;state.autoSpeak=state.autoSpeak===true;state.audioMode=state.audioMode==='phrase'?'phrase':'word';if(state.autoSpeakDisabled!==true)state.autoSpeak=true;state.soundChoiceMade=state.soundChoiceMade===true||state.autoSpeak;state.contentVersion=2;state.studyRounds=state.studyRounds&&typeof state.studyRounds==='object'&&!Array.isArray(state.studyRounds)?state.studyRounds:{};return state}
const day=(offset=0)=>{const d=new Date();d.setDate(d.getDate()+offset);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
function save(){if(typeof PollyProgress!=='undefined'){storageWarning=!PollyProgress.save(STORAGE_KEY,state);return}try{if(state.backupDay!==day()){try{const previous=JSON.parse(localStorage.getItem(STORAGE_KEY));if(previous)localStorage.setItem(STORAGE_KEY+'-backup',JSON.stringify({...previous,events:[]}));state.backupDay=day()}catch{}}localStorage.setItem(STORAGE_KEY,JSON.stringify(state))}catch{toast('记录未能保存，请让家长导出备份或检查手机存储。')}}
function rememberRound(){
 if(page!=='feed'||!(queue||stream).length)return;
 state.activeRound={version:1,date:roundDate||day(),dailyRound:dailyRoundIndex,queue:!!queue,practice:practiceRound,extra:extraRound,extraInfo,studyKind,index,attemptStart:roundAttemptStart,seen:[...roundSeen],entries:(queue||stream).map(c=>queue?{id:c[0]}:{id:c.word[0],kind:c.kind,review:!!c.review,sameDay:!!c.sameDay,retry:!!c.retry,key:c.key,quizType:c.quizType||undefined})};if(studyKind==='new'||studyKind==='review')state.studyRounds[studyKind]=state.activeRound;save()
}
function restoreRound(){
 const saved=state.activeRound;
 if(!saved||saved.version!==1||saved.date!==day()&&!['new','review'].includes(saved.studyKind)&&!saved.extra||!Array.isArray(saved.entries)||!Number.isInteger(saved.index))return false;
 const lookup=new Map(words.map(w=>[w[0],w]));
 let entries=saved.entries.map(c=>{const word=lookup.get(c.id);return word?(saved.queue?word:{...c,word,kind:['learn','quiz','context'].includes(c.kind)?c.kind:'learn',quizType:['listening','meaning','phrase','sound','word'].includes(c.quizType)?c.quizType:undefined}):null}).filter(Boolean);
 let restoredIndex=saved.index;
 const legacyNew=!saved.studyKind&&saved.extra&&saved.extraInfo?.newIds?.length;
 if(legacyNew){const newIds=new Set(saved.extraInfo.newIds);const keep=c=>newIds.has(c.word[0]);restoredIndex=entries.slice(0,saved.index).filter(keep).length;entries=entries.filter(keep)}
 if(!entries.length)return false;
 queue=saved.queue?entries:null;stream=saved.queue?[]:entries;index=Math.max(0,Math.min(restoredIndex,entries.length));practiceRound=saved.practice===true;extraRound=saved.extra===true;extraInfo=extraRound?saved.extraInfo:null;studyKind=['new','review'].includes(saved.studyKind)?saved.studyKind:!saved.studyKind&&saved.extra?(saved.extraInfo?.newIds?.length?'new':'review'):'daily';dailyRoundIndex=Number.isInteger(saved.dailyRound)?saved.dailyRound:-1;
 roundAttemptStart=Math.max(0,Math.min(saved.attemptStart||0,state.attempts.length));roundSeen=new Set((saved.seen||[]).filter(id=>lookup.has(id)));
 while(current()&&(state.records[current()[0]]?.excluded||state.records[current()[0]]?.known&&state.records[current()[0]]?.due>day()&&!extraRound&&!queue))index++;
 if(legacyNew)extraInfo={newIds:saved.extraInfo.newIds,reviewIds:[]};
 if(studyKind==='new'||studyKind==='review')state.studyRounds[studyKind]={...saved,studyKind,index,extraInfo,entries:entries.map(({word,...entry})=>entry)};
 resetCard();return true
}
function ensureLearningDay(){
 if((calendarDate||roundDate)&&calendarDate!==day()){
  calendarDate=day();Learning.ensurePlan(state,words,day());
  if(studyKind==='new'||studyKind==='review'){save();if(page!=='feed')render();return}
  flushExposure(true);if(page==='feed'){buildStream(false);render();preload()}else{roundDate=day();render()}
 }
}

const today=()=>state.logs.filter(l=>l.day===day());const introducedToday=()=>new Set([...today().filter(l=>l.newWord).map(l=>l.id),...Object.entries(state.records).filter(([id,r])=>r.views&&r.firstSeen===day()).map(([id])=>id)]).size;const due=(tomorrow=false)=>Learning.due(state,words,day(tomorrow?1:0));const current=()=>queue?queue[index]:stream[index]?.word;const task=()=>queue?'quiz':stream[index]?.kind||'learn';
function event(type,extra={}){if(!current())return;state.events.push({id:current()[0],type,time:Date.now(),day:day(),...extra});if(state.events.length>2000)state.events.splice(0,state.events.length-2000);save()}
function flushExposure(close=false){if(!exposure)return;if(exposure.active!==null){const ms=Math.max(0,performance.now()-exposure.active);Learning.record(state,exposure.id).activeMs=(state.records[exposure.id].activeMs||0)+Math.round(ms);exposure.elapsedMs=(exposure.elapsedMs||0)+ms;exposure.active=document.hidden?null:performance.now();save()}if(close)exposure=null}
function trackExposure(){const w=current();if(w&&page==='feed')roundSeen.add(w[0]);if(!w||page!=='feed'){flushExposure(true);return}const key=w[0]+':'+mode+':'+index;if(exposure?.key===key)return;flushExposure(true);const r=Learning.record(state,w[0]);r.views=(r.views||0)+1;r.firstSeen=r.firstSeen||day();r.lastSeen=day();exposure={id:w[0],key,elapsedMs:0,active:document.hidden?null:performance.now()};event('view',{kind:!queue&&stream[index]?.review?'review':mode})}
document.addEventListener('visibilitychange',()=>{flushExposure();if(document.hidden){if(typeof PollyProgress!=='undefined')PollyProgress.flush();suspendAutoSpeech();cancelSwipe()}if(!document.hidden){ensureLearningDay();if(exposure)exposure.active=performance.now();renderToolbar()}});window.addEventListener('pagehide',()=>{flushExposure(true);if(typeof PollyProgress!=='undefined')PollyProgress.flush();suspendAutoSpeech();cancelSwipe()});window.addEventListener('pageshow',()=>{cancelSwipe();ensureLearningDay();renderToolbar()});setInterval(()=>{if(!document.hidden){ensureLearningDay();flushExposure()}},15000);
function toast(text,undo=false){const notice=!undo&&document.querySelector('dialog[open] .dialog-notice');if(notice){notice.textContent=text;notice.hidden=false;return}let el=document.getElementById('toast');if(!el){el=document.createElement('div');el.id='toast';el.className='toast';el.setAttribute('role','status');document.body.append(el)}el.textContent=text;if(undo){const b=document.createElement('button');b.textContent='撤销';b.onclick=undoChoice;el.append(b)}el.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.hidden=true,undo?8000:3500)}
function cancelSwipe(){swipeCleanup?.();clearTimeout(swipeTimer);swipeTimer=null;swipeBusy=false;const card=document.getElementById('card');if(card){card.style.transform='';card.style.opacity='1';card.classList.remove('swiping','settling')}const preview=document.querySelector('.swipe-preview');if(preview){preview.innerHTML='';preview.style.opacity='0'}}
function beginRound(){calendarDate=day();roundDate=day();cancelSwipe();stopSpeech();roundSerial++;roundAttemptStart=state.attempts.length;roundStarted=Date.now();roundSeen=new Set();audioCardKey=null}
function buildStream(resume=true){migrateProgress();beginRound();Learning.ensurePlan(state,words,day());if(resume&&restoreRound())return;practiceRound=false;extraRound=false;extraInfo=null;studyKind='daily';dailyRoundIndex=Learning.nextRound(state,words,day());stream=Learning.build(state,words,day());index=0;queue=null;resetCard();save()}
function practiceWords(){return words.filter(w=>{const r=state.records[w[0]];return r&&!r.excluded&&!r.known&&(r.views||r.last)}).sort((a,b)=>{const ra=state.records[a[0]],rb=state.records[b[0]];return Number(!rb.last)-Number(!ra.last)||(rb.wrong||0)-(ra.wrong||0)||String(ra.last||'').localeCompare(String(rb.last||''))}).slice(0,20)}
function pendingRound(){return !queue&&(!practiceRound||extraRound)?Learning.pending(state,stream,day(),extraRound):[]}
function nextRound(){
 if(!current()&&!queue&&!practiceRound)Learning.completeRound(state,stream,day(),dailyRoundIndex);
 Learning.applyAfterRound(state,day());
 const pending=pendingRound();flushExposure(true);stopSpeech();page='feed';parentView=false;
 if(pending.length){const attemptStart=roundAttemptStart;beginRound();if(extraRound)roundAttemptStart=attemptStart;stream=pending;index=0;resetCard()}
 else if(studyKind==='new'||studyKind==='review'){startStudy(studyKind,true);return}
 else if(extraRound){startExtraRound();return}
 else buildStream(false);
 render();preload()
}
function startStudy(kind,force=false){
 rememberRound();flushExposure(true);beginRound();
 const saved=state.studyRounds?.[kind];
 if(!force&&saved&&saved.index<saved.entries?.length){state.activeRound=saved;if(restoreRound()&&current()){page='feed';parentView=false;render();preload();return}}
 const next=Learning.study(state,words,day(),kind);
 studyKind=kind;practiceRound=true;extraRound=true;extraInfo={newIds:next.newIds,reviewIds:next.reviewIds};
 dailyRoundIndex=-1;queue=null;stream=next.entries;index=0;page='feed';parentView=false;
 resetCard();save();render();preload()
}
function studySessionEnd(){
 const pending=pendingRound(),info=extraInfo||{newIds:[],reviewIds:[]},isNew=studyKind==='new';
 const answeredIds=new Set(state.attempts.filter(a=>stream.some(e=>e.key===a.taskKey)).map(a=>a.id));
 const nextDue=Learning.reviewPlan(state,words,day()).length;
 const fresh=Learning.fresh(state,words).length;
 const plan=Learning.ensurePlan(state,words,day()),progress=Learning.planProgress(state,day(),plan);
 const hasRemaining=saved=>saved?.entries?.slice(saved.index).some(entry=>!state.records[entry.id]?.excluded);
 const resumeNew=studyKind!=='new'&&hasRemaining(state.studyRounds?.new),resumeReview=studyKind!=='review'&&hasRemaining(state.studyRounds?.review);
 const done=!pending.length&&!nextDue&&!progress.fresh&&!resumeNew&&!resumeReview;
 const reviewable=words.some(w=>!state.records[w[0]]?.excluded&&Learning.introduced(state,state.records[w[0]]));
 const newAction=(fresh||resumeNew)?`<button class="primary end-new" onclick="startStudy('new')">${resumeNew?'继续上次的新词':`${done?'继续探索':'学新词'} · ${Math.min(5,fresh)} 个`}</button>`:'';
 const reviewAction=(nextDue||resumeReview||reviewable)?`<button class="${newAction?'secondary':'primary'} end-review" onclick="startStudy('review')">${resumeReview?'继续上次的复习':nextDue?`再复习 · ${Math.min(10,nextDue)} 个`:'再练已学词'}</button>`:'';
 const actions=pending.length?'<button class="primary" onclick="nextRound()">补上未答题</button>':newAction+reviewAction;
 return `<div class="panel session-end"><div class="end-star" aria-hidden="true">${icon('spark')}</div><h1>${!stream.length&&isNew?'词库的新词都认识过啦':pending.length?'这一轮先到这里':done?'今天的建议完成啦！':'这一小轮完成啦！'}</h1><p class="muted">${pending.length?`还有 ${pending.length} 个词没回答，可以补上或先休息。`:done?'今天可以休息，也可以继续发现新朋友。':isNew?'新朋友见过啦，继续探索吧。':'老朋友又见面啦。'}</p><div class="metrics round-metrics"><div class="metric"><strong>${info.newIds.length}</strong>本轮安排的新词</div><div class="metric"><strong>${answeredIds.size}</strong>本轮已回忆的词</div></div>${!pending.length&&nextDue?`<p class="muted end-due-note">还有 ${nextDue} 个到期词，可以分几轮复习。</p>`:''}<div class="end-actions end-choices">${actions}</div><div class="end-links"><button class="text-button" onclick="nav('home')">先休息</button><button class="text-button" onclick="nav('stats')">看看今天的收获</button></div><p class="round-note muted">学习进度会保存在这台设备。</p></div>`
}
function canExtra(){return words.some(w=>!state.records[w[0]]?.excluded)}
function startExtraRound(){
 flushExposure(true);beginRound();
 const extra=Learning.extra(state,words,day());
 practiceRound=true;extraRound=true;extraInfo={newIds:extra.newIds,reviewIds:extra.reviewIds};
 dailyRoundIndex=-1;queue=null;stream=extra.entries;index=0;page='feed';parentView=false;
 resetCard();save();render();preload()
}
function extraSessionEnd(){
 const pending=pendingRound(),info=extraInfo||{newIds:[],reviewIds:[]};
 const answeredId=id=>state.attempts.slice(roundAttemptStart).some(a=>a.id===id);
 const seen=info.newIds.filter(id=>Learning.introduced(state,state.records[id])).length;
 const recalled=info.reviewIds.filter(answeredId).length;
 return `<div class="panel session-end"><div class="end-star" aria-hidden="true">${icon('spark')}</div><h1>${pending.length?'这一轮先到这里':'加练这一轮完成啦！'}</h1><p class="muted">${pending.length?'还有 '+pending.length+' 个词没有回答，可以补上，也可以先休息。':'今日计划保持完成，想继续还可以再刷一轮。'}</p><div class="metrics round-metrics"><div class="metric"><strong>${seen}</strong>本轮认识的新词</div><div class="metric"><strong>${recalled}</strong>本轮作答的旧词</div></div><div class="end-actions">${pending.length?'<button class="primary" onclick="nextRound()">补上未答题</button>':canExtra()?'<button class="primary extra-start" onclick="startExtraRound()">再刷一小轮</button>':''}<button class="secondary" onclick="nav('home')">先休息</button></div><p class="round-note muted">加练另行记录，新词会进入后续复习。</p></div>`
}
function sessionEnd(){
 if(queue)return `<div class="panel session-end"><h1>这轮练习结束啦</h1><button class="primary" onclick="nav('home')">返回今日</button></div>`;
 if(studyKind==='new'||studyKind==='review')return studySessionEnd();
 if(extraRound)return extraSessionEnd();
 if(stream.length&&!queue&&!practiceRound)Learning.completeRound(state,stream,day(),dailyRoundIndex);
 const summary=Learning.summary(state,words,day()),p=summary.plan,pending=pendingRound();
 const attempts=state.attempts.slice(roundAttemptStart),first=[...new Map(attempts.filter(a=>!a.retry).map(a=>[a.id,a])).values()];
 const failed=new Set(first.filter(a=>!a.ok||a.uncertain).map(a=>a.id)).size;
 const title=pending.length?'这一轮先到这里':summary.done?'今天的计划完成啦！':'这一轮完成啦！';
 return `<div class="panel session-end"><div class="end-star" aria-hidden="true">${icon('spark')}</div><h1>${title}</h1><p class="muted">${pending.length?'还有 '+pending.length+' 个词没有回答，先休息也可以。':summary.done?'新朋友和老朋友都打过招呼了，今天可以休息啦。':'喝口水，准备好了再继续。'}</p><div class="metrics round-metrics"><div class="metric"><strong>${summary.newSeen}<small> / ${p.newIds.length}</small></strong>今日认识的新词</div><div class="metric"><strong>${summary.reviewed}<small> / ${p.reviewIds.length}</small></strong>今日作答的旧词</div></div><p class="muted">${summary.newChecked} 个新词完成回忆${failed?' · 本轮 '+failed+' 个词还需巩固':''}。${p.deferred?'其他到期词保留在后续计划中。':''}</p><div class="end-actions">${pending.length?'<button class="primary" onclick="nextRound()">补上本轮未答题</button>':(!summary.done||Learning.planChangePending(state,day()))?'<button class="primary" onclick="nextRound()">继续下一轮</button>':canExtra()?'<button class="primary extra-start" onclick="startExtraRound()">再刷一小轮</button>':''}<button class="secondary" onclick="nav('home')">${summary.done?'先休息':'先休息，进度已保存'}</button></div><button class="text-button" onclick="nav('stats')">看看今天的收获</button></div>`
}


function icon(name){const paths={sound:'<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',cards:'<rect x="7" y="3" width="14" height="18" rx="3"/><path d="M3 6v12a3 3 0 0 0 3 3m5-11h6m-6 4h4"/>',plan:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-13 5 2 2 4-4"/>',book:'<path d="M12 5c-3-2-6-2-10 0v15c4-2 7-2 10 0 3-2 6-2 10 0V5c-4-2-7-2-10 0Zm0 0v15"/>',chart:'<path d="M4 20V10m8 10V4m8 16v-7"/>',spark:'<path d="m12 2 2.8 7.2L22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8L12 2Z"/>',check:'<path d="m5 12 4 4L19 6"/>',down:'<path d="m6 9 6 6 6-6"/>'};return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||paths.spark}</svg>`}
function topicName(w){const themes={animals:'动物朋友',fruit:'水果时间',food:'美味食物',home:'我的小家',school:'上学啦',clothes:'穿搭时间',nature:'发现自然',actions:'动起来',play:'玩具世界',travel:'出发啦'};return w?details[w[0]]?.topicName||themes[details[w[0]]?.theme]||'和 Polly 一起学':'和 Polly 一起学'}
function feedIntro(title){const total=(queue||stream).length,p=state.dailyPlan;return `<div class="immersive-progress"><h1 class="sr-only">${title}</h1><span>${studyKind==='new'?'学新词':studyKind==='review'?'复习老朋友':extraRound?'自选加练':practiceRound?'再练一练':dailyRoundIndex>=0?'第 '+(dailyRoundIndex+1)+' / '+p.rounds.length+' 轮':topicName(current())}</span><span class="progress-count" aria-label="本轮第 ${index+1} 步，共 ${total} 步">${mode==='learn'?'认识新词':stream[index]?.retry?'再想一想':stream[index]?.review?'回忆':mode==='context'?'听一句':'回忆新词'} · ${index+1} / ${total}</span><div class="focus-track"><i style="width:${(index+1)/total*100}%"></i></div></div>`}
function renderToolbar(){
 const bar=document.getElementById('toolbar');
 if(!bar)return;
 if(page!=='feed'||!current()){
  bar.innerHTML='<button class="chip parent-entry" onclick="showParent()">家长</button>';
  return;
 }
 const enabled=state.autoSpeak===true;
 const soundLabel=enabled?'关闭声音':'开启声音';
 bar.innerHTML=`<button class="feed-exit-button" onclick="showFeedExit()" aria-label="打开学习菜单">☰</button>
  <button class="auto-sound ${enabled?'enabled':''}" aria-label="${soundLabel}"
   aria-pressed="${enabled}" onclick="toggleAutoSpeak()">${icon('sound')}<span>${soundLabel}</span></button>`;
}
function resetCard(){resetRecall();closeWordDetails();questionType=Experience.quiz(queue?null:stream[index],state.records[current()?.[0]]);if(!queue&&stream[index]?.kind==='quiz')stream[index].quizType=questionType;revealed=false;wordMeaningRevealed=false;answered=false;answerOK=false;uncertain=false;mode=task();const entry=!queue&&stream[index];const previous=current()&&state.attempts.filter(a=>a.id===current()[0]&&(entry?.key?a.taskKey===entry.key:a.day===day()&&(a.ability===abilityForQuiz()||!a.ability&&quizType()==='meaning'))).at(-1);if(mode==='quiz'&&previous&&(!practiceRound||entry?.key)){answered=true;answerOK=previous.ok;uncertain=!!previous.uncertain}}
function move(delta=1){
 if(!current())return;
 const list=queue||stream,target=nextCardIndex(delta);
 if(target<0)return;
 const readyArtwork=collectArtwork();
 cancelSwipe();
 flushExposure();
 if(delta>0&&mode==='learn'){
  Learning.observe(state,'learn',exposure?.elapsedMs||0);
  const record=Learning.record(state,current()[0]);
  record.completedOn=record.completedOn||day();
 }
 flushExposure(true);
 event(mode==='quiz'&&!answered?'skip_quiz':'leave',{answered});
 const preservedAudio=pendingCardAudio&&pendingCardAudio.serial===roundSerial&&pendingCardAudio.index===target?pendingCardAudio:null;
 if(!preservedAudio)stopSpeech();
 index=Math.min(target,list.length);
 if(index===list.length){
  if(!queue&&!practiceRound)Learning.completeRound(state,stream,day(),dailyRoundIndex);
  save();render(readyArtwork);return;
 }
 resetCard();
 if(preservedAudio?.id===current()[0])audioCardKey=roundSerial+':'+index+':'+current()[0]+':'+mode;
 pendingCardAudio=null;
 state.resumeWord=current()[0];
 state.position=words.indexOf(current());
 save();render(readyArtwork);
 if(preservedAudio?.completed)listenFinished(preservedAudio.completed);
 preload();
}
function favorite(){const id=current()[0],p=state.favorites.indexOf(id);p<0?state.favorites.push(id):state.favorites.splice(p,1);event('favorite',{value:p<0});render()}
function markSpeaking(value){document.querySelector('.wordrow')?.classList.toggle('is-speaking',value);document.querySelectorAll?.('.sound,.context-play,.listen-again,.listen-prompt').forEach(el=>el.classList.toggle('is-speaking',value))}
function stopSpeech(){pendingCardAudio=null;stopPhrase();clearTimeout(audioTimer);audioTimer=null;audioGeneration++;if(window.speechSynthesis)speechSynthesis.cancel();if(typeof PollyAudio!=='undefined')PollyAudio.stop();markSpeaking(false)}
function playSpeech(items,rate=.85,hooks={}){soundUnlocked=true;stopSpeech();const generation=audioGeneration;const active=()=>generation===audioGeneration;if(typeof PollyAudio!=='undefined'&&PollyAudio.play(items,rate,{start:()=>{if(active())markSpeaking(true)},complete:item=>{if(active()){if(!item.quizOption)listenFinished(item);hooks.complete?.(item)}},finish:()=>{if(active())markSpeaking(false)},error:error=>{if(active()){hooks.error?.(error);markSpeaking(false);if(error?.name==='NotAllowedError'){soundUnlocked=false;audioCardKey=null;renderToolbar();toast('点一下词卡上的喇叭，继续听发音。')}else toast('声音暂时没播出来，请点喇叭重试；也可检查控制中心的声音输出。')}}}))return;if(!('speechSynthesis'in window)){hooks.error?.();toast('这里暂时不能播放，请试试手机浏览器。');return}const voices=speechSynthesis.getVoices?.()||[];for(const [i,item] of items.entries()){const u=new SpeechSynthesisUtterance(item.text);u.lang=item.lang;u.rate=rate;const voice=voices.find(v=>v.lang.toLowerCase()===item.lang.toLowerCase()&&v.localService)||voices.find(v=>v.lang.toLowerCase()===item.lang.toLowerCase());if(voice)u.voice=voice;u.onstart=()=>{if(generation===audioGeneration)markSpeaking(true)};u.onend=()=>{if(generation===audioGeneration){if(!item.quizOption)listenFinished(item);hooks.complete?.(item);if(i===items.length-1)markSpeaking(false)}};u.onerror=e=>{if(generation!==audioGeneration)return;markSpeaking(false);hooks.error?.(e);if(!['canceled','interrupted'].includes(e.error))toast('没听到声音？请检查手机音量或英语语音设置。')};speechSynthesis.speak(u)}}
function speak(sentence=false){if(!current())return;if(!state.autoSpeakDisabled){state.autoSpeak=true;state.soundChoiceMade=true;save();}audioCardKey=roundSerial+':'+index+':'+current()[0]+':'+mode;if(mode==='quiz'&&!answered&&quizType()==='listening'){playListeningPrompt();return}if(mode==='quiz'&&!answered&&['sound','word'].includes(quizType())){playSpeech([{text:quizType()==='sound'?'看图片，听听哪个声音是它。':'看图片，选出对应的单词。',lang:'zh-CN'}]);return}if(mode==='quiz'&&!answered&&quizType()==='phrase'){playSpeech([{text:'把短语补完整吧。',lang:'zh-CN'}]);return}const text=sentence?details[current()[0]]?.ex?.[0]?.en:current()[1];playSpeech([{text:text||current()[1],lang:'en-GB',kind:sentence?'sentence':'word',id:current()[0]}]);event(sentence?'play_sentence':'play_word');renderToolbar()}
function toggleAutoSpeak(){
 const enabled=!state.autoSpeak;
 state.autoSpeak=enabled;
 state.autoSpeakDisabled=!enabled;
 state.soundChoiceMade=true;
 event('auto_speech',{enabled});
 if(enabled)speak(mode==='context');
 else{stopSpeech();interruptRecall()}
 renderToolbar();
}
// Keep the saved preference separate from this document's media permission.
function suspendAutoSpeech(){interruptRecall();soundResumeSerial++;soundResumePending=false;soundUnlocked=false;audioCardKey=null;stopSpeech()}
function resumeAutoSpeech(e){
 if(e?.isTrusted===false||soundResumePending||soundUnlocked||!state.autoSpeak||page!=='feed'||!current()||document.hidden||document.querySelector('dialog[open]'))return;
 if(typeof PollyAudio==='undefined'||typeof PollyAudio.activate!=='function')return;
 const serial=++soundResumeSerial;soundResumePending=true;
 // Do not await anything before activate(): play() must run inside this gesture.
 const activated=PollyAudio.activate();
 Promise.resolve(activated).then(ok=>{
  if(serial!==soundResumeSerial)return;soundResumePending=false;
  if(soundUnlocked||!state.autoSpeak||document.hidden||!ok)return;
  soundUnlocked=true;renderToolbar();syncAutoSpeech();
 },()=>{if(serial===soundResumeSerial)soundResumePending=false});
}
// Bubble phase runs after swipe finish has stopped the old clip. Capture phase
// would immediately have its activation cancelled by that same swipe handler.
document.addEventListener('touchend',resumeAutoSpeech,{passive:true});
document.addEventListener('click',resumeAutoSpeech);
document.addEventListener('pointerup',e=>{if(e.pointerType!=='touch'&&swipeBusy)resumeAutoSpeech(e)});
function syncAutoSpeech(){if(mode==='quiz'&&!answered&&['sound','word'].includes(quizType()))return;if(page!=='feed'||!current()||swipeBusy||!state.autoSpeak||!soundUnlocked||document.hidden||document.querySelector('dialog[open]'))return;const key=roundSerial+':'+index+':'+current()[0]+':'+mode;if(key===audioCardKey)return;speak(mode==='context')}

function speakQuestion(){if(!current())return;if(quizType()!=='meaning'){speak();return}playSpeech([{text:'听一听，这个单词是什么意思？',lang:'zh-CN'},{text:current()[1],lang:'en-GB'}]);event('play_question')}
function speakOption(id){const w=words.find(w=>w[0]===id);if(!w)return;playSpeech([{text:cleanMeaning(w),lang:'zh-CN'}]);event('play_option',{option:id})}
function cleanMeaning(w){return w[2].replace(/^[a-z]+\.\s*/i,'')}
function revealWordMeaning(){wordMeaningRevealed=true;event('reveal_meaning');render()}
const SPRITE_URL='assets/polly-word-atlas-v1.png';
const SPRITE_SHEETS={...(typeof POLLY_ARTWORK==='undefined'?{}:POLLY_ARTWORK),story:{src:'assets/polly-story-v5.png',cols:4,rows:5,boundsX:[0,272,558,821,1122],boundsY:[0,286,563,838,1113,1402]},storyReview:{src:'assets/polly-story-review-v5.png',cols:4,rows:5,boundsX:[0,271,558,829,1122],boundsY:[0,286,565,837,1114,1402]},classic:{src:SPRITE_URL,cols:4,rows:5,sx:409.4890510949,sy:500.7142857143},animals:{src:'assets/polly-animals-v3.png',cols:4,rows:5},food:{src:'assets/polly-food-v3.png',cols:4,rows:5},home:{src:'assets/polly-home-v3.png',cols:4,rows:5},nature:{src:'assets/polly-nature-v3.png',cols:4,rows:5},animals2:{src:'assets/polly-animals2-v4.png',cols:4,rows:5,sx:400,sy:500},food2:{src:'assets/polly-food2-v4.png',cols:4,rows:5,sx:400,sy:500},home2:{src:'assets/polly-home2-v4.png',cols:4,rows:5,sx:400,sy:500},outside:{src:'assets/polly-outside-v4.png',cols:4,rows:5,sx:400,sy:500},actions:{src:'assets/polly-actions-v4.png',cols:4,rows:5,sx:400,sy:500}};
function sheetFor(w){const d=details[w[0]];return SPRITE_SHEETS[(d?.reviewSheet&&(state.records[w[0]]?.firstSeen<day()||mode==='quiz'&&answered))?d.reviewSheet:d?.sheet||'classic']}
const transparentByUrl=new Map(
 Object.values(typeof POLLY_TRANSPARENT_ART==='undefined'?{}:POLLY_TRANSPARENT_ART)
  .map(([url,bounds])=>[url,bounds])
);
function transparentArtwork(source){
 return (typeof POLLY_TRANSPARENT_ART!=='undefined'&&POLLY_TRANSPARENT_ART[source]?.[0])||source;
}
const failedArtwork=new Set();
window.addEventListener('online',()=>failedArtwork.clear());
function artFilesFor(w,thumbnail=false){
 const tile=typeof POLLY_TILES!=='undefined'&&POLLY_TILES[w[0]];
 if(!tile)return {source:sheetFor(w).src};
 const isReview=page==='feed'&&studyKind!=='new'&&tile.reviewHd&&sheetFor(w)===SPRITE_SHEETS[details[w[0]].reviewSheet];
 const main=tile.hd||tile.src;
 let source=main,fallback=tile.cover===main?tile.thumb:tile.cover||tile.src;
 if(page==='words'&&tile.cover){
  source=thumbnail?tile.thumb:tile.cover;
  fallback=thumbnail?tile.cover:tile.thumb;
 }else if(isReview){
  source=tile.reviewHd;
  fallback=main;
 }
 source=transparentArtwork(source);
 fallback=transparentArtwork(fallback);
 if(source===fallback)return {source};
 return failedArtwork.has(source)&&fallback?{source:fallback}:{source,fallback};
}
function preloadWords(){
 const lookup=new Map(words.map(w=>[w[0],w])),list=queue||stream;
 let upcoming=page==='feed'?list.slice(index,index+3).map(c=>queue?c:c.word):[];
 if(page==='home'){
  for(const kind of ['new','review']){const saved=state.studyRounds?.[kind];const entry=saved?.entries?.[saved.index];if(entry)upcoming.push(lookup.get(entry.id))}
  upcoming.push(...Learning.fresh(state,words).slice(0,2));const review=Learning.reviewPlan(state,words,day())[0];if(review)upcoming.push(review);
 }else if(page==='feed'&&studyKind==='new'&&index>=list.length-5)upcoming.push(...Learning.fresh(state,words).slice(0,2));
 return [...new Map(upcoming.filter(Boolean).map(w=>[w[0],w])).values()].slice(0,5)
}
function preload(){
 if(page!=='feed'&&page!=='home')return;
 const upcoming=preloadWords(),items=[];
 for(const w of upcoming){if(w===current()&&mode==='quiz'&&['sound','word'].includes(quizType())){for(const option of Experience.choices(w,words))items.push({text:option[1],lang:'en-GB'})}else items.push({text:w[1],lang:'en-GB'})}
 const d=details[current()?.[0]];if(state.audioMode==='phrase'&&d?.phrase?.en)items.push({text:d.phrase.en,lang:'en-GB'});
 if(typeof PollyAudio!=='undefined')PollyAudio.preload(items);
 if(typeof Image!=='function')return;
 const pictureWords=[...upcoming];if(page==='feed'&&current()&&mode==='quiz'&&quizType()==='listening')pictureWords.unshift(...pictureRecallChoices(current()));for(const c of (!queue?stream.slice(index+1,index+3):[])){if(c.kind==='quiz'&&details[c.word[0]]?.pictureQuizSafe!==false)pictureWords.push(...pictureRecallChoices(c.word,c.key))}
 for(const w of pictureWords){if(typeof POLLY_QUANTITIES!=='undefined'&&POLLY_QUANTITIES[w[0]])continue;const {source:src}=artFilesFor(w);if(spritePreload.has(src)){if(page==='feed'&&w===current())spritePreload.get(src).fetchPriority='high';continue;}const img=new Image();spritePreload.set(src,img);img.fetchPriority=w===current()?'high':w===upcoming[1]?'auto':'low';img.onerror=()=>spritePreload.delete(src);img.src=src;img.decode?.().catch(()=>{})}
 while(spritePreload.size>24)spritePreload.delete(spritePreload.keys().next().value);
}
function repairArtworkEdges(img){
 if(!img?.parentElement?.classList?.contains('single-art'))return;
 const lines=typeof POLLY_ART_EDGE_LINES==='undefined'?null:POLLY_ART_EDGE_LINES[img.dataset.source];
 const holder=img.parentElement;
 const hero=holder.closest?.('.discovery-card .art, .hero-preview');
 const cutout=transparentByUrl.get(img.dataset.source);
 const option=cutout&&holder.closest?.('.listen-picture-choice');
 const bounds=cutout||(typeof POLLY_ART_SUBJECT_BOUNDS==='undefined'?null:POLLY_ART_SUBJECT_BOUNDS[img.dataset.source]);
 const softPaper=hero&&bounds&&bounds[0]>=.10&&bounds[1]>=.10&&bounds[2]<=.90&&bounds[3]<=.90;
 img.style.setProperty?.('--hero-feather',softPaper?'12%':'5%');
 if(hero||option)frameArtwork(img,holder,bounds,!!cutout,!!option);
 else{
  img.style.removeProperty('--hero-zoom');
  img.style.removeProperty('--hero-x');
  img.style.removeProperty('--hero-y');
 }
 if(cutout||!lines?.length){img.style.removeProperty('mask-image');img.style.removeProperty('-webkit-mask-image');return}
 const width=img.clientWidth,height=img.clientHeight,nw=img.naturalWidth,nh=img.naturalHeight;
 if(!width||!height||!nw||!nh)return;
 const ratio=Math.min(width/nw,height/nh),drawnW=nw*ratio,drawnH=nh*ratio;
 const gradients=['right','bottom'].map(axis=>artworkEdgeFade(axis,softPaper));
 for(const [axis,pos] of lines){
  const vertical=axis==='v',size=vertical?width:height,drawn=vertical?drawnW:drawnH;
  const center=((size-drawn)/2+drawn*pos)/size*100;
  const half=drawn/size*.65,feather=drawn/size*.4;
  const stop=n=>Math.max(0,Math.min(100,n)).toFixed(3)+'%';
  gradients.push(`linear-gradient(to ${vertical?'right':'bottom'},#000 ${stop(center-half-feather)},transparent ${stop(center-half)},transparent ${stop(center+half)},#000 ${stop(center+half+feather)})`);
 }
 img.style.maskImage=gradients.join(',');
 img.style.webkitMaskImage=gradients.join(',');
 img.style.maskComposite='intersect';
 img.style.webkitMaskComposite='source-in';
}
function artworkEdgeFade(axis,softPaper){
 const stops=softPaper?'transparent 2%,#000 12%,#000 88%,transparent 98%':'transparent 2%,#000 5%,#000 95%,transparent 98%';
 return `linear-gradient(to ${axis},${stops})`;
}
function frameArtwork(img,holder,bounds,cutout,option){
 const width=img.clientWidth,height=img.clientHeight;
 const legacyLimit=holder.clientHeight>=holder.clientWidth*1.08?1.4:1.18;
 // Listening choices use the same margins for the answer and distractor.
 const widthShare=option ? .90 : cutout ? .94 : .86;
 const heightShare=option ? .88 : cutout ? .90 : .86;
 let zoom=1,x=0,y=0;
 if(bounds&&width&&height&&img.naturalWidth&&img.naturalHeight){
  const ratio=Math.min(width/img.naturalWidth,height/img.naturalHeight);
  const drawnWidth=ratio*img.naturalWidth,drawnHeight=ratio*img.naturalHeight;
  const [left,top,right,bottom]=bounds;
  const zoomLimit=cutout?Math.max(1,Math.min(option?2.5:1.85,1/(ratio*1.15))):legacyLimit;
  // A square image can sit inside a wider card on short screens.
  const frameWidth=cutout?holder.clientWidth:width;
  const fit=Math.min(zoomLimit,
   frameWidth*widthShare/((right-left)*drawnWidth),holder.clientHeight*heightShare/((bottom-top)*drawnHeight));
  zoom=option?fit:Math.max(1,fit);
  if(option||zoom>1.05){
   x=(.5-(left+right)/2)*drawnWidth*zoom;
   y=(.5-(top+bottom)/2)*drawnHeight*zoom;
  }else zoom=1;
 }
 img.style.setProperty('--hero-zoom',zoom.toFixed(3));
 img.style.setProperty('--hero-x',x.toFixed(2)+'px');
 img.style.setProperty('--hero-y',y.toFixed(2)+'px');
}
function refreshArtworkEdges(){for(const img of document.querySelectorAll?.('.word-image.single-art img')||[])repairArtworkEdges(img)}
function imageReady(img){if(img.parentElement){img.parentElement.dataset.state='loaded';img.parentElement.querySelector?.('.artwork-preview')?.remove();}repairArtworkEdges(img);window.requestAnimationFrame?.(()=>{if(img.isConnected)repairArtworkEdges(img)});updateRecallAvailability()}
function imageIsReady(src){const img=spritePreload.get(src);return !!(img?.complete&&img.naturalWidth>0)}
// Keep decoded image elements through a card render, including the incoming swipe
// preview. The crop belongs to its holder, so a shared atlas can safely be reused.
function collectArtwork(){
 const view=$('#view'),ready=new Map();
 for(const img of view.querySelectorAll?.('.word-image img:not(.artwork-preview)')||[]){if(!img.complete||!img.naturalWidth)continue;const src=img.dataset.source;if(!ready.has(src))ready.set(src,[]);ready.get(src).push(img)}
 return ready;
}
function renderView(html,ready){
 const view=$('#view');view.innerHTML=html;
 for(const fresh of view.querySelectorAll?.('.word-image img')||[]){const old=ready.get(fresh.dataset.source)?.pop();if(!old)continue;old.alt=fresh.alt;fresh.replaceWith(old);imageReady(old)}
 for(const img of view.querySelectorAll?.('.discovery-card img[data-preview]')||[])showArtworkPreview(img);
}
function showArtworkPreview(img){
 const source=img.dataset.preview;
 delete img.dataset.preview;
 if(img.complete||!source)return;
 const holder=img.parentElement;
 setTimeout(()=>{
  if(!img.isConnected||holder.dataset.state!=='loading'||(img.complete&&img.naturalWidth))return;
  const preview=new Image();
  preview.className='artwork-preview';
  preview.alt='';
  preview.setAttribute('aria-hidden','true');
  preview.dataset.source=source;
  preview.onload=()=>{
   if(!img.isConnected||holder.dataset.state!=='loading'||(img.complete&&img.naturalWidth))return;
   holder.append(preview);
   repairArtworkEdges(preview);
  };
  preview.src=source;
 },200);
}
function imageFailed(img){
 const holder=img.parentElement;
 if(!holder)return;
 spritePreload.delete(img.dataset?.source);
 const fallback=img.dataset?.fallback;
 if(fallback){
  failedArtwork.add(img.dataset.source);
  delete img.dataset.fallback;
  img.dataset.source=fallback;
  img.src=fallback;
  return;
 }
 holder.dataset.state='error';
 updateRecallAvailability();
}
function retryImage(button){const holder=button.closest('.word-image'),img=holder.querySelector('img'),src=img.dataset?.source||SPRITE_URL;holder.dataset.state='loading';img.src=src+(src.includes('?')?'&':'?')+'retry='+Date.now()}
// Generated sheets have unequal cells. Crop inside the measured dividers so
// interpolation on high-DPI displays cannot sample a neighbouring illustration.
function spriteCrop(sheet,tile){
 const col=tile%sheet.cols,row=Math.floor(tile/sheet.cols);
 if(!sheet.boundsX||!sheet.boundsY)return {sx:sheet.sx||409.4890510949,sy:sheet.sy||500.7142857143,left:-col*100,top:-row*100};
 const inset=2,x=sheet.boundsX[col]+inset,y=sheet.boundsY[row]+inset;
 const width=sheet.boundsX[col+1]-sheet.boundsX[col]-inset*2,height=sheet.boundsY[row+1]-sheet.boundsY[row]-inset*2;
 return {sx:sheet.boundsX.at(-1)/width*100,sy:sheet.boundsY.at(-1)/height*100,left:-x/width*100,top:-y/height*100,x,y,width,height};
}
function wordImage(w,preview=false,thumbnail=false){
 if(typeof POLLY_QUANTITIES!=='undefined'&&POLLY_QUANTITIES[w[0]])return quantityArtwork(w,preview);
 const asset=typeof POLLY_TILES!=='undefined'&&POLLY_TILES[w[0]],{source,fallback}=artFilesFor(w,thumbnail);
 const alt=preview||mode==='quiz'&&!answered?'':'Polly和'+cleanMeaning(w)+'的插画';
 const load=preview?'loading="lazy" ':'';
 const status=imageIsReady(source)?'loaded':'loading';
 const previewSource=!preview&&page==='feed'&&mode==='learn'&&asset?.thumb
  ?transparentArtwork(asset.thumb):null;
 const statusText=preview?'':`<div class="image-status" role="status"><span class="image-loading">图片加载中…</span><span class="image-error">图片还没加载出来</span><button class="image-error" onclick="event.stopPropagation();retryImage(this)">重新加载</button></div>`;
 if(asset){
  return `<div class="word-image single-art" data-state="${status}" style="--paper:${paperFor(w)}"><img ${load}decoding="async" src="${source}" data-source="${source}" ${previewSource&&previewSource!==source?`data-preview="${previewSource}"`:''} ${fallback?`data-fallback="${fallback}"`:''} alt="${alt}" draggable="false" onload="imageReady(this)" onerror="imageFailed(this)">${statusText}</div>`;
 }
 const tile=details[w[0]].tile,sheet=sheetFor(w),crop=spriteCrop(sheet,tile);
 return `<div class="word-image" data-state="${status}" style="--paper:${paperFor(w)};--col:${tile%sheet.cols};--row:${Math.floor(tile/sheet.cols)};--sheet-width:${crop.sx}%;--sheet-height:${crop.sy}%;--sheet-left:${crop.left}%;--sheet-top:${crop.top}%"><img ${load}decoding="async" src="${source}" data-source="${source}" alt="${alt}" draggable="false" referrerpolicy="no-referrer" onload="imageReady(this)" onerror="imageFailed(this)">${statusText}</div>`;
}

function revealMeaning(){revealed=true;event('reveal_translation');render();revealSentence()}
function scheduleRetry(){
 const entry=stream[index];if(queue||practiceRound&&!extraRound||!entry?.key||entry.retry)return;
 const retryLimit=Math.max(1,Math.ceil((state.dailyPlan?.rounds[dailyRoundIndex]?.length||10)*.15));
 if(stream.filter(c=>c.retry).length>=retryLimit||stream.some(c=>c.retry&&c.word[0]===entry.word[0]))return;
 // Feedback reteaches immediately; one delayed retry is allowed per word.
 // Fill a short tail with scenes, so the answer is not repeated immediately.
 const needed=Math.max(0,3-(stream.length-index-1));
 const peers=stream.slice(0,index+1).filter(c=>c.word[0]!==entry.word[0]);
 if(needed&&!peers.length)return;
 for(let i=0;i<needed;i++)stream.push({word:peers[i%peers.length].word,kind:'context',key:entry.key+':bridge:'+i});
 stream.splice(Math.min(index+4,stream.length),0,{...entry,key:entry.key+':retry',retry:true,quizType:quizType()});
}
function grade(ok,unknown=false){
 if(answered)return;if(!recallCanGrade(unknown))return;if(['listening','sound','word'].includes(quizType())){stopSpeech();audioCardKey=null}const readAnswer=unknown&&(!state.autoSpeak||!soundUnlocked);if(unknown)audioCardKey=null;flushExposure();Learning.observe(state,'quiz',exposure?.elapsedMs||0);answered=true;answerOK=ok;
 const id=current()[0],entry=!queue&&stream[index],newWord=!!(entry?.sameDay||state.dailyPlan?.newIds.includes(id))&&!state.records[id]?.last;
 const first=Learning.grade(state,id,ok,day(),day,{unknown,ability:abilityForQuiz(),kind:studyKind==='new'?'recall':studyKind==='review'?'review':extraRound?'extra':practiceRound?'practice':queue||entry?.review?'review':'recall',newWord,taskKey:entry?.key,retry:!!entry?.retry});
 if(!ok)scheduleRetry();
 event('answer',{ok,unknown,first});
 render();if(readAnswer)speak()
}
function markUncertain(){
 if(!answered||!answerOK)return;
 const id=current()[0],key=!queue&&stream[index]?.key;
 const attempt=state.attempts.filter(a=>a.id===id&&(key?a.taskKey===key:a.day===day()&&(a.ability===abilityForQuiz()||!a.ability))).at(-1);
 if(!attempt?.ok)return;
 const r=Learning.record(state,id);uncertain=!attempt.uncertain;
 if(uncertain){attempt.effortDueBefore=r.due||null;attempt.uncertain=true;r.due=r.due&&r.due<day(1)?r.due:day(1);r.effort=(r.effort||0)+1}
 else{attempt.uncertain=false;if(Object.hasOwn(attempt,'effortDueBefore')){if(r.due===day(1)){if(attempt.effortDueBefore)r.due=attempt.effortDueBefore;else delete r.due}delete attempt.effortDueBefore}r.effort=Math.max(0,(r.effort||0)-1)}
 event('effortful_recall',{enabled:uncertain});render()
}
function classify(kind){const id=current()[0];lastUndo={id,record:state.records[id]?JSON.parse(JSON.stringify(state.records[id])):null,word:current(),queue,index,mode};const r=Learning.record(state,id);if(kind==='known'){r.known=true;r.excluded=false;r.due=day(7)}else{r.excluded=true;r.known=false}event(kind);move();toast(kind==='known'?'记下了，以后再考考你':'这个词先放一放',true)}
function undoChoice(){if(!lastUndo)return;const {id,record,word,queue:previousQueue,index:previousIndex,mode:previousMode}=lastUndo;if(record)state.records[id]=record;else delete state.records[id];queue=previousQueue;index=previousIndex;page='feed';resetCard();mode=previousMode;event('undo_choice');lastUndo=null;render();document.getElementById('toast').hidden=true}
function restoreWord(id){const r=Learning.record(state,id);r.excluded=false;r.known=false;if(!r.last)delete r.due;save();render();toast('已恢复到学习推荐')}
function start(type){
 const list=type==='wrong'?words.filter(w=>state.records[w[0]]?.wrong>0&&!state.records[w[0]]?.excluded)
  :type==='difficult'?words.filter(w=>Learning.status(state,w[0],day())[0]==='difficult'):due();
 if(!list.length){toast('当前没有待练习的词');return}
 flushExposure(true);beginRound();
 studyKind='daily';extraRound=false;extraInfo=null;practiceRound=true;
 queue=list;index=0;page='feed';parentView=false;
 resetCard();render();
}
function nav(p,asParent=false){window.scrollTo?.(0,0);stopSpeech();flushExposure(true);page=p;parentView=asParent;if(p==='feed')buildStream();else{Learning.applyAfterRound(state,day());queue=null;mode='learn';revealed=false;answered=false}render()}
function art(){return wordImage(current())}
function feed(){
 const w=current();
 if(!w)return sessionEnd();
 return mode==='context'?contextCard(w):enrichedFeed(w);
}
function showFeedExit(){
 let dialog=document.getElementById('feed-exit');
 if(dialog?.open)return;
 flushExposure();
 if(exposure)exposure.active=null;
 stopSpeech();interruptRecall();
 if(!dialog){
  dialog=document.createElement('dialog');dialog.id='feed-exit';dialog.className='feed-exit-dialog';
  dialog.setAttribute('aria-labelledby','feed-exit-title');
  dialog.innerHTML=`<h2 id="feed-exit-title">学习菜单</h2><p>进度已保存，下次从这里接着学。</p><div class="exit-actions">
  <button class="primary" onclick="this.closest('dialog').close()" autofocus>继续学习</button>
  <button class="secondary" onclick="this.closest('dialog').close();nav('home')">先退出</button></div><div class="feed-menu-links"><button onclick="this.closest('dialog').close();nav('words')">词库</button><button onclick="this.closest('dialog').close();nav('stats')">我的收获</button><button onclick="this.closest('dialog').close();showParent()">家长</button></div><div class="feed-menu-switch"></div>`;
  dialog.addEventListener('close',()=>{if(page==='feed'&&exposure&&!document.hidden)exposure.active=performance.now()});
  document.body.append(dialog);
 }
 dialog.querySelector('.feed-menu-switch').innerHTML=`${nextCardIndex(-1)>=0?'<button onclick="this.closest(\'dialog\').close();move(-1)">上一张</button>':''}${!answered?`<button onclick="this.closest('dialog').close();move()">${mode==='quiz'?'先跳过':'下一张'}</button>`:''}`;
 dialog.showModal();
}
function render(readyArtwork=collectArtwork()){swipeCleanup?.(true);swipeCleanup=null;cancelSwipe();const priorCard=document.getElementById("card");const priorScroll=priorCard?.scrollTop||0;const priorId=priorCard?.dataset.word;let html='';if(page==='feed')html=feed();if(page==='home')html=childPlan();if(page==='plan')html=parentView?parentPlan():childPlan();
if(page==='words')html=parentView?parentWords():childWords();
if(page==='stats')html=parentView?parentStats():childStats();
if(parentView){
 const back=page==='plan'?'home':page,backLabel=page==='words'?'词库':page==='stats'?'我的':'今日';
 html=`<div class="parent-banner">家长视图<button onclick="nav('${back}')">返回${backLabel}</button></div>`+html;
}if(page==='feed'&&current())html=html.replace('<article class=\"card ', '<div class=\"card-stage\"><div class=\"swipe-preview\" aria-hidden=\"true\"></div><article class=\"card ').replace('</article>','</article></div>');$('.app')?.classList.toggle('feed-active',page==='feed'&&!!current());renderView(html,readyArtwork);if(page==='words'&&!parentView)restoreLibraryTopicPosition();if(priorCard&&page==='feed'&&!current()){window.scrollTo?.(0,0);window.requestAnimationFrame?.(()=>{if(page==='feed'&&!current())window.scrollTo?.(0,0)})}renderToolbar();updateRecallAvailability();$('#nav').innerHTML=[['home','cards','今日'],['words','book','词库'],['stats','chart','我的']].map(([p,i,t])=>`<button class="${page===p?'active':''}" onclick="nav('${p}')"><b>${icon(i)}</b>${t}</button>`).join('');bindSwipe();const freshCard=document.getElementById("card");if(freshCard&&freshCard.dataset.word===priorId)freshCard.scrollTop=priorScroll;preload();syncAutoSpeech();trackExposure();rememberRound();fitCard();}

function exportData(){flushExposure();const a=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,pack:'polly-kids-v1',...state},null,2)],{type:'application/json'}));a.href=url;a.download='polly-words-progress.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
Promise.all([fetch('words.json?v=polly-v17-14').then(r=>r.json()),fetch('details.json?v=polly-v17-14').then(r=>r.json())]).then(([w,d])=>bootLearning(w,d)).catch(()=>$('#view').textContent='词库加载失败，请刷新重试。');if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').then(reg=>reg.update()).catch(()=>{});
function migrateProgress(){ if(state.progressVersion!==3){
  const saved=state.activeRound,entry=saved?.entries?.[saved.index];
  for(const [id,r]of Object.entries(state.records))if(r.views&&r.firstSeen&&(id!==entry?.id||entry.kind!=='learn'||saved?.queue))r.completedOn=r.completedOn||r.lastSeen||r.firstSeen;
  state.progressVersion=3;
 }
}
async function bootLearning(w,d){
 words=w;details=d;
 const view=$('#view');if(view)view.innerHTML='<div class="panel" role="status"><h1>正在找回你的学习进度</h1><p class="muted">请稍等，读取完成后会接着上次的位置。</p></div>';
 try{if(typeof PollyProgress!=='undefined')state=normalizeState(await PollyProgress.load(STORAGE_KEY,state));}
 catch{if(view)view.innerHTML='<div class="panel" role="alert"><h1>存档还没读出来</h1><p class="muted">为保护之前的进度，暂时没有开始新的学习。请保持页面打开后重试。</p><button class="primary" onclick="bootLearning(words,details)">重新读取存档</button><p class="notice">版本 '+APP_VERSION+'</p></div>';return}
 page='home';
 if(!state.resumeWord&&Number.isInteger(state.position))state.resumeWord=words[state.position]?.[0];
 Learning.applyAfterRound(state,day());
 migrateProgress();beginRound();Learning.ensurePlan(state,words,day());
 const saved=state.activeRound;
 if(saved&&restoreRound()){
  if(current()){page='feed';render();preload();toast('接着上次继续');return}
  if(pendingRound().length){page='feed';nextRound();toast('接着完成未答的题');return}
 }
 for(const kind of ['new','review']){const round=state.studyRounds?.[kind];if(round?.entries?.slice(round.index).some(entry=>!state.records[entry.id]?.excluded)){startStudy(kind);if(current()){toast('接着上次继续');return}}}
 if(Learning.reviewPlan(state,words,day()).length){startStudy('review',true);toast('先和老朋友见面');return}
 if(Learning.fresh(state,words).length){startStudy('new',true);return}
 startStudy('review',true);
}
function progressEnvironment(){
 let embedded=false;try{embedded=window.self!==window.top}catch{embedded=true}
 const ios=/iPad|iPhone|iPod/.test(navigator.userAgent||'')||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
 const standalone=navigator.standalone===true||window.matchMedia?.('(display-mode: standalone)').matches;
 return {embedded,ios,standalone};
}
function storageDetails(){
 const status=typeof PollyProgress!=='undefined'?PollyProgress.status():{},env=progressEnvironment();
 const saved=status.savedAt?new Date(status.savedAt).toLocaleString():'尚未写入';
 return `<div class="tile storage-details"><b>存档检查 · 版本 ${APP_VERSION}</b><p class="notice">${env.embedded?'内嵌学习页':'独立学习页'} · ${env.standalone?'桌面入口':'浏览器入口'}<br>即时存档：${status.local?'已写入':'不可用'} · 本机备份：${status.durable?'已写入':'未确认'}<br>最近写入：${saved}</p>${env.ios&&env.embedded?'<p class="notice" role="alert">当前是 iPhone 内嵌页面，系统可能只临时保留存档，关闭后可能丢失。请先导出学习记录；长期学习需要可直接打开的独立页面。</p>':''}<p class="notice">写入成功表示本次存档操作成功，仍需退出后重开确认能否恢复。</p></div>`;
}

function progressSummary(){const completed=words.filter(w=>state.records[w[0]]?.completedOn||state.records[w[0]]?.last||state.records[w[0]]?.known).length,next=Learning.fresh(state,words)[0];return `<div class="tile device-progress" data-backup-ready="${typeof PollyProgress!=='undefined'&&PollyProgress.status().durable}"><b>本机学习进度 · ${completed} / ${words.length}</b><p class="muted">${next?'下一新词：第 '+(words.indexOf(next)+1)+' 个 · '+Experience.escape(next[1]):'新词已经全部见过，接着巩固吧。'}<br>退出后接着学，复习会单独穿插。</p><p class="notice">${(storageWarning&&!(typeof PollyProgress!=='undefined'&&PollyProgress.status().durable))?'本机存储暂不可用，请勿关闭页面；可在家长视图导出记录。':(progressEnvironment().ios&&progressEnvironment().embedded?'当前 iPhone 内嵌入口的存档可能只临时保留，请查看下方存档检查。':'进度自动保存在这台设备的当前浏览器。')}</p></div>`}

function gesturePosition(dy,top,max){
 const requested=top-dy;
 return {scroll:Math.max(0,Math.min(max,requested)),pull:requested>max?max-requested:requested<0?-requested:0};
}
function nextCardIndex(delta){const list=queue||stream;let n=index+delta;while(n>=0&&n<list.length){const w=queue?list[n]:list[n].word,r=state.records[w[0]];if(!r?.excluded&&!(r?.known&&r.due>day()&&!extraRound&&!queue))break;n+=delta}return n}
function swipeDecision(pull,elapsed,height){const distance=Math.min(64,Math.max(40,height*.08));return Math.abs(pull)>=distance||Math.abs(pull)>=26&&Math.abs(pull)/Math.max(elapsed,1)>.5}
function playSwipeTarget(target){
 const next=queue?null:stream[target];
 const w=next?.word,kind=next?.kind;
 if(!w||kind==='quiz'||typeof PollyAudio==='undefined')return;
 stopSpeech();
 soundUnlocked=true;
 audioCardKey=roundSerial+':'+target+':'+w[0]+':'+kind;
 const playback={serial:roundSerial,index:target,id:w[0],completed:null};
 pendingCardAudio=playback;
 const generation=audioGeneration;
 const sentence=kind==='context'?details[w[0]]?.ex?.[0]?.en:null;
 const started=PollyAudio.play([{text:sentence||w[1],lang:'en-GB',kind:sentence?'sentence':'word',id:w[0]}],.85,{
  start:()=>markSpeaking(true),
  complete:item=>{
   if(generation!==audioGeneration||document.hidden||!state.autoSpeak)return;
   if(page==='feed'&&roundSerial===playback.serial&&index===target)listenFinished(item);
   else if(pendingCardAudio===playback)playback.completed=item;
  },
  finish:()=>markSpeaking(false),
  error:()=>{pendingCardAudio=null;soundUnlocked=false;audioCardKey=null;renderToolbar()}
 });
 if(!started){pendingCardAudio=null;audioCardKey=null;soundUnlocked=false}
 renderToolbar();
}
function previewCard(delta){const n=nextCardIndex(delta),list=queue||stream;if(n<0)return '';if(n>=list.length)return `<div class="preview-end">${icon('spark')}<p>这一轮完成啦！</p></div>`;const w=queue?list[n]:list[n].word,kind=queue?'quiz':list[n].kind,tile=details[w[0]].tile;return `<div class="preview-surface" style="--paper:${paperFor(w)}"><div class="preview-art ${kind==='quiz'?'preview-quiz':kind==='learn'?'hero-preview':''}">${kind==='quiz'?`<div class="recall-visual">${icon('spark')}</div>`:wordImage(w,true)}</div><div class="preview-word">${kind==='quiz'?'回忆一下':w[1]}</div><p class="preview-meaning">${kind==='quiz'?'还记得它吗？':cleanMeaning(w)}</p></div>`}
function bindSwipe(){
 swipeCleanup?.(true);swipeCleanup=null;
 const card=document.getElementById('card');if(!card)return;card.dataset.word=current()[0];
 const stage=document.querySelector('.card-stage'),preview=document.querySelector('.swipe-preview');
 const fullCardSwipe=card.classList.contains('discovery-card');
 let gesture=null,suppressClickUntil=0,lastWheelScroll=0,previewDir=0;
 const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 const height=()=>card.getBoundingClientRect().height+12;
 function clearPreview(){if(preview){preview.style.opacity='0';preview.style.transform='';preview.innerHTML=''}previewDir=0}
 function paintPreview(pull){if(!preview)return;const dir=pull<0?1:-1;if(dir!==previewDir){preview.innerHTML=previewCard(dir);previewDir=dir}preview.style.transform=`translateY(${dir*height()+pull}px)`;preview.style.opacity=preview.innerHTML?'1':'0'}
 function reset(){card.classList.remove('swiping');card.classList.add('settling');card.style.transform='translateY(0)';card.style.opacity='1';if(preview&&previewDir){preview.classList.add('settling');preview.style.transform=`translateY(${previewDir*height()}px)`;preview.style.opacity='0'}}
 function switchCard(dir){if(swipeBusy)return;const target=nextCardIndex(dir);if(target<0){reset();return}if(state.autoSpeak)playSwipeTarget(target);else stopSpeech();swipeBusy=true;const serial=roundSerial,oldIndex=index;card.classList.remove('swiping');card.classList.add('settling');card.style.transform=`translateY(${-dir*height()}px)`;card.style.opacity='1';if(preview){if(previewDir!==dir){preview.innerHTML=previewCard(dir);previewDir=dir}preview.classList.add('settling');preview.style.transform='translateY(0)';preview.style.opacity='1'}swipeTimer=setTimeout(()=>{swipeTimer=null;swipeBusy=false;if(page==='feed'&&serial===roundSerial&&index===oldIndex)move(dir)},reduce()?1:240)}
 function begin(x,y,target){if(swipeBusy||target.closest('input,select,a,dialog'))return;const canScroll=!fullCardSwipe&&!target.closest('.art');gesture={x,start:y,top:canScroll?card.scrollTop:0,max:canScroll?Math.max(0,card.scrollHeight-card.clientHeight):0,canScroll,pull:0,moved:false,started:performance.now(),scrollLocked:null};clearPreview()}
 function update(x,y){if(!gesture)return false;const g=gesture,dy=y-g.start;if(Math.abs(dy)<8&&!g.moved)return false;if(!g.moved&&Math.abs(x-g.x)>Math.abs(dy)){gesture=null;return false}if(!g.moved){stopSpeech();g.scrollLocked=dy<0?g.top<g.max-2:g.top>2}g.moved=true;const p=gesturePosition(dy,g.top,g.max);g.pull=g.scrollLocked?0:p.pull;if(g.canScroll)card.scrollTop=p.scroll;card.classList.remove('settling');card.classList.add('swiping');if(preview)preview.classList.remove('settling');const edge=g.pull>0&&nextCardIndex(-1)<0;const pull=edge?g.pull*.2:g.pull;card.style.transform=`translateY(${pull}px)`;if(pull&&!edge)paintPreview(pull);return true}
 function finish(cancel=false){if(!gesture)return;const g=gesture;gesture=null;if(g.moved)suppressClickUntil=performance.now()+400;if(!cancel&&g.pull&&swipeDecision(g.pull,performance.now()-g.started,height()))switchCard(g.pull<0?1:-1);else reset()}
 card.addEventListener('click',e=>{if(performance.now()<suppressClickUntil){e.preventDefault();e.stopImmediatePropagation()}},true);
 // Finger gestures use one native Touch Events stream even when PointerEvent exists.
 // iOS may cancel pointer capture while a transformed card moves under the finger;
 // that cancellation must not reset a finger gesture which still has a touchend.
 const surface=stage||card;
 let touchId=null,pointerId=null;
 const touchPoint=list=>Array.from(list||[]).find(t=>t.identifier===touchId);
 surface.addEventListener('touchstart',e=>{if(e.touches.length!==1){touchId=null;finish(true);return}const t=e.touches[0];touchId=t.identifier;begin(t.clientX,t.clientY,e.target)},{passive:true});
 surface.addEventListener('touchmove',e=>{if(e.touches.length!==1){touchId=null;finish(true);return}const t=touchPoint(e.touches);if(t&&update(t.clientX,t.clientY)&&e.cancelable!==false)e.preventDefault()},{passive:false});
 const touchEnd=e=>{const t=touchPoint(e.changedTouches);if(!t)return;if(gesture)update(t.clientX,t.clientY);touchId=null;finish()};
 const touchCancel=()=>{touchId=null;finish(true)};
 surface.addEventListener('touchend',touchEnd);surface.addEventListener('touchcancel',touchCancel);
 surface.addEventListener('pointerdown',e=>{if(e.pointerType==='touch')return;if(e.isPrimary===false){finish(true);pointerId=null;return}if(e.button!==0)return;pointerId=e.pointerId;begin(e.clientX,e.clientY,e.target)});
 surface.addEventListener('pointermove',e=>{if(e.pointerType==='touch'||e.pointerId!==pointerId)return;if(update(e.clientX,e.clientY)){try{surface.setPointerCapture(e.pointerId)}catch{}e.preventDefault()}});
 const pointerEnd=e=>{if(e.pointerType==='touch'||e.pointerId!==pointerId)return;pointerId=null;if(e.type!=='pointercancel'&&gesture&&Number.isFinite(e.clientY))update(e.clientX,e.clientY);finish(e.type==='pointercancel')};
 surface.addEventListener('pointerup',pointerEnd);surface.addEventListener('pointercancel',pointerEnd);
 surface.addEventListener('lostpointercapture',()=>{if(gesture&&touchId===null){pointerId=null;finish(true)}});
 window.addEventListener('touchend',touchEnd);window.addEventListener('touchcancel',touchCancel);
 window.addEventListener('pointerup',pointerEnd);window.addEventListener('pointercancel',pointerEnd);
 swipeCleanup=(dispose=false)=>{gesture=null;touchId=null;pointerId=null;if(dispose){window.removeEventListener('touchend',touchEnd);window.removeEventListener('touchcancel',touchCancel);window.removeEventListener('pointerup',pointerEnd);window.removeEventListener('pointercancel',pointerEnd)}};
 card.addEventListener('wheel',e=>{if(!e.deltaY)return;e.preventDefault();if(swipeBusy)return;stopSpeech();const max=Math.max(0,card.scrollHeight-card.clientHeight);if(!fullCardSwipe&&(e.deltaY>0&&card.scrollTop<max-2||e.deltaY<0&&card.scrollTop>2)){card.scrollTop+=e.deltaY;lastWheelScroll=Date.now();return}if(Math.abs(e.deltaY)<12||Date.now()-lastWheelScroll<300)return;switchCard(e.deltaY>0?1:-1)},{passive:false});
}

async function importProgress(input){const file=input.files?.[0];if(!file)return;try{if(file.size>2000000)throw Error();const data=JSON.parse(await file.text());if(!['kids-first20','polly-kids-v1'].includes(data.pack)||data.version!==1||!data.records||!Array.isArray(data.logs))throw Error();const ids=new Set(words.map(w=>w[0])),date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s,records={};for(const [id,r] of Object.entries(data.records)){if(!ids.has(id)||!r||typeof r!=='object')continue;const next={};for(const k of ['views','plays','correct','wrong','streak','activeMs','effort','wordHeard','phraseHeard'])next[k]=Number.isFinite(r[k])?Math.max(0,Math.floor(r[k])):0;for(const k of ['firstSeen','lastSeen','last','due','autoReviewOfferedOn','phraseHeardOn','completedOn'])if(date(r[k]))next[k]=r[k];if(r.abilities&&typeof r.abilities==='object'){next.abilities={};for(const k of ['listen','read','phrase']){const a=r.abilities[k];if(a&&date(a.last))next.abilities[k]={last:a.last,ok:a.ok===true,correct:Math.max(0,Math.floor(Number(a.correct)||0)),wrong:Math.max(0,Math.floor(Number(a.wrong)||0))}}}next.known=r.known===true;next.excluded=r.excluded===true;records[id]=next;}if(Object.keys(state.records).length&&!confirm('导入将替换当前浏览器的记录，建议先导出备份。确定继续吗？'))return;flushExposure(true);delete state.activeRound;state.records=records;state.logs=data.logs.filter(l=>ids.has(l.id)&&typeof l.ok==='boolean'&&date(l.day));state.attempts=Array.isArray(data.attempts)?data.attempts.filter(l=>ids.has(l.id)&&typeof l.ok==='boolean'&&date(l.day)):[];state.favorites=Array.isArray(data.favorites)?data.favorites.filter(id=>ids.has(id)):[];state.limit=Math.min(20,Math.max(5,Number(data.limit||data.newLimit)||10));state.dailyMinutes=Learning.dailyMinuteOptions.includes(data.dailyMinutes)?data.dailyMinutes:10;delete state.dailyPlan;state.studyRounds={};state.studySerial=Number.isSafeInteger(data.studySerial)&&data.studySerial>=0?data.studySerial:0;state.learningPace=data.learningPace&&typeof data.learningPace==='object'?{learnMs:Math.min(45000,Math.max(12000,Number(data.learningPace.learnMs)||18000)),quizMs:Math.min(25000,Math.max(8000,Number(data.learningPace.quizMs)||12000))}:undefined;state.contentVersion=2;state.extraSerial=Number.isSafeInteger(data.extraSerial)&&data.extraSerial>=0?data.extraSerial:0;
 const validEntry=e=>e&&ids.has(e.id)&&['learn','quiz','context'].includes(e.kind)&&typeof e.key==='string'&&e.key.length<160;
 const cleanEntry=e=>({id:e.id,kind:e.kind,key:e.key,review:e.review===true,sameDay:e.sameDay===true,retry:e.retry===true,quizType:['listening','meaning','phrase','sound','word'].includes(e.quizType)?e.quizType:undefined});
 const plan=data.dailyPlan;
 if(plan?.version===1&&date(plan.date)&&Learning.dailyMinuteOptions.includes(plan.minutes)&&Array.isArray(plan.newIds)&&plan.newIds.every(id=>ids.has(id))&&Array.isArray(plan.reviewIds)&&plan.reviewIds.every(id=>ids.has(id))&&Array.isArray(plan.rounds)&&plan.rounds.length<=20&&plan.rounds.every(r=>Array.isArray(r)&&r.length<=100&&r.every(validEntry))&&Array.isArray(plan.completed)&&plan.completed.every(i=>Number.isInteger(i)&&i>=0&&i<plan.rounds.length))state.dailyPlan={version:1,date:plan.date,minutes:plan.minutes,newLimit:[5,10,15,20].includes(plan.newLimit)?plan.newLimit:undefined,newConstraint:['catalog','time','review-time','backlog','accuracy','future-review'].includes(plan.newConstraint)?plan.newConstraint:'',newIds:[...new Set(plan.newIds)],reviewIds:[...new Set(plan.reviewIds)],rounds:plan.rounds.map(r=>r.map(cleanEntry)),completed:[...new Set(plan.completed)],deferred:Math.min(words.length,Math.max(0,Number(plan.deferred)||0)),forecast:Array.from({length:7},(_,i)=>Math.min(words.length,Math.max(0,Number(plan.forecast?.[i])||0))),estimatedSeconds:Math.max(0,Number(plan.estimatedSeconds)||0),reason:['backlog','reinforce','review','mixed'].includes(plan.reason)?plan.reason:'mixed'};
 const cleanRound=checkpoint=>{
  if(!checkpoint||checkpoint.version!==1||!date(checkpoint.date)||!Array.isArray(checkpoint.entries)||checkpoint.entries.length>200||!checkpoint.entries.every(e=>checkpoint.queue?ids.has(e.id):validEntry(e))||!Number.isInteger(checkpoint.index)||checkpoint.index<0||checkpoint.index>checkpoint.entries.length||!Number.isInteger(checkpoint.dailyRound)||checkpoint.dailyRound< -1||checkpoint.dailyRound>=20)return null;
  return {version:1,date:checkpoint.date,studyKind:['new','review'].includes(checkpoint.studyKind)?checkpoint.studyKind:'daily',dailyRound:checkpoint.dailyRound,queue:checkpoint.queue===true,practice:checkpoint.practice===true,extra:checkpoint.extra===true,extraInfo:checkpoint.extra===true?{newIds:Array.isArray(checkpoint.extraInfo?.newIds)?checkpoint.extraInfo.newIds.filter(id=>ids.has(id)):[],reviewIds:Array.isArray(checkpoint.extraInfo?.reviewIds)?checkpoint.extraInfo.reviewIds.filter(id=>ids.has(id)):[]}:null,index:checkpoint.index,attemptStart:Math.max(0,Math.min(state.attempts.length,Number(checkpoint.attemptStart)||0)),seen:Array.isArray(checkpoint.seen)?checkpoint.seen.filter(id=>ids.has(id)):[],entries:checkpoint.entries.map(e=>checkpoint.queue?{id:e.id}:cleanEntry(e))};
 };
 const checkpoint=cleanRound(data.activeRound);if(checkpoint)state.activeRound=checkpoint;
 for(const kind of ['new','review']){const round=cleanRound(data.studyRounds?.[kind]);if(round&&round.studyKind===kind)state.studyRounds[kind]=round}
 state.progressVersion=data.progressVersion===3?3:undefined;if(['listen','read'].includes(data.readingMode))state.readingMode=data.readingMode;if(typeof data.showMeaning==='boolean')state.showMeaning=data.showMeaning;if(typeof data.autoSpeak==='boolean'){state.autoSpeak=data.autoSpeak;state.autoSpeakDisabled=!data.autoSpeak}if(['word','phrase'].includes(data.audioMode))state.audioMode=data.audioMode;state.soundChoiceMade=!!data.soundChoiceMade;soundUnlocked=false;save();await bootLearning(words,details);toast('学习记录已导入')}catch{toast('请选择 polly 单词导出的儿童版学习记录')}finally{input.value=''}}

function parentWords(){
 const wrong=words.filter(w=>state.records[w[0]]?.wrong>0&&!state.records[w[0]]?.excluded);
 const difficult=words.filter(w=>Learning.status(state,w[0],day())[0]==='difficult');
 const saved=words.filter(w=>state.favorites.includes(w[0]));
 const paused=words.filter(w=>state.records[w[0]]?.known||state.records[w[0]]?.excluded);
 const wordLabel=w=>`<div><strong>${Experience.escape(w[1])}</strong><small>${Experience.escape(w[2])}</small></div>`;
 return `<div class="panel"><h1>错题与词汇管理</h1>
 <section class="tile"><h2>错题本 · ${wrong.length} 词</h2>${wrong.length?`<button class="primary" onclick="start('wrong')">练习错词</button>
 ${wrong.map(w=>`<div class="row">${wordLabel(w)}<span class="muted">错 ${state.records[w[0]].wrong} 次</span></div>`).join('')}`:'<p class="muted">答错的词会记在这里。</p>'}</section>
 <section class="tile"><h2>重点困难词 · ${difficult.length} 词</h2>${difficult.length?`<button class="secondary" onclick="start('difficult')">专门巩固</button>
 ${difficult.map(w=>`<div class="row">${wordLabel(w)}</div>`).join('')}`:'<p class="muted">连续几次跨天回忆没答对的词会出现在这里。</p>'}</section>
 <h3>我的收藏 · ${saved.length}</h3>${saved.map(w=>`<div class="row">${wordLabel(w)}<button class="secondary" onclick="openLibraryWord('${w[0]}')">查看词卡</button></div>`).join('')||'<p class="muted">点亮词卡上的爱心，把喜欢的单词留在这里。</p>'}
 <h3>已会 / 暂不学习</h3>${paused.map(w=>`<div class="row"><div><strong>${Experience.escape(w[1])}</strong><small>${Learning.status(state,w[0],day())[1]}</small></div><button class="secondary" onclick="restoreWord('${w[0]}')">恢复学习</button></div>`).join('')||'<p class="muted">主动标记的词会出现在这里。</p>'}</div>`;
}
function parentStats(){
 const logs=today(),correct=logs.filter(l=>l.ok).length;
 const practiced=new Set(state.logs.map(l=>l.id)).size;
 const days=new Set([...state.logs.map(l=>l.day),...Object.values(state.records).flatMap(r=>[r.firstSeen,r.lastSeen].filter(Boolean))]).size;
 return `<div class="panel"><h1>详细记录与备份</h1>${progressSummary()}${storageDetails()}
 <div class="metrics"><div class="metric"><strong>${practiced}</strong>累计练习词数</div><div class="metric"><strong>${correct} / ${logs.length}</strong>今日首次作答答对</div><div class="metric"><strong>${days}</strong>累计学习天数</div></div>
 ${abilitySummary()}<div class="tile"><h2>学习记录备份</h2><p class="muted">记录保存在当前设备。换手机前可以先导出备份。</p>
 <button class="secondary" onclick="exportData()">导出学习记录</button><button class="secondary" onclick="document.getElementById('progress-file').click()">导入学习记录</button>
 <input id="progress-file" type="file" accept=".json,application/json" hidden onchange="importProgress(this)"></div></div>`;
}
function parentPlan(){
 const x=Learning.summary(state,words,day()),p=x.plan,cap=Learning.capacity(state),forecast=Learning.forecast(state,words,day());
 return `<div class="panel"><h1>先巩固，再认识新朋友</h1>${progressSummary()}${storageDetails()}<div class="tile"><h2>今日约 ${p.minutes} 分钟 · ${p.rounds.length} 小轮</h2><div class="muted">${parentSettingNote(p)}${p.reason==='backlog'||p.reason==='reinforce'?'<p>今天优先巩固旧词。</p>':''}</div></div><div class="metrics"><div class="metric"><strong>${x.newChecked} / ${p.newIds.length}</strong>新词已回忆</div><div class="metric"><strong>${x.reviewed} / ${p.reviewIds.length}</strong>旧词已作答</div><div class="metric"><strong>${due().length}</strong>全部到期词</div><div class="metric"><strong>${p.deferred}</strong>计划时留待后续</div></div><div class="tile"><h2>后续复习负担</h2><p class="muted">按目前记录，未来 7 天预计到期：${forecast.join('、')} 词。预计按答对推算；答错、跳过和停学会改变实际数量。</p><p class="muted">建议新词数量 ${state.limit} 个；下一天结合到期量、最近首次正确率和实际答题速度重新安排。当前估算每题约 ${Math.round(cap.quiz)} 秒，不是强制倒计时。</p>${due().length?'<button class="secondary" onclick="start(&quot;due&quot;)">主动巩固到期词</button>':''}</div><p class="notice">答对后的间隔依次为 1、3、7、14、30 天，均从本次作答日算起；答错或有点难，次日再见。同一天纠正不延长间隔。没有回答的题仍未完成，漏学不补做重复份数。采用简化调度，未接入记忆概率模型。</p><p class="notice">记录保存在当前设备，请定期导出备份。时间与词量是试行参数，自动检查不能替代孩子实际体验。</p></div>`
}
function dailyRecommendation(plan){
 const {learned,fresh,recall,review}=Learning.planProgress(state,day(),plan);
 const previous=learned?`已学 ${learned} 个新词。`:'';
 const next=fresh?`${learned?'接下来建议学':'认识'} ${fresh} 个${learned?'':'新词'}，学完有小测。`
  :recall?`还有 ${recall} 个新词待做小测。`:learned>=state.limit?'新词目标已完成。':'暂不安排新词。';
 const old=review?`待复习 ${review} 个旧词。`:plan.reviewIds.length?'计划里的旧词已复习。'
  :due().length?'有到期词，可点「复习老朋友」。':'今天没有到期复习。';
 return `<p>今日建议：${previous}${next}${old}</p>`;
}
function parentSettingNote(plan){
 const {learned,fresh,review}=Learning.planProgress(state,day(),plan);
 const reasons={
  catalog:'剩下的新词不多了。',time:'按目前的学习速度，设定时间内适合先学这些。',
  'review-time':'先给到期复习留时间，再安排新词。',backlog:'到期词较多，今天优先复习。',
  accuracy:'最近小测有点吃力，先学少一点。','future-review':'先少加几个，给接下来的复习留空间。'
 };
 const pending=Learning.planChangePending(state,day());
 const reason=pending?'新设置已保存，当前这轮结束后更新建议。'
  :learned>=state.limit?'新词目标已完成。'
  :learned+fresh<state.limit?reasons[plan.newConstraint]||'建议量按学习时间和复习情况安排。':'';
 return `<p class="parent-progress-line"><span>已学 <strong>${learned}</strong> 个</span> <span>接下来建议 <strong>${fresh}</strong> 个</span> <span>目标 ${state.limit} 个</span></p>
  ${review?`<p>另有 ${review} 个旧词待复习。</p>`:''}${reason?`<p class="muted">${reason}</p>`:''}`;
}
function childPlan(){
 const x=Learning.summary(state,words,day()),p=x.plan,newSaved=state.studyRounds?.new,reviewSaved=state.studyRounds?.review;
 const hasRemaining=saved=>saved?.entries?.slice(saved.index).some(entry=>!state.records[entry.id]?.excluded);
 const resumeNew=hasRemaining(newSaved),resumeReview=hasRemaining(reviewSaved);
 const fresh=Learning.fresh(state,words).length,learned=words.filter(w=>Learning.introduced(state,state.records[w[0]])).length;
 const pending=due().length,progress=Learning.planProgress(state,day(),p);
 const canReview=resumeReview||words.some(w=>!state.records[w[0]]?.excluded&&Learning.introduced(state,state.records[w[0]]));
 return `<div class="panel child-summary today-page"><h1>今天学什么？</h1><section class="tile today-start" aria-labelledby="today-plan-title"><h2 id="today-plan-title">和 Polly 认识新朋友</h2><p class="muted">${fresh?'还有 '+fresh+' 个新词可以探索':'词库里的新词都认识过啦'}</p>${fresh||resumeNew?`<button class="primary wide new-start" onclick="startStudy('new')">${resumeNew?'继续学新词':'开始学新词'}</button>`:''}${canReview?`<button class="secondary wide review-start" onclick="startStudy('review')">${resumeReview?'接着复习':pending?'复习老朋友 · '+pending:'复习老朋友'}</button>`:''}<div class="today-recommendation muted">${dailyRecommendation(p)}${Learning.planChangePending(state,day())?'<p>这轮学完后，会按新设置调整建议。</p>':progress.learned+progress.fresh<state.limit?`<p>每日新词目标 ${state.limit} 个 · 建议学 ${state.dailyMinutes} 分钟</p>`:''}</div></section><p class="today-progress muted">已认识 ${learned} / ${words.length} 个词</p></div>`
}

function childWords(){return renderLibrary()}
function childStats(){const seen=words.filter(w=>state.records[w[0]]?.lastSeen===day()).length,logs=today(),ok=logs.filter(l=>l.ok).length;return `<div class="panel child-summary"><div class="end-star" aria-hidden="true">✦</div><h1>今天又前进了一点</h1>${progressSummary()}<div class="metrics"><div class="metric"><strong>${seen}</strong>今天见过的词</div><div class="metric"><strong>${ok}</strong>第一次答对的词</div></div><p class="muted">看过的词和真正答对的词会分别记下。明天再见，Polly 会安排新朋友和老朋友。</p><button class="primary" onclick="nav('stats',true)">详细记录与备份</button><div class="restart-entry"><button class="text-button" onclick="showRestart()">从头体验</button></div></div>`}

function showRestart(){
 const dialog=document.getElementById('restart-dialog');
 dialog.querySelector('[role="alert"]').hidden=true;
 dialog.showModal();
}
async function restartStudy(button){
 const dialog=document.getElementById('restart-dialog');
 const cancel=document.getElementById('restart-cancel');
 const error=dialog.querySelector('[role="alert"]');
 button.disabled=cancel.disabled=true;
 dialog.oncancel=e=>e.preventDefault();
 error.hidden=true;
 button.textContent='正在重置…';
 const fresh={};
 for(const key of ['limit','dailyMinutes','readingMode','showMeaning','autoSpeak','autoSpeakDisabled','soundChoiceMade','audioMode']){
  fresh[key]=state[key];
 }
 normalizeState(fresh);
 let reset=false;
 try{reset=typeof PollyProgress!=='undefined'&&await PollyProgress.reset(STORAGE_KEY,fresh)}catch{}
 button.disabled=cancel.disabled=false;
 dialog.oncancel=null;
 button.textContent='确认重置';
 if(!reset){error.hidden=false;return}
 dialog.close();
 exposure=null;
 lastUndo=null;
 state=fresh;
 suspendAutoSpeech();
 buildStream(false);
 nav('home');
 toast('学习记录已重置，可以从头开始啦。');
}
window.addEventListener('storage',e=>{
 if(e.key===STORAGE_KEY+'-reset'&&Number(e.newValue)>(state.resetAt||0))window.location.reload();
});

function setPreference(key,value){
 const choices={readingMode:['listen','read'],showMeaning:[true,false],limit:[5,10,15,20],
  dailyMinutes:Learning.dailyMinuteOptions,autoSpeak:[true,false],audioMode:['word','phrase']};
 if(!choices[key]?.includes(value)||state[key]===value)return;
 state[key]=value;
 if(key==='autoSpeak'){
  state.soundChoiceMade=true;
  state.autoSpeakDisabled=!value;
  if(!value){stopSpeech();interruptRecall()}
 }
 if(key==='limit'||key==='dailyMinutes'){
  Learning.applyAfterRound(state,day());
  const plan=Learning.ensurePlan(state,words,day());
  const note=document.getElementById('parent-setting-note');
  if(note)note.innerHTML=parentSettingNote(plan);
 }
 save();
 render();
}
function showParent(){
 stopSpeech();
 interruptRecall();
 const plan=Learning.ensurePlan(state,words,day());
 document.getElementById('parent-options').innerHTML=`
  <div class="parent-preview" id="parent-setting-note" role="status">${parentSettingNote(plan)}</div>
  <section class="parent-group" aria-labelledby="parent-plan-title">
   <h4 id="parent-plan-title">学习计划</h4>
   <label class="parent-setting">每日新词目标<select aria-label="每日新词目标" onchange="setPreference('limit',+this.value)">
    ${[5,10,15,20].map(n=>`<option value="${n}" ${state.limit===n?'selected':''}>${n} 个</option>`).join('')}</select></label>
   <label class="parent-setting">每日建议时间<select aria-label="每日建议时间" onchange="setPreference('dailyMinutes',+this.value)">
    ${Learning.dailyMinuteOptions.map(n=>`<option value="${n}" ${state.dailyMinutes===n?'selected':''}>${n} 分钟</option>`).join('')}</select></label>
  </section>
  <section class="parent-group" aria-labelledby="parent-card-title">
   <h4 id="parent-card-title">词卡和声音</h4>
   <label class="parent-setting">词卡音标<select aria-label="阅读模式" onchange="setPreference('readingMode',this.value)">
    <option value="listen" ${state.readingMode==='listen'?'selected':''}>隐藏</option>
    <option value="read" ${state.readingMode==='read'?'selected':''}>显示</option></select></label>
   <label class="parent-setting">学习卡显示中文<input type="checkbox" ${state.showMeaning?'checked':''}
    onchange="setPreference('showMeaning',this.checked)"></label>
   <label class="parent-setting">切卡自动读词<input type="checkbox" ${state.autoSpeak?'checked':''}
    onchange="setPreference('autoSpeak',this.checked)"></label>
   ${experienceParentSettings()}
  </section>
  <div class="parent-menu"><button onclick="parentGo('plan')">详细计划</button>
   <button onclick="parentGo('words')">错题与词汇管理</button>
   <button onclick="parentGo('stats')">详细记录与数据备份</button></div>`;
 document.querySelector('.parent-dialog-body').scrollTop=0;
 document.getElementById('parent-dialog').showModal();
}
function parentGo(target){document.getElementById('parent-dialog').close();nav(target,true)}
function fitCard(){
 const card=document.getElementById('card'),nav=document.getElementById('nav');
 const hint=document.querySelector('.hint'),stage=document.querySelector('.card-stage');
 if(!card||!nav||!hint)return;
 const top=(stage||card).getBoundingClientRect().top;
 const available=Math.max(160,(window.visualViewport?.height||innerHeight)-top-
  nav.getBoundingClientRect().height-hint.getBoundingClientRect().height-8);
 if(stage)stage.style.height=available+'px';
 card.style.maxHeight=available+'px';
 card.style.setProperty('--card-height',available+'px');
 let artHeight;
 if(card.classList.contains('discovery-card')){
  const bodyHeight=Math.ceil(card.querySelector('.cardbody').getBoundingClientRect().height);
  artHeight=Math.max(0,card.clientHeight-bodyHeight);
 }else{
  const contentSpace=card.classList.contains('recall-card')?176:208;
  artHeight=Math.max(120,Math.min(available*.65,available-contentSpace));
 }
 const resultWidth=Math.max(104,Math.min(176,available*.25));
 card.style.setProperty('--result-image-width',resultWidth+'px');
 card.style.setProperty('--result-image-height',resultWidth*280/274+'px');
 const imageWidth=Math.min(card.clientWidth,artHeight*274/280);
 for(const el of [card,stage])if(el){
  el.style.setProperty('--art-height',artHeight+'px');
  el.style.setProperty('--image-width',imageWidth+'px');
  el.style.setProperty('--image-height',imageWidth*280/274+'px');
 }
 refreshArtworkEdges();
}
window.addEventListener('resize',fitCard);
window.addEventListener('resize',refreshArtworkEdges);
window.visualViewport?.addEventListener('resize',fitCard);

function scheduleContextCard(w){if(queue||(state.records[w[0]]?.correct||0)<2||index+3>=stream.length||stream.some(c=>c.kind==='context'&&c.word[0]===w[0])||stream.filter(c=>c.kind==='context').length>=2)return;stream.splice(index+3,0,{word:w,kind:'context'});event('schedule_context')}
function contextCard(w){const ex=details[w[0]]?.ex?.[0];return `${feedIntro('听听它怎么用')}<article class="card context-card" id="card"><div class="art"><span class="tag">听句子</span><button class="heart" aria-label="收藏" aria-pressed="${state.favorites.includes(w[0])}" onclick="favorite()">${icon('heart')}</button>${art()}</div><div class="cardbody"><p class="context-word">${w[1]} · ${cleanMeaning(w)}</p><div class="context-sentence">${ex?.en||w[1]}</div><button class="context-play" onclick="speak(true)" aria-label="朗读句子">${icon('sound')} 听一句</button><div class="translation">${revealed?ex?.zh||'':'<button class="text-button" onclick="revealMeaning()">看中文</button>'}</div></div></article>${feedHint()}`}

function revealSentence(){const card=document.getElementById('card'),box=document.querySelector('.context-card .translation');if(!card||!box)return;const extra=box.getBoundingClientRect().bottom+12-card.getBoundingClientRect().bottom;if(extra>0)card.scrollTop+=extra}
