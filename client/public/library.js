/* Picture atlas: browsing and listening never enrol a word or overwrite a study round. */
let libraryTopic='all',libraryStatus='all',libraryQuery='',libraryLimit=48;
const LIBRARY_TOPIC_NAMES={animals:'动物朋友',fruit:'水果时间',food:'美味食物',home:'我的小家',school:'上学啦',clothes:'穿搭时间',nature:'发现自然',actions:'动起来',play:'玩具世界',travel:'出发啦'};
function libraryWordStatus(w){const r=state.records[w[0]]||{};return r.excluded?'paused':r.known?'known':r.due&&r.due<=day()?'due':r.views||r.last?'seen':'new'}
function libraryItems(){const q=libraryQuery.trim().toLowerCase();return words.filter(w=>(libraryTopic==='all'||details[w[0]].theme===libraryTopic)&&(!q||w[1].toLowerCase().includes(q)||w[2].includes(q))&&(libraryStatus==='all'||libraryStatus==='saved'&&state.favorites.includes(w[0])||libraryStatus==='seen'&&!!(state.records[w[0]]?.views||state.records[w[0]]?.last)||libraryStatus!=='seen'&&libraryStatus===libraryWordStatus(w)))}
let libraryTopicOffset=0;
function updateLibraryTopicArrows(rail){
 const maxOffset=Math.max(0,rail.scrollWidth-rail.clientWidth);
 libraryTopicOffset=Math.min(maxOffset,Math.max(0,rail.scrollLeft));
 const row=rail.parentElement;
 row.querySelector('.library-topic-prev').disabled=libraryTopicOffset<=1;
 row.querySelector('.library-topic-next').disabled=libraryTopicOffset>=maxOffset-1;
}
function restoreLibraryTopicPosition(){
 const rail=document.querySelector('.library-topics');
 if(!rail)return;
 rail.scrollLeft=libraryTopicOffset;
 updateLibraryTopicArrows(rail);
}
window.addEventListener('resize',()=>{
 const rail=document.querySelector('.library-topics');
 if(rail)updateLibraryTopicArrows(rail);
});
function scrollLibraryTopics(direction){
 const rail=document.querySelector('.library-topics');
 const behavior=window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
 rail.scrollBy({left:direction*Math.max(92,rail.clientWidth*.7),behavior});
}
function filterLibrary(kind,value){
 if(kind==='topic')libraryTopic=value;
 if(kind==='status')libraryStatus=value;
 if(kind==='query')libraryQuery=value;
 libraryLimit=48;
 if(kind!=='query'){
  const filter=document.querySelectorAll(kind==='topic'?'.library-topics button':'.library-status button');
  for(const item of filter)item.setAttribute('aria-pressed',String(item.dataset.filter===value));
 }
 refreshLibraryResults();
}
function resetLibraryFilters(){
 libraryTopic=libraryStatus='all';libraryQuery='';libraryLimit=48;libraryTopicOffset=0;
 render();
}
function moreLibrary(){libraryLimit+=48;refreshLibraryResults()}
function refreshLibraryResults(){document.getElementById('library-results').innerHTML=libraryResults()}
function libraryResults(){
 const escape=Experience.escape,items=libraryItems();
 const labels={new:'未学习',seen:'看过',due:'待复习',known:'自报已会',paused:'暂不学习'};
 return `<p class="library-result-count" aria-live="polite">${items.length} 个词${items.length>libraryLimit?' · 先看看这 '+libraryLimit+' 个':''}</p>
 <div class="library-grid">${items.slice(0,libraryLimit).map(w=>{
  const status=libraryWordStatus(w),saved=state.favorites.includes(w[0]);
  return `<button class="library-card status-${status}" onclick="openLibraryWord('${w[0]}')" aria-label="查看 ${escape(w[1])}，${escape(cleanMeaning(w))}">
   <span class="library-art">${wordImage(w,true,true)}${saved?'<span class="library-saved" aria-label="已收藏">♥</span>':''}</span>
   <span class="library-word"><strong lang="en">${escape(w[1])}</strong><small>${escape(cleanMeaning(w))}</small><em>${labels[status]}</em></span>
  </button>`;
 }).join('')}</div>
 ${!items.length?'<div class="library-empty"><p>还没有找到这个词</p><button class="secondary" onclick="resetLibraryFilters()">看看全部单词</button></div>':''}
 ${items.length>libraryLimit?'<button class="secondary wide library-more" onclick="moreLibrary()">再看 48 个词</button>':''}`;
}
function renderLibrary(){
 const escape=Experience.escape,topics=[...new Set(words.map(w=>details[w[0]].theme))];
 const seen=words.filter(w=>state.records[w[0]]?.views||state.records[w[0]]?.last).length;
 const pending=words.filter(w=>libraryWordStatus(w)==='due').length;
 const themeButtons=[['all','全部主题'],...topics.map(id=>[id,details[words.find(w=>details[w[0]].theme===id)[0]].topicName||LIBRARY_TOPIC_NAMES[id]||id])];
 return `<div class="panel child-summary library-page"><div class="library-heading"><div><span class="library-eyebrow">我的单词图鉴</span><h1>一个词，一幅小世界</h1></div><span class="library-total">${words.length}<small>个词</small></span></div>
 <p class="library-intro">点开图片听一听。浏览图鉴不会打断今天的学习。</p>
 <label class="library-search-label" for="library-search">找单词<input id="library-search" type="search" placeholder="输入英文或中文" value="${escape(libraryQuery)}" oninput="filterLibrary('query',this.value)" autocomplete="off"></label>
 <div class="library-status" aria-label="按学习状态筛选">${[['all','全部',words.length],['seen','看过',seen],['due','待复习',pending],['saved','收藏',state.favorites.length]].map(([id,title,count])=>`<button data-filter="${id}" aria-pressed="${libraryStatus===id}" onclick="filterLibrary('status','${id}')">${title}<small>${count}</small></button>`).join('')}</div>
 <div class="library-topic-row">
  <button type="button" class="library-topic-arrow library-topic-prev" aria-label="向左查看主题" onclick="scrollLibraryTopics(-1)">‹</button>
  <div class="library-topics" aria-label="按主题筛选" role="group" onscroll="updateLibraryTopicArrows(this)">${themeButtons.map(([id,title])=>`<button data-filter="${id}" aria-pressed="${libraryTopic===id}" onclick="filterLibrary('topic','${id}')">${escape(title)}</button>`).join('')}</div>
  <button type="button" class="library-topic-arrow library-topic-next" aria-label="向右查看更多主题" onclick="scrollLibraryTopics(1)">›</button>
 </div>
 <div id="library-results">${libraryResults()}</div></div>`;
}
function openLibraryWord(id){
 const w=words.find(w=>w[0]===id);
 if(!w)return;
 stopSpeech();
 const d=details[id],escape=Experience.escape,dialog=document.getElementById('library-word-dialog');
 const saved=state.favorites.includes(id);
 dialog.innerHTML=`<button class="library-close" aria-label="关闭单词详情" onclick="this.closest('dialog').close()">×</button>
 <div class="library-word-detail">
 <div class="library-detail-art">${wordImage(w)}</div>
 <div class="library-detail-main"><div class="library-title-row"><div><h2 id="library-word-title" lang="en">${escape(w[1])}</h2>
 ${w[3]?`<p class="ipa">${escape(w[3])}</p>`:''}</div>
 <button class="primary library-word-audio" onclick="playLibraryAudio('${id}','word')" aria-label="听 ${escape(w[1])} 的发音">${icon('sound')}<span>听单词</span></button></div>
 <p class="meaning">${escape(cleanMeaning(w))}</p>
 <p class="dialog-notice" role="status" hidden></p>
 <div class="library-examples"><section class="library-example-block"><span class="library-example-label">短语</span>
 <button class="library-phrase" onclick="playLibraryAudio('${id}','phrase')" aria-label="听短语 ${escape(d.phrase.en)}"><span lang="en">${escape(d.phrase.en)}</span>${icon('sound')}</button>
 <p>${escape(d.phrase.zh)}</p></section>
 <section class="library-example-block"><span class="library-example-label">例句</span>
 <button class="library-phrase library-example" onclick="playLibraryAudio('${id}','sentence')" aria-label="听例句 ${escape(d.ex[0].en)}"><span lang="en">${escape(d.ex[0].en)}</span>${icon('sound')}</button>
 <p>${escape(d.ex[0].zh)}</p></section></div>
 <button class="secondary wide library-favorite" aria-pressed="${saved}" onclick="libraryFavorite('${id}',this)">${saved?'♥ 已收藏':'♡ 收藏这个词'}</button></div></div>`;
 if(!dialog.open)dialog.showModal();
 dialog.scrollTop=0;
 refreshArtworkEdges();
}
function libraryFavorite(id,button){
 const index=state.favorites.indexOf(id);
 const saved=index<0;
 if(saved)state.favorites.push(id);
 else state.favorites.splice(index,1);
 button.textContent=saved?'♥ 已收藏':'♡ 收藏这个词';
 button.setAttribute('aria-pressed',String(saved));
 save();render();
}
function playLibraryAudio(id,kind){
 const w=words.find(w=>w[0]===id);
 if(!w)return;
 stopSpeech();
 const notice=document.querySelector('#library-word-dialog .dialog-notice');
 if(notice)notice.hidden=true;
 const onError=()=>toast('声音暂时没播出来，请再点一次。');
 const text=kind==='phrase'?details[id].phrase.en:kind==='sentence'?details[id].ex[0].en:w[1],item={id,kind,text,lang:'en-US'};
 if(typeof PollyAudio!=='undefined'&&PollyAudio.play([item],.85,{error:onError}))return;
 if(window.speechSynthesis){
  const speech=new SpeechSynthesisUtterance(text);
  speech.lang='en-US';speech.rate=.85;
  speech.onerror=event=>{if(!['canceled','interrupted'].includes(event.error))onError()};
  speechSynthesis.speak(speech);
 }else onError();
}
