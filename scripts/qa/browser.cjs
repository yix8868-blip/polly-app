/* A real Chromium session with an isolated profile; never touches a family account. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),out=path.join(root,'tmp/qa');fs.mkdirSync(out,{recursive:true});
const chromePath=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'polly-quality-')),browser=spawn(chromePath,['--headless','--no-first-run','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{stdio:'ignore'});let launchError;browser.on('error',e=>launchError=e);
const html=JSON.parse(fs.readFileSync(path.join(root,'server/modules/polly/polly.page.ts'),'utf8').split(' = ')[1].trim().replace(/;$/,''));
const mime={'.html':'text/html','.js':'application/javascript','.json':'application/json','.css':'text/css','.webp':'image/webp','.png':'image/png','.mp3':'audio/mpeg','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://localhost'),p=url.pathname;try{let file;if(p==='/')return res.setHeader('Content-Type','text/html; charset=utf-8'),res.end(html);for(const dir of ['client/public','tmp/content600','../wordflow-kids/dist']){const candidate=path.resolve(root,dir,'.'+p);if(!candidate.startsWith(path.resolve(root,dir)+path.sep))continue;if(fs.existsSync(candidate)&&fs.statSync(candidate).isFile()){file=candidate;break}}if(!file)throw Error('not found');const data=fs.readFileSync(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(data)}catch{res.writeHead(404).end()}});
const pause=ms=>new Promise(r=>setTimeout(r,ms)),checks=[],issues=[];let ws;
async function main(){let port;for(let i=0;i<80&&!port;i++){if(launchError)throw launchError;try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]}catch{await pause(100)}}if(!port)throw Error('Chrome did not start');const tabs=await fetch(`http://127.0.0.1:${port}/json/list`).then(r=>r.json());ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((ok,fail)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',fail,{once:true})});let id=0;const pending=new Map(),errors=[];
ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const task=pending.get(m.id);pending.delete(m.id);m.error?task?.reject(Error(m.error.message)):task?.resolve(m.result)}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)});
const cdp=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}))});await cdp('Runtime.enable');await cdp('Page.enable');
const ev=async expression=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
const wait=async test=>{for(let i=0;i<100;i++){if(await ev(test))return;await pause(100)}throw Error('Timed out: '+test)};
const click=async selector=>{if(await ev(`!!document.querySelector(${JSON.stringify(selector)})?.classList.contains('gesture-alternative')`)){await ev(`document.querySelector(${JSON.stringify(selector)}).click()`);return}await wait(`!!document.querySelector(${JSON.stringify(selector)})`);await ev(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center'})`);const p=await ev(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...p});await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...p})};
const shot=async name=>{const result=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(result.data,'base64'))};
const expectedVersion=fs.readFileSync(path.join(root,'client/public/app.js'),'utf8').match(/APP_VERSION='([^']+)'/)[1];
const expectedWords=JSON.parse(fs.readFileSync(path.join(root,'client/public/words.json'))).length;
const url=process.argv.includes('--url')?process.argv[process.argv.indexOf('--url')+1]:`http://127.0.0.1:${server.address().port}/`;
for(const [width,height]of [[320,568],[390,844]]){await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await cdp('Page.navigate',{url});await wait(`!!document.querySelector('#card')`);assert.equal(await ev('page'), 'feed');await ev(`nav('home')`);await wait(`!!document.querySelector('.today-start button')`);assert.equal(await ev('words.length'),expectedWords,'The deployed catalogue must match the checked source');assert.equal(await ev('APP_VERSION'),expectedVersion,'The deployed version must match the checked source');const rect=await ev(`(()=>{const a=document.querySelector('.today-start button').getBoundingClientRect(),n=document.querySelector('#nav').getBoundingClientRect();return{top:a.top,bottom:a.bottom,nav:n.top}})()`);assert(rect.top>=0&&rect.bottom<rect.nav,'Study button must be above fold');await click('#nav button:nth-child(2)');await wait(`document.querySelectorAll('.library-card').length>0`);const grid=await ev(`(()=>{const list=[...document.querySelectorAll('.library-card')],a=list[0].getBoundingClientRect(),b=list[1].getBoundingClientRect();return{columns:getComputedStyle(document.querySelector('.library-grid')).gridTemplateColumns.split(' ').length,cardWidth:a.width,sameRow:Math.abs(a.top-b.top)<2,overflow:document.documentElement.scrollWidth>innerWidth,cards:list.length}})()`);assert.equal(grid.columns,2);assert(grid.sameRow);assert(grid.cardWidth<width*.55);assert(!grid.overflow,'Atlas must not overflow horizontally');assert(grid.cards<=48,'Do not mount 600 images at once');await wait(`Array.from(document.querySelectorAll('.library-art img')).slice(0,4).every(i=>i.complete&&i.naturalWidth>0)`);await shot('atlas-'+width);checks.push({name:'mobile-atlas-'+width,result:'pass',...grid});}
await wait(`!document.querySelector('.library-topic-next').disabled`);
await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
const topicTouch=await ev(`(()=>{const r=document.querySelector('.library-topics').getBoundingClientRect();return {x:Math.floor(r.right-23),y:Math.floor(r.top+r.height/2),id:1}})()`);
await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[topicTouch]});
for(const dx of [25,52,81,108])await cdp('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...topicTouch,x:topicTouch.x-dx}]});
await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
await wait(`document.querySelector('.library-topics').scrollLeft>30`);
await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});
await pause(320);
const topicStart=await ev(`document.querySelector('.library-topics').scrollLeft`);
await click('.library-topic-next');
await wait(`document.querySelector('.library-topics').scrollLeft>${topicStart+20}`);
await pause(320);
const topicPosition=await ev(`(()=>{const rail=window._topicRail=document.querySelector('.library-topics'),r=rail.getBoundingClientRect();const visible=[...rail.children].find(el=>{const b=el.getBoundingClientRect();return b.left>=r.left+1&&b.right<=r.right-1});return {left:rail.scrollLeft,id:visible.dataset.filter}})()`);
await click(`.library-topics button[data-filter="${topicPosition.id}"]`);
assert(await ev(`document.querySelector('.library-topics')===window._topicRail&&Math.abs(window._topicRail.scrollLeft-${topicPosition.left})<2`));
assert(await ev(`libraryTopic===${JSON.stringify(topicPosition.id)}&&libraryItems().every(w=>details[w[0]].theme===libraryTopic)`));
assert(await ev(`document.querySelector('.library-topics button[aria-pressed="true"]').dataset.filter===libraryTopic`));
await shot('atlas-topic-position-390');
await ev(`render();`);
assert(await ev(`Math.abs(document.querySelector('.library-topics').scrollLeft-${topicPosition.left})<2`));
await ev('resetLibraryFilters()');
await wait(`document.querySelector('.library-art img').naturalWidth>=420`);
assert(await ev(`getComputedStyle(document.querySelector('.library-art .single-art img')).maskImage==='none'`));
assert.match(await ev(`document.querySelector('.library-art img').getAttribute('src')`),/covers-v170\/cat/);
await click('.library-card');
await wait(`document.querySelector('#library-word-dialog img')?.naturalWidth>=600`);
assert(await ev(`getComputedStyle(document.querySelector('#library-word-dialog .single-art img')).maskImage==='none'`));
assert.equal(await ev(`document.querySelector('#library-word-dialog img').getAttribute('src')`),await ev(`transparentArtwork(POLLY_TILES.cat.cover)`));
await click('.library-close');
checks.push({name:'topic-rail-touch-arrows-and-selection-keep-position',result:'pass',...topicPosition});
checks.push({name:'library-thumbnail-and-full-size-cover',result:'pass'});
await click('#nav button:first-child');assert.equal(await ev(`!!document.querySelector('.review-start')`),false);
await click('.today-start button');await wait(`!!document.querySelector('#card')`);assert.equal(await ev(`!!document.querySelector('.previous-card')`),false);
await click('.next-card');const expected=await ev(`current()[0]`);await click('.feed-exit-button');await click('#feed-exit .primary');
assert.equal(await ev(`current()[0]`),expected);assert.equal(await ev(`document.querySelector('#feed-exit').open`),false);
await click('.feed-exit-button');await click('#feed-exit .secondary');await click('#nav button:nth-child(2)');
checks.push({name:'no-empty-review-or-previous-card-actions-and-cancel-exit-keeps-word',result:'pass'});
const before=await ev(`JSON.stringify({records:state.records,logs:state.logs,activeRound:state.activeRound})`);
await click('#library-search');await cdp('Input.insertText',{text:'penguin'});await wait(`document.querySelectorAll('.library-card').length===1`);await click('.library-card');await wait(`document.querySelector('#library-word-dialog')?.open`);assert.equal(await ev(`document.querySelector('.library-word-detail h2').textContent`),'penguin');await shot('penguin-detail');await click('.library-word-detail .primary');await wait(`Array.from(document.querySelectorAll('audio')).some(a=>!a.paused||a.currentTime>0)`);checks.push({name:'penguin-audio-playback',result:'pass',limitation:'Browser playback only; this does not prove pronunciation quality or iOS behaviour.'});await wait(`!!document.querySelector('.library-example-block .library-example')`);
await shot('library-word-detail-390');
assert(await ev(`(()=>{const d=document.querySelector('#library-word-dialog').getBoundingClientRect(),close=document.querySelector('.library-close').getBoundingClientRect();return close.right<=d.right&&close.top>=d.top&&close.width>=44&&close.height>=44})()`));
await cdp('Emulation.setDeviceMetricsOverride',{width:320,height:568,deviceScaleFactor:1,mobile:true});
await shot('library-word-detail-320');
assert(await ev(`(()=>{const d=document.querySelector('#library-word-dialog'),close=document.querySelector('.library-close').getBoundingClientRect();d.querySelector('.library-word-detail').scrollTop=9999;return d.scrollWidth<=d.clientWidth+1&&close.right<=innerWidth&&close.top>=0})()`));
await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
await click('.library-example');await wait(`Array.from(document.querySelectorAll('audio')).some(a=>!a.paused||a.currentTime>0)`);
await click('.library-favorite');assert.equal(await ev(`document.querySelector('.library-favorite').getAttribute('aria-pressed')`),'true');
await click('.library-favorite');assert.equal(await ev(`document.querySelector('.library-favorite').getAttribute('aria-pressed')`),'false');
await click('.library-close');assert.equal(await ev(`JSON.stringify({records:state.records,logs:state.logs,activeRound:state.activeRound})`),before,'Atlas browsing and playback must not alter learning or resume state');checks.push({name:'atlas-does-not-change-learning',result:'pass'});
await click('#nav button:first-child');await cdp('Page.reload');await wait(`!!document.querySelector('#card')`);assert.equal(await ev(`current()[0]`),expected);checks.push({name:'exit-reload-resume-after-atlas',result:'pass'});
await click('.feed-exit-button');await click('#feed-exit .secondary');await click('#nav button:nth-child(2)');
for(const [word,quantity]of [['eleven',11],['twenty',20],['hundred',100]]){await ev(`libraryQuery=${JSON.stringify(word)};libraryTopic='all';libraryStatus='all';render()`);await click('.library-card');await wait(`document.querySelector('#library-word-dialog')?.open`);assert.equal(await ev(`document.querySelectorAll('#library-word-dialog [data-count-unit]').length`),quantity);await shot('quantity-'+word);await click('.library-close');}checks.push({name:'exact-quantity-diagrams',result:'pass'});
// Separate study and review paths, with real controls and a disposable archive.
await ev(`stopSpeech();state=normalizeState({progressVersion:3,limit:5,dailyMinutes:5,autoSpeakDisabled:false,autoSpeak:true,records:Object.fromEntries(words.slice(0,12).map(w=>[w[0],{views:1,completedOn:day(-3),firstSeen:day(-3),last:day(-1),due:day(),correct:1,streak:1}])),logs:[],attempts:[]});page='home';queue=null;soundUnlocked=false;buildStream(false);render()`);
for(const [width,height]of [[320,568],[390,844]]){await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await shot('today-study-'+width);assert(await ev(`document.querySelector('.new-start').getBoundingClientRect().bottom<document.querySelector('#nav').getBoundingClientRect().top`));}
await click('.review-start');await wait(`!!document.querySelector('.recall-card')`);await wait(`recallImageReady()`);
assert(await ev(`Array.from(document.querySelectorAll('.recall-card .single-art img')).every(img=>getComputedStyle(img).maskImage==='none')`));
const firstReview=await ev(`({id:current()[0],key:stream[index].key,due:state.records[current()[0]].due})`);
assert(await ev(`Array.from(document.querySelectorAll('#card img')).some(img=>img.dataset.source===transparentArtwork(POLLY_TILES[current()[0]].reviewHd)&&Math.min(img.naturalWidth,img.naturalHeight)>=768)`));
assert.equal(await ev(`document.querySelectorAll('#card .word-image').length`),2);assert.equal(await ev(`document.querySelectorAll('.listen-picture-choice').length`),2);await wait('promptHeard&&!promptBusy');assert.equal(await ev('state.logs.length'),0);await click('.listen-prompt');assert.equal(await ev('promptBusy'),true);assert(await ev(`Array.from(document.querySelectorAll('.listen-picture-choice')).every(b=>b.disabled)`));await wait('promptHeard&&!promptBusy');assert.equal(await ev('state.logs.length'),0);checks.push({name:'english-audio-input-before-picture-answer',result:'pass'});
await click('.listen-prompt');assert(await ev('promptBusy'));await click('.auto-sound');assert.equal(await ev('promptBusy'),false);assert.equal(await ev('promptHeard'),false);await click('.listen-prompt');await wait('promptHeard&&!promptBusy');assert.equal(await ev('state.autoSpeak'),false);await click('.auto-sound');await wait('promptHeard&&!promptBusy');checks.push({name:'mute-interruption-and-manual-replay',result:'pass'});
for(const [width,height]of [[320,568],[390,844]]){await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await ev('fitCard()');const layout=await ev(`(()=>{const r=document.querySelector('#card .word-image').getBoundingClientRect(),c=[...document.querySelectorAll('.listen-picture-choice')].at(-1).getBoundingClientRect();return {width:r.width,height:r.height,confirmBottom:c.bottom,navTop:document.querySelector('.hint').getBoundingClientRect().top,overflow:document.documentElement.scrollWidth>innerWidth}})()`);assert(layout.width>=200&&layout.height>=100,'Review picture card must be readable');assert(layout.confirmBottom<=layout.navTop+2,'Review answer must fit on screen');assert(!layout.overflow);await shot('large-review-'+width);checks.push({name:'large-review-'+width,result:'pass',...layout});}
const advance=async()=>{await click(await ev('answered')?'.recall-next':'.next-card')};
const answer=async ok=>{
 const type=await ev('quizType()');
 if(type==='listening'){await wait('recallImageReady()');if(!await ev('promptHeard')&&!await ev('promptBusy'))await click('.listen-prompt');await wait('promptHeard&&!promptBusy');const id=await ev(`pictureRecallChoices(current()).find(w=>${ok?'w[0]===current()[0]':'w[0]!==current()[0]'})[0]`);await click(`.listen-picture-choice[onclick="answerPicture('${id}')"]`);
 }else if(['sound','word'].includes(type)){
  const id=await ev(`Experience.choices(current(),words).find(w=>${ok?'w[0]===current()[0]':'w[0]!==current()[0]'} )[0]`);
  await wait('recallImageReady()');await click(`.recall-choice[onclick="chooseRecall('${id}')"]`);
  if(type==='sound')await wait('recallHeard&&!recallBusy');
  await click('#recall-confirm');
 }else await click(`#card button[onclick="grade(${ok})"]`);
 await wait('answered');
};
await advance();assert.equal(await ev(`state.records[${JSON.stringify(firstReview.id)}].due`),firstReview.due);assert.equal(await ev(`state.attempts.some(a=>a.taskKey===${JSON.stringify(firstReview.key)})`),false);checks.push({name:'skip-remains-unanswered',result:'pass'});
await answer(false);const failed=await ev(`({id:current()[0],key:stream[index].key,due:state.records[current()[0]].due})`);assert((await ev(`document.querySelector('#card').textContent`)).includes(await ev('current()[1]')));await shot('review-answer');
await advance();for(let guard=0;guard<40;guard++){if(await ev(`!!stream[index]?.retry`))break;if(await ev(`mode==='quiz'&&!answered`))await answer(true);await advance()}
assert.equal(await ev('current()[0]'),failed.id);assert.equal(await ev('answered'),false);await answer(true);assert.equal(await ev(`state.logs.find(l=>l.id===${JSON.stringify(failed.id)}&&l.day===day()).ok`),false);assert.equal(await ev(`state.records[${JSON.stringify(failed.id)}].due`),failed.due);checks.push({name:'wrong-answer-delayed-retry-keeps-first-score',result:'pass'});
for(let guard=0;guard<50&&await ev('!!current()');guard++){if(await ev(`mode==='quiz'&&!answered`))await answer(true);await advance()}
assert(await ev('pendingRound().length>0'));await click('.session-end .primary');
for(let guard=0;guard<50&&await ev('!!current()');guard++){if(await ev(`mode==='quiz'&&!answered`))await answer(true);await advance()}
assert.equal(await ev('pendingRound().length'),0);
assert(await ev(`!!document.querySelector('.end-new')&&!!document.querySelector('.end-review')`));
assert.match(await ev(`document.querySelector('.end-due-note').textContent`),/到期词/);
for(const [width,height] of [[320,568],[390,844]]){await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});assert(await ev(`(()=>{const a=document.querySelector('.end-new').getBoundingClientRect(),b=document.querySelector('.end-review').getBoundingClientRect();return a.width>=240&&a.height>=44&&b.height>=44&&document.documentElement.scrollWidth<=innerWidth})()`));await shot('review-end-choices-'+width)}
await click('.end-review');assert.equal(await ev('studyKind'),'review');assert(await ev('!!current()'));
checks.push({name:'review-finished-offers-both-new-and-review',result:'pass'});
// Explicit new mode starts on a new word even with overdue reviews still waiting.
await click('.feed-exit-button');await click('#feed-exit .secondary');await click('.new-start');assert.equal(await ev('studyKind'),'new');assert.equal(await ev('mode'),'learn');assert.equal(await ev('stream.filter(e=>e.review).length'),0);assert.equal(await ev('current()[0]'),await ev('words[12][0]'));
await advance();await click('#card .heart');const newCheckpoint=await ev('({id:current()[0],key:stream[index].key,index})');await click('.feed-exit-button');await click('#feed-exit .secondary');await click('.review-start');assert.equal(await ev('studyKind'),'review');await click('.feed-exit-button');await click('#feed-exit .secondary');await cdp('Page.reload');await wait(`!!document.querySelector('#card')`);await ev(`nav('home')`);await wait(`!!document.querySelector('.new-start')`);await click('.new-start');assert.equal(await ev('current()[0]'),newCheckpoint.id);assert.equal(await ev('index'),newCheckpoint.index);assert.equal(await ev('stream[index].key'),newCheckpoint.key);assert(await ev(`state.favorites.includes(current()[0])`));checks.push({name:'independent-mode-cursors-reload-and-favorite',result:'pass'});
for(let guard=0;guard<50&&await ev('!!current()');guard++){if(await ev(`mode==='quiz'&&!answered`))await answer(true);await advance()}
assert.equal(await ev('pendingRound().length'),0);assert(await ev(`!!document.querySelector('.end-new')&&!!document.querySelector('.end-review')`));await shot('new-round-end');await click('.end-new');const nextIds=await ev('extraInfo.newIds');assert.equal(nextIds.length,5);assert.equal(await ev('mode'),'learn');
// Fifty fresh words remain available in one date; skips retain pending status.
const additional=[];
for(let round=0;round<10;round++){
 additional.push(...await ev('extraInfo.newIds'));
 for(let guard=0;guard<50&&await ev('!!current()');guard++)await advance();
 assert(await ev('pendingRound().length>0'));
 if(round<9){await ev(`nav('home')`);await click('.new-start')}
}
assert.equal(new Set(additional).size,50);checks.push({name:'fifty-new-words-without-daily-gate',result:'pass'});
// Parent reading preference changes quiz style while preserving the current queue.
await ev(`nav('home')`);await click('.new-start');await ev(`setPreference('readingMode','read')`);for(let guard=0;guard<10&&await ev(`mode!=='quiz'`);guard++)await advance();assert.equal(await ev('quizType()'),'listening');await answer(true);assert(await ev(`!!document.querySelector('.recall-answer')`));checks.push({name:'reading-mode-still-uses-english-audio-and-pictures',result:'pass'});
assert(await ev(`!document.querySelector('#card .more, #word-menu, .next-card')&&document.querySelectorAll('#card .recall-next').length===1&&document.querySelectorAll('#card .sound').length===1`));
const effortBefore=await ev(`({id:current()[0],key:stream[index].key,due:state.records[current()[0]].due,logs:state.logs.length,attempts:state.attempts.length})`);
await click('#card .effort');
assert(await ev(`document.querySelector('#card .effort').getAttribute('aria-pressed')==='true'&&state.records[current()[0]].due<=day(1)&&state.attempts.find(a=>a.taskKey===${JSON.stringify(effortBefore.key)}).uncertain`));
await click('#card .effort');
assert(await ev(`document.querySelector('#card .effort').getAttribute('aria-pressed')==='false'&&state.records[current()[0]].due===${JSON.stringify(effortBefore.due)}&&state.logs.length===${effortBefore.logs}&&state.attempts.length===${effortBefore.attempts}`));
await shot('quiz-result-single-continue');
checks.push({name:'quiz-results-single-continue-and-reversible-review-flag',result:'pass'});
// A failed/slow image must never become a wrong answer or an enabled answer button.
await cdp('Network.enable');await cdp('Network.setCacheDisabled',{cacheDisabled:true});await cdp('Network.setBypassServiceWorker',{bypass:true});
const blocked=[];let failNewRequests=false;
const intercept=e=>{const m=JSON.parse(e.data);if(m.method!=='Fetch.requestPaused')return;const requestId=m.params.requestId;if(failNewRequests)void cdp('Fetch.failRequest',{requestId,errorReason:'Failed'}).catch(()=>{});else blocked.push(requestId)};
ws.addEventListener('message',intercept);
await cdp('Fetch.enable',{patterns:[{urlPattern:'*restored-v170/*',requestStage:'Request'},{urlPattern:'*covers-v170/*',requestStage:'Request'}]});
await ev(`stopSpeech();state.autoSpeak=false;state.autoSpeakDisabled=true;state.records[words[550][0]]={views:1,completedOn:day(-2),firstSeen:day(-2),due:day()};state.readingMode='listen';queue=null;studyKind='review';extraRound=true;practiceRound=true;stream=[{word:words[550],kind:'quiz',review:true,key:'qa:image-failure'}];index=0;resetCard();spritePreload.clear();render()`);
await pause(150);assert.equal(await ev('recallImageReady()'),false,JSON.stringify(await ev(`({type:quizType(),mode,answered,html:document.querySelector('#card')?.outerHTML.slice(0,900),image:document.querySelector('#card img')?.src,state:document.querySelector('#card .word-image')?.dataset.state})`))+' blocked='+blocked.length);await click('.listen-prompt');await wait('promptHeard&&!promptBusy');assert.equal(await ev('recallImageReady()'),false);assert.equal(await ev(`document.querySelector('#recall-unknown').disabled`),true);const attemptsBeforeFailure=await ev('state.attempts.length');await click('#recall-unknown');assert.equal(await ev('state.attempts.length'),attemptsBeforeFailure);
failNewRequests=true;for(const id of blocked)await cdp('Fetch.failRequest',{requestId:id,errorReason:'Failed'});await wait(`Array.from(document.querySelectorAll('#card .word-image')).every(image=>['error','loaded'].includes(image.dataset.state))&&!!document.querySelector('#card .word-image[data-state="error"]')`);failNewRequests=false;await cdp('Fetch.disable');ws.removeEventListener('message',intercept);await shot('review-image-retry');await ev(`toast('学习进度已保存')`);assert.equal(await ev(`getComputedStyle(document.getElementById('toast')).pointerEvents`),'none');await click('#listen-image-retry');await wait('recallImageReady()');assert.equal(await ev(`document.querySelector('#recall-unknown').disabled`),false);assert.equal(await ev('state.attempts.length'),attemptsBeforeFailure);checks.push({name:'image-failure-no-score-and-retry',result:'pass'});
// Controlled mobile throughput: measure a new small image, then reuse its decoded node.
await cdp('Network.emulateNetworkConditions',{offline:false,latency:180,downloadThroughput:64*1024,uploadThroughput:32*1024,connectionType:'cellular3g'});
const loadingStarted=await ev(`performance.now()`);
await ev(`stream=[{word:words[551],kind:'quiz',review:true,key:'qa:slow-image'}];index=0;spritePreload.clear();resetCard();render()`);await wait('recallImageReady()');
const slowMs=Math.round(await ev('performance.now()')-loadingStarted);assert.equal(await ev('answered'),false);assert(await ev(`Array.from(document.querySelectorAll('.listen-picture-choice')).every(b=>b.disabled)`));
await ev(`window.__decodedImage=document.querySelector('#card .word-image img');render()`);assert(await ev(`window.__decodedImage===document.querySelector('#card .word-image img')`));await shot('review-slow-network');
checks.push({name:'controlled-slow-network-and-decoded-image-reuse',result:'pass',latencyMs:180,downloadKBps:64,imageReadyMs:slowMs,limitation:'A controlled browser measurement, not a guarantee for every household network.'});
await cdp('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
// Cancel leaves synthetic progress untouched. Confirm and reload start back at word one.
await ev(`nav('stats');setPreference('readingMode','read')`);
const previousCount=await ev('Object.keys(state.records).length');assert(previousCount>0);
await click('.restart-entry button');await wait(`document.querySelector('#restart-dialog').open`);
await shot('restart-confirmation');await click('#restart-cancel');
assert.equal(await ev('Object.keys(state.records).length'),previousCount);
await click('.restart-entry button');await click('.restart-confirm');await wait(`page==='home'`);
await cdp('Page.reload');await wait(`!!document.querySelector('#card')`);await ev(`nav('home')`);await wait(`!!document.querySelector('.new-start')`);
assert(await ev(`Object.keys(state.records).every(id=>!state.records[id].completedOn&&!state.records[id].last)&&!state.logs.length&&!state.attempts.length&&!state.favorites.length&&state.readingMode==='read'`));
const chooseParent=async(label,value)=>{
 await ev(`(()=>{const control=document.querySelector(${JSON.stringify(`select[aria-label="${label}"]`)});
  control.value=${JSON.stringify(String(value))};control.dispatchEvent(new Event('change',{bubbles:true}));})()`);
};
await click('.parent-entry');
await chooseParent('每日新词目标',20);
await chooseParent('每日建议时间',10);
assert.equal(await ev('state.dailyPlan.newIds.length'),16);
assert.match(await ev(`document.querySelector('#parent-setting-note').textContent`),/已学 0 个.*接下来建议 16 个.*目标 20 个/);
await chooseParent('每日建议时间',15);
assert.equal(await ev('state.dailyPlan.newIds.length'),20);
for(const [width,height] of [[320,568],[390,844],[667,375]]){
 await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
 const fit=await ev(`(()=>{const d=document.querySelector('#parent-dialog'),r=d.getBoundingClientRect();
  const x=document.querySelector('.parent-close').getBoundingClientRect(),f=document.querySelector('#install-button').getBoundingClientRect();
  const b=d.querySelector('.parent-dialog-body');return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,close:x.bottom,done:f.bottom,
   hasScroll:b.scrollHeight>b.clientHeight,selectSize:parseFloat(getComputedStyle(d.querySelector('select')).fontSize)};})()`);
 assert(fit.left>=8&&fit.right<=width-8&&fit.top>=8&&fit.bottom<=height+1,JSON.stringify(fit));
 assert(fit.close<height&&fit.done<=height&&fit.selectSize>=16);
 if(width===320){assert(fit.hasScroll);await shot('bright-parent-320')}
}
await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
checks.push({name:'compact-parent-sheet-with-pinned-controls-on-small-and-landscape-screens',result:'pass'});
const checksBoxes=`#parent-options input[type="checkbox"]`;
await ev(`(()=>{for(const c of document.querySelectorAll(${JSON.stringify(checksBoxes)})){
 c.checked=false;c.dispatchEvent(new Event('change',{bubbles:true}));
}})()`);
await chooseParent('阅读模式','listen');await chooseParent('自动播放内容','phrase');
await click('#parent-done');
await cdp('Page.reload');await wait(`!!document.querySelector('#card')`);await ev(`nav('home')`);await wait(`!!document.querySelector('.new-start')`);
assert(await ev(`state.limit===20&&state.dailyMinutes===15&&state.readingMode==='listen'&&state.audioMode==='phrase'&&!state.autoSpeak&&!state.showMeaning`));
assert.match(await ev(`document.querySelector('.today-recommendation').textContent`),/认识 20 个新词，学完有小测。今天没有到期复习。/);
await wait(`document.querySelector('.polly-avatar').naturalWidth>0`);
await shot('bright-today-390');
await click('.new-start');assert.equal(await ev('current()[0]'),await ev('words[0][0]'));
await wait(`document.querySelector('#card .word-image img')?.naturalWidth>=600`);
assert.match(await ev(`document.querySelector('#card .word-image img').getAttribute('src')`),/bright-v166\/cat/);
await shot('bright-cat-390');
checks.push({name:'bright-first-card-high-resolution-asset-and-Polly-home-avatar',result:'pass'});
assert(await ev(`!!document.querySelector('#card .meaning-toggle')&&!document.querySelector('#card .ipa')&&!document.querySelector('#card .meaning')`));
assert.equal(await ev(`document.querySelector('.auto-sound').textContent.trim()`),'开启声音');
checks.push({name:'restart-confirm-cancel-persistence-and-first-word',result:'pass'});
await click('.feed-exit-button');await click('#feed-exit .secondary');
await click('.parent-entry');await chooseParent('阅读模式','read');
await ev(`(()=>{for(const c of document.querySelectorAll(${JSON.stringify(checksBoxes)})){
 c.checked=true;c.dispatchEvent(new Event('change',{bubbles:true}));
}})()`);
await click('#parent-done');await click('.new-start');
assert(await ev(`!!document.querySelector('#card .ipa')&&!!document.querySelector('#card .meaning')`));
checks.push({name:'all-parent-settings-persist-and-apply-to-plan-cards-and-audio',result:'pass'});
// New cards must move on the first native touch from their text area, even on a short screen.
const newCardBox=()=>ev(`(()=>{const c=document.querySelector('#card'), b=c.querySelector('.cardbody').getBoundingClientRect();
 const r=c.getBoundingClientRect();return {width:r.width,height:r.height,top:r.top,bodyBottom:b.bottom,
 bottom:r.bottom,overflow:c.scrollHeight-c.clientHeight,scroll:c.scrollTop}})()`);
for(const [width,height] of [[320,568],[360,640],[390,844],[412,915],[667,375]]){
 await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
 await ev('fitCard()');
 const before=await newCardBox();
 assert(before.overflow<=1&&before.bodyBottom<=before.bottom+1,JSON.stringify({width,height,before}));
 assert(await ev(`(()=>{
  const footer=document.querySelector('.hint');
  return footer.getBoundingClientRect().height===0&&!footer.innerText.includes('上滑')&&!document.querySelector('.picture-cue')&&
   !!footer.querySelector('.next-card.gesture-alternative');
 })()`));
 const picture=await ev(`(()=>{const art=document.querySelector('#card .art'),img=art.querySelector('img');
  return {width:art.clientWidth,height:art.clientHeight,imageWidth:img.clientWidth,imageHeight:img.clientHeight,
   zoom:Number(getComputedStyle(img).getPropertyValue('--hero-zoom'))};})()`);
 assert(picture.width>=Math.min(width,480)-20);
 const visibleSize=Math.min(picture.width,picture.height);
 assert(Math.abs(picture.imageWidth-visibleSize)<2&&Math.abs(picture.imageHeight-visibleSize)<2,'Square illustration uses the largest area that fits without cropping: '+JSON.stringify({width,height,picture}));
 if(width===320||height===375)assert(picture.zoom>=1&&picture.zoom<=1.85,'Short screens must use bounded zoom');
 if(width===320){
  const beforeWord=await ev('current()[0]'), attempts=await ev('state.attempts.length');
  await ev(`window.__detailCard=document.querySelector('#card')`);
  await click('.discovery-card .phrase-play');await wait(`document.querySelector('#word-details').open`);
  const sheet=await ev(`document.querySelector('#word-details').getBoundingClientRect().bottom`);
  assert(Math.abs(sheet-height)<2);
  assert.equal(await ev(`document.querySelector('#word-details .word-details-english').textContent`),await ev(`phraseFor().en`));
  assert.equal(await ev(`document.querySelector('#detail-sentence .word-details-english').textContent`),await ev(`details[current()[0]].ex[0].en`));
  assert(await ev(`['detail-phrase-zh','detail-sentence-zh'].every(id=>!document.getElementById(id).hidden)`));
  assert(await ev(`document.querySelector('#detail-sentence button').getBoundingClientRect().bottom<visualViewport.height`));
  await click('#detail-sentence .word-details-actions button');
  assert.equal(await ev(`state.events.at(-1).type`),'play_sentence');
  await shot('new-word-phrase-and-example');
  await click('.word-details-close');
  assert.equal(await ev(`document.querySelector('#word-details').open`),false);
  assert.deepEqual(await newCardBox(),before);
  assert(await ev(`window.__detailCard===document.querySelector('#card')`));
  assert.equal(await ev('current()[0]'),beforeWord);
  assert.equal(await ev('state.attempts.length'),attempts);
 }
 await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 const touchSwipe=async(dy)=>{
  const start=await ev(`(()=>{const r=document.querySelector('.discovery-card .cardbody').getBoundingClientRect();
   return {x:Math.floor(r.left+25),y:Math.floor(r.top+Math.min(r.height-12,90)),id:1}})()`);
  await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]});
  for(const step of [0.25,0.5,0.75,1])await cdp('Input.dispatchTouchEvent',{
   type:'touchMove',touchPoints:[{...start,y:Math.round(start.y+dy*step)}]
  });
  await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 };
 await touchSwipe(-90);
 await wait(`index===1&&!swipeBusy`);
 assert.equal(await ev('current()[0]'),await ev('words[1][0]'));
 if(width===320)await wait(`state.records[words[1][0]].phraseHeard>0`);
 await touchSwipe(64);
 await wait(`index===0&&!swipeBusy`);
 await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});
 checks.push({name:'new-word-first-touch-swipe-'+width+'x'+height,result:'pass'});
}
await cdp('Emulation.setDeviceMetricsOverride',{width:412,height:915,deviceScaleFactor:1,mobile:true});
await ev(`state.records.bird={...state.records.bird,firstSeen:day(-1)};index=4;resetCard();render();fitCard()`);
await wait(`document.querySelector('#card .word-image img').naturalWidth>0`);
const pictureMetrics=()=>ev(`(()=>{const img=document.querySelector('#card .word-image img');
 return {source:img.getAttribute('src'),width:img.clientWidth,height:img.clientHeight,
  pixels:img.naturalWidth,drawnWidth:Math.min(img.clientWidth,img.clientHeight*img.naturalWidth/img.naturalHeight)};})()`);
const sharpBird=await pictureMetrics();
assert.match(sharpBird.source,/sharp-v168\/bird\.webp$/);
assert(sharpBird.pixels>=600&&sharpBird.drawnWidth>=380,'New word should fill the card with the high-resolution asset');
await shot('new-word-sharp-illustration-412');
checks.push({name:'new-word-high-resolution-illustration-on-wide-phone',result:'pass',...sharpBird});
await ev(`stream[index]={...stream[index],word:words[60]};resetCard();render();fitCard()`);
await wait(`document.querySelector('#card .word-image img').naturalWidth>0`);
const restoredPicture=await pictureMetrics();
assert.match(restoredPicture.source,/restored-v170/);
assert(restoredPicture.pixels>=768&&restoredPicture.drawnWidth>=380,'Restored original should fill wider cards at high resolution');
await shot('new-word-large-illustration-412');
checks.push({name:'new-word-full-width-illustration-on-wide-phone',result:'pass',...restoredPicture});
// Recreate the answer card reported on iPhone, then check the short-screen fit.
await ev(`stream[index]={...stream[index],word:words.find(w=>w[0]==='flower'),kind:'quiz'};
 resetCard();answered=true;answerOK=true;render();fitCard()`);
await wait(`(()=>{const img=document.querySelector('.recall-answer .word-image img');
 return img?.naturalWidth>0&&img.style.getPropertyValue('--hero-zoom');})()`);
const flowerFrame=()=>ev(`(()=>{
 const img=document.querySelector('.recall-answer .word-image img'), art=img.closest('.art');
 const [left,top,right,bottom]=transparentByUrl.get(img.dataset.source);
 const r=img.getBoundingClientRect(), a=art.getBoundingClientRect();
 const ratio=Math.min(r.width/img.naturalWidth,r.height/img.naturalHeight);
 const w=ratio*img.naturalWidth,h=ratio*img.naturalHeight;
 const x=r.left+(r.width-w)/2,y=r.top+(r.height-h)/2;
 const coverage=Math.max((right-left)*w/a.width,(bottom-top)*h/a.height);
 return {coverage,source:img.dataset.source,zoom:img.style.getPropertyValue('--hero-zoom'),box:[a.width,a.height],image:[r.width,r.height],safe:x+left*w>=a.left&&x+right*w<=a.right&&y+top*h>=a.top&&y+bottom*h<=a.bottom,
  nextVisible:document.querySelector('.recall-next').getBoundingClientRect().bottom<=visualViewport.height,
  paperFree:getComputedStyle(img).maskImage==='none'&&img.dataset.source.startsWith('assets/transparent-v179/')};
})()`);
await ev(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
const largeFlower=await flowerFrame();
assert(largeFlower.coverage>=.85&&largeFlower.safe&&largeFlower.nextVisible&&largeFlower.paperFree,JSON.stringify(largeFlower));
await shot('flower-answer-framed-412');
await cdp('Emulation.setDeviceMetricsOverride',{width:320,height:568,deviceScaleFactor:1,mobile:true});
await ev('fitCard()');
const smallFlower=await flowerFrame();
assert(smallFlower.coverage>=.85&&smallFlower.safe&&smallFlower.nextVisible,JSON.stringify(smallFlower));
await shot('flower-answer-framed-320');
checks.push({name:'flower-answer-soft-seam-and-safe-subject-framing',result:'pass',largeFlower,smallFlower});
await ev(`stream[index]={...stream[index],word:words.find(w=>w[0]==='swan'),kind:'learn'};
 resetCard();render();fitCard()`);
await wait(`document.querySelector('.discovery-card .art img')?.naturalWidth===1100&&
 document.querySelector('.discovery-card .art img').style.getPropertyValue('--hero-zoom')`);
const smallSwan=await ev(`(()=>{
 const img=document.querySelector('.discovery-card .art img'), art=img.closest('.art');
 const [left,top,right,bottom]=transparentByUrl.get(img.dataset.source);
 const r=img.getBoundingClientRect(), a=art.getBoundingClientRect();
 const ratio=Math.min(r.width/img.naturalWidth,r.height/img.naturalHeight);
 const w=ratio*img.naturalWidth,h=ratio*img.naturalHeight;
 const x=r.left+(r.width-w)/2,y=r.top+(r.height-h)/2;
 return {coverage:Math.max((right-left)*w/a.width,(bottom-top)*h/a.height),
  safe:x+left*w>=a.left&&x+right*w<=a.right&&y+top*h>=a.top&&y+bottom*h<=a.bottom};
})()`);
assert(smallSwan.coverage>=.85&&smallSwan.safe,JSON.stringify(smallSwan));
checks.push({name:'wide-artwork-fills-short-phone-safely',result:'pass',smallSwan});
await cdp('Emulation.setDeviceMetricsOverride',{width:412,height:915,deviceScaleFactor:1,mobile:true});
await ev(`stream[index]={...stream[index],kind:'learn'};resetCard();render();fitCard()`);
await ev(`stream[index]={...stream[index],word:words.find(w=>w[0]==='moon')};resetCard();render();fitCard()`);
await wait(`document.querySelector('#card .word-image img')?.naturalWidth>0`);
assert(await ev(`getComputedStyle(document.querySelector('#card .word-image img')).maskImage==='none'`));
await shot('new-word-moon-soft-edges');
checks.push({name:'new-word-transparent-artwork-without-css-mask',result:'pass'});
await ev(`stream[index]={...stream[index],word:words.find(w=>w[0]==='cloud')};resetCard();render();fitCard()`);
await wait(`document.querySelector('#card .word-image img')?.naturalWidth>0`);
assert(await ev(`(()=>{
 const img=document.querySelector('#card .word-image img');
 const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
 const context=canvas.getContext('2d');context.drawImage(img,0,0);
 const strip=context.getImageData(Math.round(img.naturalWidth*.055),0,1,img.naturalHeight).data;
 let transparent=0;for(let i=3;i<strip.length;i+=4)if(strip[i]===0)transparent++;
 return getComputedStyle(img).maskImage==='none'&&transparent>=img.naturalHeight*.95;
})()`),'Cloud divider must be transparent in the downloaded image itself');
assert(await ev(`POLLY_ART_EDGE_LINES['assets/restored-v170/cloud.webp'].some(line=>line[0]==='v'&&line[1]>.05&&line[1]<.06)`));
await shot('new-word-cloud-repaired-lines');
checks.push({name:'cloud-divider-removed-from-image-pixels',result:'pass'});
assert(await ev(`Object.entries(POLLY_ART_EDGE_LINES).every(([source,lines])=>{
 const style={removeProperty(){}},img={parentElement:{classList:{contains:()=>true}},dataset:{source},style,clientWidth:390,clientHeight:390,naturalWidth:768,naturalHeight:785};
 repairArtworkEdges(img);return (style.maskImage?.match(/linear-gradient/g)||[]).length===lines.length+2;
})`),'Every detected source must receive a repair for each detected line');
for(const id of ['tree','umbrella','smile']){
 await ev(`stream[index]={...stream[index],word:words.find(w=>w[0]===${JSON.stringify(id)})};resetCard();render();fitCard()`);
 await wait(`document.querySelector('#card .word-image[data-state="loaded"] img')?.naturalWidth>0`);
 assert(await ev(`document.querySelector('#card .word-image img').dataset.source.startsWith('assets/transparent-v179/')`));
 await ev(`document.querySelector('#card .word-image img').decode()`);
 await pause(150);
 await shot('new-word-repaired-'+id);
}
checks.push({name:'transparent-cutouts-for-previously-flagged-artwork',result:'pass',sources:await ev('Object.keys(POLLY_ART_EDGE_LINES).length')});
// Recreate the reported pairs with real artwork and the normal listening card.
await ev(`window.qaListeningOriginal=pictureRecallChoices`);
for(const [width,height] of [[320,568],[390,844],[412,915]]){
 await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
 for(const pair of [['robot','book'],['squirrel','deer'],['seal','hedgehog']]){
  await ev(`window.qaListeningWords=${JSON.stringify(pair)}.map(id=>words.find(w=>w[0]===id));
   pictureRecallChoices=()=>window.qaListeningWords;
   stream[index]={...stream[index],kind:'quiz',word:window.qaListeningWords[0]};
   resetCard();mode='quiz';render();fitCard()`);
  await wait(`document.querySelectorAll('.listen-picture-choice img').length===2&&
   [...document.querySelectorAll('.listen-picture-choice img')].every(img=>img.naturalWidth>0&&img.style.getPropertyValue('--hero-zoom'))`);
  const frames=await ev(`[...document.querySelectorAll('.listen-picture-choice img')].map(img=>{
   const [l,t,r,b]=transparentByUrl.get(img.dataset.source);
   const box=img.parentElement.getBoundingClientRect(),area=img.getBoundingClientRect();
   const ratio=Math.min(area.width/img.naturalWidth,area.height/img.naturalHeight);
   const w=img.naturalWidth*ratio,h=img.naturalHeight*ratio;
   const x=area.left+(area.width-w)/2,y=area.top+(area.height-h)/2;
   return {centerX:Math.abs(x+(l+r)*w/2-box.left-box.width/2),
    centerY:Math.abs(y+(t+b)*h/2-box.top-box.height/2),
    width:(r-l)*w/box.width,height:(b-t)*h/box.height,
    safe:x+l*w>=box.left&&x+r*w<=box.right&&y+t*h>=box.top&&y+b*h<=box.bottom};
  })`);
  assert(frames.every(f=>f.safe&&f.centerX<2&&f.centerY<2&&Math.max(f.width,f.height)>.80),JSON.stringify({width,pair,frames}));
  assert(await ev(`document.querySelector('#recall-unknown').getBoundingClientRect().bottom<=visualViewport.height`));
  await shot('listening-framed-'+pair[0]+'-'+width);
  checks.push({name:'listening-framed-'+pair.join('-')+'-'+width,result:'pass',frames});
 }
}
await ev(`pictureRecallChoices=window.qaListeningOriginal;delete window.qaListeningOriginal;delete window.qaListeningWords;
 stream[index]={...stream[index],kind:'learn'};resetCard();render();fitCard()`);
blocked.length=0;
ws.addEventListener('message',intercept);
await cdp('Fetch.enable',{patterns:[{urlPattern:'*transparent-v179/restored-v170/seal.webp?qa-slow-seal',requestStage:'Request'}]});
await ev(`window.qaArtFilesFor=artFilesFor;
 artFilesFor=(word,thumbnail)=>{const files=qaArtFilesFor(word,thumbnail);
 return word[0]==='seal'?{...files,source:files.source+'?qa-slow-seal'}:files};
 studyKind='new';spritePreload.clear();
 stream[index]={...stream[index],word:words.find(w=>w[0]==='seal'),kind:'learn'};resetCard();render(new Map());fitCard()`);
await wait(`document.querySelector('#card .artwork-preview')?.naturalWidth>0`);
assert(blocked.length,'The seal high-resolution request must still be pending');
for(const requestId of blocked)await cdp('Fetch.continueRequest',{requestId});
await cdp('Fetch.disable');
await wait(`document.querySelector('#card .word-image img')?.naturalWidth>=768&&!document.querySelector('#card .artwork-preview')`);
ws.removeEventListener('message',intercept);
await ev(`artFilesFor=window.qaArtFilesFor;delete window.qaArtFilesFor`);
checks.push({name:'slow-seal-shows-thumbnail-then-high-resolution',result:'pass'});
blocked.length=0;
ws.addEventListener('message',intercept);
await cdp('Fetch.enable',{patterns:[{urlPattern:'*sharp-v168/bird.webp',requestStage:'Request'}]});
await ev(`spritePreload.delete(transparentArtwork(POLLY_TILES.bird.hd));stream[index]={...stream[index],word:words[4]};resetCard();render()`);
for(let attempt=0;attempt<30&&!blocked.length;attempt++)await pause(50);
assert(blocked.length,'The browser must try the high-resolution asset first');
for(const id of blocked)await cdp('Fetch.failRequest',{requestId:id,errorReason:'Failed'});
await cdp('Fetch.disable');
ws.removeEventListener('message',intercept);
await wait(`document.querySelector('#card .word-image img').naturalWidth>=420&&document.querySelector('#card .word-image img').getAttribute('src')===transparentArtwork(POLLY_TILES.bird.thumb)`);
checks.push({name:'high-resolution-image-falls-back-if-unavailable',result:'pass'});
checks.push({name:'phrase-and-example-sheet-keeps-current-card-size-and-score',result:'pass'});
// Exercise the actual first-time journey, including a trusted start tap and a
// finger swipe. A fresh browser profile must not rely on previous audio unlocks.
await cdp('Page.navigate',{url:'about:blank'});
await pause(300);
await cdp('Storage.clearDataForOrigin',{origin:new URL(url).origin,storageTypes:'all'});
await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
await cdp('Page.navigate',{url});
await wait(`!!document.querySelector('#card')`);
await click('#card .picture-tap');
await wait(`current()?.[0]==='cat'&&state.records.cat?.wordHeard>0`);
await wait(`document.querySelector('#card .word-image img')?.naturalWidth>0`);
await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
const firstTouch=await ev(`(()=>{const r=document.querySelector('#card').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height*.72),id:1}})()`);
await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[firstTouch]});
for(const dy of [25,50,75,100])await cdp('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...firstTouch,y:firstTouch.y-dy}]});
await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
await wait(`current()?.[0]==='dog'&&!swipeBusy`);
await wait(`state.records.dog?.wordHeard>0`);
await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});
await cdp('Page.reload');
await wait(`typeof current==='function'&&current()?.[0]==='dog'`);
await click('#card .picture-tap');
await wait(`state.records.dog?.wordHeard>1`);
checks.push({name:'fresh-user-start-swipe-and-resume-audio',result:'pass',limitation:'Browser simulation; actual iPhone and Android audio needs device testing.'});
// A resumed card takes precedence even when a review becomes due; a fresh
// session without an unfinished checkpoint starts with that due review.
await ev(`state.records[words[5][0]]={views:1,completedOn:day(-2),firstSeen:day(-2),last:day(-1),due:day(),correct:1,streak:1};save();PollyProgress.flush()`);
await cdp('Page.reload');await wait(`typeof current==='function'&&current()?.[0]==='dog'`);
assert.equal(await ev('studyKind'),'new');
await click('.feed-exit-button');await wait(`document.querySelector('#feed-exit').open`);
assert.equal(await ev(`Array.from(document.querySelectorAll('.feed-menu-links button')).map(b=>b.textContent).join(' / ')`),'词库 / 我的收获 / 家长');
await click('#feed-exit .primary');
await ev(`nav('home');delete state.activeRound;state.studyRounds={};delete state.dailyPlan;save();PollyProgress.flush()`);
await cdp('Page.reload');await wait(`typeof studyKind!=='undefined'&&studyKind==='review'&&!!current()`);
assert.equal(await ev(`stream[index].review`),true);
checks.push({name:'immersive-resume-before-due-review-and-menu',result:'pass'});
await ev(`nav('home');state.activeRound={...state.studyRounds.review,date:day(-1),index:state.studyRounds.review.entries.length};state.studyRounds.review=state.activeRound;save();PollyProgress.flush()`);
await cdp('Page.reload');await wait(`!!document.querySelector('#card')&&!!current()`);
assert.equal(await ev(`studyKind`),'review');
assert.equal(await ev(`task()`),'quiz');
checks.push({name:'cross-day-skipped-questions-remain-available',result:'pass'});
// A finished round must reopen into a card, while keeping the stored progress.
await ev(`for(const e of stream)state.attempts.push({id:e.word[0],taskKey:e.key,day:day(),ok:true});index=stream.length;render();PollyProgress.flush()`);
const completedRecords=await ev(`Object.keys(state.records).length`);
await cdp('Page.reload');await wait(`!!document.querySelector('#card')&&!!current()`);
assert(await ev(`Object.keys(state.records).length` )>=completedRecords);
checks.push({name:'finished-round-reopens-directly-to-feed',result:'pass'});
// Switching back to new words from a completed review must resume, rather
// than replace, a separate unfinished new-word round.
await ev(`startStudy('new',true)`);await advance();
const savedNew=await ev(`({id:current()[0],index,key:stream[index].key})`);
await ev(`nav('home');startStudy('review',true)`);
for(let guard=0;guard<50&&await ev('!!current()');guard++){if(await ev(`mode==='quiz'&&!answered`))await answer(true);await advance()}
assert.equal(await ev('pendingRound().length'),0);
assert.match(await ev(`document.querySelector('.end-new').textContent`),/继续上次的新词/);
await click('.end-new');assert.equal(await ev('current()[0]'),savedNew.id);assert.equal(await ev('index'),savedNew.index);assert.equal(await ev('stream[index].key'),savedNew.key);
checks.push({name:'review-end-resumes-unfinished-new-round',result:'pass'});
await cdp('Page.navigate',{url:'about:blank'});
await cdp('Storage.clearDataForOrigin',{origin:new URL(url).origin,storageTypes:'all'});
assert.deepEqual(errors,[]);checks.push({name:'browser-javascript-errors',result:'pass'});console.log(JSON.stringify({url,checks},null,2));

}
server.listen(0,'127.0.0.1',()=>main().catch(e=>{issues.push({severity:'error',message:e.message});console.error(e.stack);process.exitCode=1}).finally(()=>{fs.writeFileSync(path.join(out,'browser.json'),JSON.stringify({checkedAt:new Date().toISOString(),checks,issues},null,2));ws?.close();browser.kill();server.close();browser.on('exit',()=>fs.rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:200},error=>{if(error)console.warn('Could not remove temporary browser profile:',error.message)}));}));
