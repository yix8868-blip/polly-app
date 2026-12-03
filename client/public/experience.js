/* Shared teaching UI. All interaction records remain on this device. */
const Experience={
 escape:s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
 highlight(text,target){const i=text.toLowerCase().indexOf(target.toLowerCase());return i<0?this.escape(text):this.escape(text.slice(0,i))+'<mark>'+this.escape(text.slice(i,i+target.length))+'</mark>'+this.escape(text.slice(i+target.length))},
 cloze(text,target){const i=text.toLowerCase().indexOf(target.toLowerCase());return i<0?'':this.escape(text.slice(0,i))+'<span class="phrase-gap">···</span>'+this.escape(text.slice(i+target.length))},
 quiz(entry,record){const w=entry?.word||current();if(entry?.review)return details[w?.[0]]?.pictureQuizSafe===false?'meaning':'listening';let type=entry?.quizType||(state.readingMode==='read'&&record?.phraseHeardOn&&record.phraseHeardOn<day()&&record.correct>=1?'phrase':'listening');if(['sound','word','listening'].includes(type))return details[w?.[0]]?.pictureQuizSafe===false?'meaning':'listening';return type},
 choices(w,pool){const peers=pool.filter(o=>o[0]!==w[0]&&details[o[0]]?.theme===details[w[0]]?.theme);const other=pool.filter(o=>o[0]!==w[0]&&!peers.includes(o));const ordered=[...peers,...other];const offset=pool.indexOf(w)%Math.max(1,ordered.length);return [w,...ordered.slice(offset),...ordered.slice(0,offset)].slice(0,3).sort((a,b)=>a[0].localeCompare(b[0]))}
};
let phraseTimer=null,pictureTimer=null,questionType='meaning';
function quizType(){return questionType}
function abilityForQuiz(){return ({meaning:'read',listening:'listen',sound:'listen',word:'read',phrase:'phrase'})[quizType()]||'read'}
function stopPhrase(){clearTimeout(phraseTimer);phraseTimer=null}
function phraseFor(w=current()){return details[w?.[0]]?.phrase}
function phraseArea(w){
 const p=phraseFor(w);
 if(!p)return '';
 const record=state.records[w[0]];
 const familiar=record?.correct>0||record?.phraseHeard>0||record?.firstSeen<day();
 const label=familiar?Experience.highlight(p.en,w[1]):'听短语';
 return `<div class="phrase-area"><button class="phrase-play" aria-label="听短语"
  aria-haspopup="dialog" aria-controls="word-details" onclick="openWordDetails()">${icon('sound')}<span>${label}</span></button></div>`;
}
function openWordDetails(){
 const w=current(),p=phraseFor(w),ex=details[w?.[0]]?.ex?.[0];
 const dialog=document.getElementById('word-details');
 if(!w||!p||!dialog||dialog.open||swipeBusy)return;
 const showTranslation=state.showMeaning;
 dialog.querySelector('.dialog-notice').hidden=true;
 dialog.querySelector('.word-details-content').innerHTML=`
  <p class="word-details-label">短语</p>
  <p class="word-details-english" lang="en">${Experience.highlight(p.en,w[1])}</p>
  <p class="word-details-translation" id="detail-phrase-zh" ${showTranslation?'':'hidden'}>${Experience.escape(p.zh)}</p>
  <div class="word-details-actions">
   <button class="primary" onclick="speakPhrase()">${icon('sound')} 再听短语</button>
   <button class="secondary" onclick="speakPhrase(true)">慢一点</button>
   ${showTranslation?'':`<button class="secondary" onclick="revealDetailTranslation(this,'phrase')"
    aria-expanded="false" aria-controls="detail-phrase-zh">看意思</button>`}
  </div>
  ${ex?`<section class="word-details-example" id="detail-sentence">
   <p class="word-details-label">例句</p>
   <p class="word-details-english" lang="en">${Experience.highlight(ex.en,w[1])}</p>
   <p class="word-details-translation" id="detail-sentence-zh" ${showTranslation?'':'hidden'}>${Experience.escape(ex.zh||'')}</p>
   <div class="word-details-actions">
    <button class="secondary" onclick="speak(true)">${icon('sound')} 听例句</button>
    ${showTranslation?'':`<button class="secondary" onclick="revealDetailTranslation(this,'sentence')"
     aria-expanded="false" aria-controls="detail-sentence-zh">看中文</button>`}
   </div>
  </section>`:''}
 <div class="word-details-pronunciation">${w[3]?`<span class="ipa">${Experience.escape(w[3])}</span>`:''}
  <button class="secondary" onclick="slowWord()">慢读单词</button>
 </div>`;
 dialog.showModal();
 dialog.scrollTop=0;
 event('expand_phrase');
 speakPhrase();
}
function closeWordDetails(){
 const dialog=document.getElementById('word-details');
 if(!dialog?.open)return;
 dialog.close();
 stopSpeech();
}
function revealDetailTranslation(button,kind){
 const block=document.getElementById(button.getAttribute('aria-controls'));
 block.hidden=!block.hidden;
 button.setAttribute('aria-expanded',String(!block.hidden));
 if(!block.hidden)event(kind==='phrase'?'phrase_translation':'reveal_translation');
}
function speakPhrase(slow=false){
 const p=phraseFor();
 if(!p)return;
 playSpeech([{text:p.en,lang:'en-GB',kind:'phrase',id:current()[0]}],slow?.65:.85);
 event('play_phrase',{slow});
}
function slowWord(){if(!current())return;playSpeech([{text:current()[1],lang:'en-GB',kind:'word',id:current()[0]}],.65);event('slow_word')}
function listenFinished(item){if(!current()||item.id&&item.id!==current()[0]||document.hidden)return;const r=Learning.record(state,current()[0]);if(item.kind==='word'){r.wordHeard=(r.wordHeard||0)+1;event('heard_word');if(state.audioMode==='phrase'&&state.autoSpeak&&soundUnlocked&&mode==='learn'){const key=roundSerial+':'+index+':'+current()[0];phraseTimer=setTimeout(()=>{phraseTimer=null;if(key===roundSerial+':'+index+':'+current()?.[0]&&page==='feed'&&!document.hidden&&!document.querySelector('dialog[open]'))speakPhrase()},850)}}if(item.kind==='phrase'){r.phraseHeardOn=day();r.phraseHeard=(r.phraseHeard||0)+1;event('heard_phrase')}save()}
function tapPicture(){if(!current())return;speak();const img=document.querySelector('#card .picture-tap');if(img){clearTimeout(pictureTimer);img.classList.remove('picture-pop');void img.offsetWidth;img.classList.add('picture-pop');pictureTimer=setTimeout(()=>img.classList.remove('picture-pop'),650)}event('tap_picture')}
function immersiveArt(w=current()){return `<div class="picture-tap" role="button" tabindex="0" onkeydown="if(event.target===this&&(event.key==='Enter'||event.key===' ')){event.preventDefault();tapPicture()}" aria-label="点图片，听${Experience.escape(w[1])}" onclick="tapPicture()">${wordImage(w)}</div>`}
function journey(w){const theme=details[w?.[0]]?.theme;return ({animals:'和 Polly 找动物',fruit:'Polly 的水果篮',food:'和 Polly 尝美味',home:'Polly 的小家',school:'和 Polly 去上学',clothes:'给 Polly 换装',nature:'和 Polly 去探险',play:'Polly 的玩具时光',travel:'和 Polly 出发',actions:'和 Polly 动起来'})[theme]||'和 Polly 一起发现'}
function paperFor(w){const d=details[w?.[0]];return (d?.reviewSheet&&sheetFor(w)===SPRITE_SHEETS[d.reviewSheet]?d.reviewPaper:d?.paper)||'#fffdf8'}
function phraseQuiz(w){
 const p=phraseFor(w);
 const choices=Experience.choices(w,words);
 return `<div class="phrase-question"><p>补上这个词</p><div>${Experience.cloze(p.en,w[1])}</div><small>${Experience.escape(p.zh)}</small></div>
 <div class="options">${choices.map(o=>`<button class="option phrase-option" onclick="grade(${o[0]===w[0]})">${Experience.escape(o[1])}</button>`).join('')}
 <button class="option unknown" onclick="grade(false,true)">还没记住</button></div>`;
}
function meaningQuiz(w){
 const choices=[w,words[(words.indexOf(w)+5)%words.length],words[(words.indexOf(w)+11)%words.length]].sort((a,b)=>a[0].localeCompare(b[0]));
 return `<div class="wordrow"><div><h2 lang="en">${Experience.escape(w[1])}</h2>${state.readingMode==='read'&&w[3]?`<p class="ipa">${Experience.escape(w[3])}</p>`:''}</div></div>
 <div class="question-row"><span>它是什么意思？</span><button class="read-question" onclick="speakQuestion()">${icon('sound')} 听题</button></div>
 <div class="options">${choices.map((o,i)=>`<div class="choice-row"><button class="option" onclick="grade(${o[0]===w[0]})">${Experience.escape(cleanMeaning(o))}</button><button class="option-audio" aria-label="朗读选项${i+1}" onclick="speakOption('${o[0]}')">${icon('sound')}</button></div>`).join('')}
 <button class="option unknown" onclick="grade(false,true)">还没记住</button></div>`;
}
function learningTools(w){
 const word=Experience.escape(w[1]);
 return `<div class="wordrow"><div><h2 class="${w[1].length>9?'word-long':w[1].length>7?'word-medium':''}" lang="en"><button class="word-title" onclick="speak()" aria-label="重听${word}">${word}</button></h2>
 ${state.readingMode==='read'&&w[3]?`<div class="ipa">${Experience.escape(w[3])}</div>`:''}</div>
 <button class="sound" aria-label="播放发音" onclick="speak()">${icon('sound')}</button></div>`;
}
function enrichedFeed(w){
 if(mode==='quiz'){
  if(answered)return recallAnswerCard(w);
  const type=quizType();
  if(type==='listening')return listeningRecallCard(w);
  if(type==='sound'||type==='word')return recallCard(w);
  return `${feedIntro('回忆一下')}<article class="card quiz-card quiz-${type}" id="card">
   <div class="art"><div class="recall-visual" aria-hidden="true"><span>${icon('spark')}</span></div></div>
   <div class="cardbody">${type==='phrase'?phraseQuiz(w):meaningQuiz(w)}</div></article>${feedHint()}`;
 }
 return `${feedIntro('和 Polly 一起学')}<article class="card discovery-card" id="card" style="--paper:${paperFor(w)}" data-screen-label="发现词卡">
 <div class="art"><span class="tag">${journey(w)}</span><button class="heart" aria-label="收藏" aria-pressed="${state.favorites.includes(w[0])}" onclick="favorite()">${icon('heart')}</button>${immersiveArt(w)}</div>
 <div class="cardbody">${learningTools(w)}${state.showMeaning||wordMeaningRevealed?`<p class="meaning">${Experience.escape(cleanMeaning(w))}</p>`:'<button class="text-button meaning-toggle" onclick="revealWordMeaning()">看意思</button>'}
 <div class="discovery-actions">${phraseArea(w)}<button class="known-button" onclick="classify('known')">${icon('check')}早就会了</button></div></div></article>${feedHint()}`;
}
function feedHint(){
 const hasPrevious=nextCardIndex(-1)>=0;
 const nextLabel=mode==='quiz'?'先跳过':nextCardIndex(1)>=(queue||stream).length?'完成本轮':'下一张';
 const visibleSkip=mode==='quiz'&&!answered;
 return `<div class="hint${visibleSkip?'':' hint-quiet'}"><div class="quick-switch">
 ${hasPrevious?'<button class="previous-card gesture-alternative" onclick="move(-1)">上一张</button>':''}
 ${answered?'':`<button class="next-card ${mode==='quiz'?'':'gesture-alternative'}" onclick="move()">${nextLabel}</button>`}</div></div>`;
}
function experienceParentSettings(){return `<label class="parent-setting">自动播放内容<select aria-label="自动播放内容" onchange="setPreference('audioMode',this.value)"><option value="word" ${state.audioMode!=='phrase'?'selected':''}>只读单词</option><option value="phrase" ${state.audioMode==='phrase'?'selected':''}>单词＋短语</option></select></label><p class="parent-note">关掉自动读词，也可以点喇叭听。</p>`}
function abilitySummary(){const counts={listen:0,read:0,phrase:0};for(const r of Object.values(state.records))for(const k of Object.keys(counts))if(r.abilities?.[k]?.correct>0)counts[k]++;const phraseHeard=Object.values(state.records).filter(r=>r.phraseHeard>0).length;return `<div class="tile ability-summary"><h2>分别看学习进展</h2><p class="muted">听音选图答对 ${counts.listen} 词 · 认读选义答对 ${counts.read} 词 · 短语回忆答对 ${counts.phrase} 词</p><p class="notice">听过短语 ${phraseHeard} 词。以上为至少一次答对的词数，不代表长期掌握，也不代表会口头运用；拼写尚未测试。</p></div>`}

// One large picture stays on screen; candidate sounds never reveal the target automatically.
let recallChoice=null,recallHeard=false,recallBusy=false,promptHeard=false,promptBusy=false,promptFailed=false;
function resetRecall(){recallChoice=null;recallHeard=false;recallBusy=false;promptHeard=false;promptBusy=false;promptFailed=false}
function recallImageReady(){const card=document.getElementById('card');if(!card?.classList?.contains('recall-card'))return true;const images=[...card.querySelectorAll('.word-image')];return images.length>0&&images.every(image=>image.dataset.state==='loaded'||!!image.querySelector('[data-count-unit]'))}
function recallCanGrade(unknown=false){if(!['listening','sound','word'].includes(quizType())||!document.getElementById('card')?.classList?.contains('recall-card'))return true;if(quizType()==='listening')return recallImageReady()&&promptHeard&&!promptBusy;return recallImageReady()&&(unknown||!!recallChoice&&!recallBusy&&(quizType()==='word'||recallHeard))}
function updateRecallAvailability(){
 const confirm=document.getElementById('recall-confirm'),unknown=document.getElementById('recall-unknown');if(confirm)confirm.disabled=!recallCanGrade();if(unknown)unknown.disabled=quizType()==='listening'?!recallCanGrade(true):!recallImageReady();
 for(const button of document.querySelectorAll?.('#card .listen-picture-choice')||[])button.disabled=!recallCanGrade();
 const imageMissing=!!document.querySelector('#card .word-image[data-state="error"]');
 const label=document.getElementById('listen-prompt-status');if(label)label.textContent=promptBusy?'先听一听…':promptFailed?'声音没播出来，点喇叭重试':imageMissing?'图片没加载出来，可以重试':!promptHeard?'点喇叭，先听单词':recallImageReady()?'选出对应的图片':'图片正在准备…';
 const retry=document.getElementById('listen-image-retry');if(retry)retry.hidden=!imageMissing;
}
function pictureRecallChoices(w,taskKey){
 if(!w)return [];
 const key=taskKey||(!queue&&stream[index]?.key)||w[0];let seed=0;for(const c of key)seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
 const peers=words.filter(o=>o[0]!==w[0]&&details[o[0]]?.theme===details[w[0]]?.theme&&details[o[0]]?.pictureQuizSafe!==false);
 const pool=peers.length?peers:words.filter(o=>o[0]!==w[0]&&details[o[0]]?.pictureQuizSafe!==false);
 const foil=pool[seed%pool.length],choices=foil?[w,foil]:[w];return seed%2?choices.reverse():choices;
}
function answerPicture(id){if(!recallCanGrade())return;recallChoice=id;grade(id===current()[0])}
function playListeningPrompt(){
 if(!current()||answered)return;
 const id=current()[0],token=roundSerial+':'+index;promptHeard=false;promptBusy=true;promptFailed=false;updateRecallAvailability();
 const valid=()=>page==='feed'&&token===roundSerial+':'+index&&current()?.[0]===id&&!answered;
 playSpeech([{id,text:current()[1],lang:'en-GB',kind:'word'}],.85,{complete:()=>{if(valid()){promptBusy=false;promptHeard=true;updateRecallAvailability()}},error:()=>{if(valid()){promptBusy=false;promptHeard=false;promptFailed=true;updateRecallAvailability()}}});
 event('play_review_prompt');
}
function listeningRecallCard(w){
 const choices=pictureRecallChoices(w);
 return `${feedIntro('听音选图')}<article class="card quiz-card recall-card audio-picture-card" id="card"><div class="listen-card-heading"><button class="listen-prompt" onclick="speak()" aria-label="播放单词，再听一次">${icon('sound')}</button><div><h2>听单词，选图片</h2><p id="listen-prompt-status">${promptBusy?'先听一听…':promptHeard?'选出对应的图片':'点喇叭，先听单词'}</p></div></div><div class="listen-picture-grid" role="group" aria-label="选择对应的图片">${choices.map((o,i)=>`<button class="picture-option listen-picture-choice" aria-label="图片选项${i+1}" onclick="answerPicture('${o[0]}')" ${recallCanGrade()?'':'disabled'}>${wordImage(o,true)}</button>`).join('')}</div><button class="text-button" id="listen-image-retry" hidden onclick="retryListeningImages()">图片没显示？重新加载</button><button class="text-button" id="recall-unknown" onclick="grade(false,true)" ${recallCanGrade(true)?'':'disabled'}>还没记住，听听答案</button></article>${feedHint()}`
}
function retryListeningImages(){for(const holder of document.querySelectorAll('#card .word-image[data-state="error"]')){const img=holder.querySelector('img');if(img)retryImage({closest:()=>holder})}updateRecallAvailability()}

function chooseRecall(id){
 if(answered)return;recallChoice=id;recallHeard=quizType()==='word';recallBusy=quizType()==='sound';
 const w=words.find(w=>w[0]===id),token=roundSerial+':'+index;render();
 if(quizType()==='word')return;
 const valid=()=>page==='feed'&&token===roundSerial+':'+index&&recallChoice===id&&!answered;
 playSpeech([{id,text:w[1],lang:'en-GB',kind:'word',quizOption:true}],.85,{complete:()=>{if(valid()){recallHeard=true;recallBusy=false;render()}},error:()=>{if(valid()){recallHeard=false;recallBusy=false;render()}}});
 event('audition_option',{option:id})
}
function answerRecall(){if(recallCanGrade())grade(recallChoice===current()[0])}
function recallCard(w){
 const sound=quizType()==='sound',choices=Experience.choices(w,words);
 return `${feedIntro('回忆一下')}<article class="card quiz-card recall-card" id="card"><div class="art"><span class="tag">${stream[index]?.review?'复习老朋友':'回忆新朋友'}</span><button class="heart" aria-label="收藏" aria-pressed="${state.favorites.includes(w[0])}" onclick="favorite()">${icon('heart')}</button>${wordImage(w)}</div><div class="cardbody"><p class="recall-prompt">这张图用英语怎么说？</p><div class="recall-choices" role="group" aria-label="${sound?'试听声音后选择':'选择英文单词'}">${choices.map((o,i)=>`<button class="recall-choice ${recallChoice===o[0]?'selected':''}" aria-pressed="${recallChoice===o[0]}" onclick="chooseRecall('${o[0]}')">${sound?icon('sound')+'<span>声音 '+(i+1)+'</span>':Experience.escape(o[1])}</button>`).join('')}</div><button class="primary wide" id="recall-confirm" onclick="answerRecall()" ${recallCanGrade()?'':'disabled'}>${recallBusy?'声音播放中…':sound?'选这个声音':'选这个单词'}</button><button class="text-button wide" id="recall-unknown" onclick="grade(false,true)" ${recallImageReady()?'':'disabled'}>还没记住，听听答案</button></div></article>${feedHint()}`
}
function recallAnswerCard(w){
 const result=answerOK?'答对了！':'再听一次，记住这个词。';
 return `${feedIntro('揭晓答案')}<article class="card discovery-card recall-answer" id="card" style="--paper:${paperFor(w)}">
 <div class="art"><button class="heart" aria-label="收藏" aria-pressed="${state.favorites.includes(w[0])}" onclick="favorite()">${icon('heart')}</button>${wordImage(w)}</div>
 <div class="cardbody">${learningTools(w)}<p class="meaning">${Experience.escape(cleanMeaning(w))}</p>
 <p class="recall-result" role="status">${result}</p><div class="recall-answer-actions">
 <button class="primary recall-next" onclick="move()">${nextCardIndex(1)>=(queue||stream).length?'完成本轮':'继续'}</button>
 ${answerOK?`<button class="effort ${uncertain?'selected':''}" onclick="markUncertain()" aria-pressed="${uncertain}" aria-label="${uncertain?'取消提前复习':'有点难，早点再练'}">${uncertain?'已记下 · 撤销':'有点难'}</button>`:''}</div></div></article>${feedHint()}`;
}

function interruptRecall(){if(promptBusy){promptBusy=false;promptHeard=false;updateRecallAvailability()}if(!recallBusy)return;recallBusy=false;recallHeard=false;updateRecallAvailability();const button=document.getElementById('recall-confirm');if(button)button.textContent='重新试听声音'}
