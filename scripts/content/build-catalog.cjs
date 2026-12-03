const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),read=f=>JSON.parse(fs.readFileSync(path.join(__dirname,f),'utf8'));
const words=read('base-200-words.json'),details=read('base-200-details.json'),groups=[];
let group;
for(const line of fs.readFileSync(path.join(__dirname,'expansion-400.txt'),'utf8').split(/\r?\n/)){
 if(!line.trim())continue;
 if(line.startsWith('# ')){const [id,name]=line.slice(2).split('|');group={id,name,words:[]};groups.push(group);continue}
 const [en,zh,phrase,phraseZh]=line.split('|');assert(group&&en&&zh&&phrase&&phraseZh,line);
 const id=en.toLowerCase();assert(!details[id],'Duplicate '+id);
 const theme=group.id,position=group.words.length;
 const verb=['actions2','actions3'].includes(theme),adjective=['opposites','feelings'].includes(theme)||theme==='colours'&&position<10;
 let example,translation;
 if(verb){example=`Let's ${phrase}.`;translation=`一起${phraseZh}吧。`;}
 else if(theme==='positions'){
  const special={far:['The kite is far away.','风筝在远远的地方。'],up:['Look up at the sky.','抬头看看天空。'],down:['Look down at your feet.','低头看看你的脚。'],left:['The ball is on the left.','球在左边。'],right:['The ball is on the right.','球在右边。']};
  [example,translation]=special[id]||[`The ball is ${phrase}.`,`球${phraseZh}。`];
 }else if(theme==='time'&&position>=15){
  const special={morning:['We read in the morning.','我们在早晨读书。'],afternoon:['We play in the afternoon.','我们在下午玩耍。'],evening:['We draw in the evening.','我们在晚上画画。'],night:['The stars shine at night.','星星在夜晚闪耀。'],today:['Today is sunny.','今天阳光灿烂。']};[example,translation]=special[id];
 }else if(['tennis','badminton','golf','hockey','chess'].includes(id)){example=`Let's ${phrase}.`;translation=`一起${phraseZh}吧。`;}
 else if(['breakfast','lunch','dinner','snack','meal'].includes(id)){example=`Let's have ${phrase}.`;translation=`一起来吃${phraseZh}吧。`;}
 else if(['medicine','vitamin','fever','headache','stomachache'].includes(id)){
  const special={medicine:['An adult gives me medicine.','大人给我用药。'],vitamin:['Fruit has vitamins.','水果含有维生素。'],fever:['Tell an adult if you have a fever.','发烧时要告诉大人。'],headache:['I tell an adult about my headache.','我头痛时会告诉大人。'],stomachache:['I tell an adult about my stomachache.','我肚子痛时会告诉大人。']};[example,translation]=special[id];
 }else {const patterns=[['Look at ','看看'],['Can you see ','你能看见'],['Here we can see ','这里我们能看见'],["Let's find ",'一起找找']];const [a,b]=patterns[position%patterns.length];example=a+phrase+(position%4===1?'?':'.');translation=b+phraseZh+(position%4===1?'吗？':'。');}
 const pos=theme==='positions'?(['in','on','under','behind','beside','between','above','below','near','inside','outside'].includes(id)?'prep. ':['up','down','far'].includes(id)?'adv. ':'n. '):theme==='time'&&position<15?'num. ':verb?'v. ':adjective?'adj. ':'n. ';
 words.push([id,en,pos+zh,'',0,13,31]);
 details[id]={id,theme,tile:position,sheet:'expand_'+theme,paper:'#fffaf4',tip:'先听发音，再看画面和短语。',phrase:{en:phrase,zh:phraseZh},ex:[{en:example,zh:translation}],contentTier:'primary',scene:phrase,topicName:group.name,pictureQuizSafe:!['family','feelings','actions2','health'].includes(theme)};
 if({eleven:11,twenty:20,hundred:100}[id])details[id].diagram={kind:'exact-quantity',count:{eleven:11,twenty:20,hundred:100}[id]};
 group.words.push({id,en,zh,phrase,phraseZh,example,exampleZh:translation});
}
assert.equal(words.length,600);assert.equal(groups.length,20);assert(groups.every(g=>g.words.length===20));
const out=path.join(root,'tmp/content600');fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'words.json'),JSON.stringify(words));fs.writeFileSync(path.join(out,'details.json'),JSON.stringify(details,null,2));fs.writeFileSync(path.join(out,'groups.json'),JSON.stringify(groups,null,2));
const jobs=[];for(const w of words)for(const [kind,text]of [['word',w[1]],['phrase',details[w[0]].phrase.en],['sentence',details[w[0]].ex[0].en]])jobs.push({id:w[0],kind,text,existingWord:kind==='word'&&words.indexOf(w)<200});
fs.writeFileSync(path.join(out,'speech-jobs.json'),JSON.stringify(jobs,null,2));console.log('Prepared',words.length,'words;',groups.length,'new illustration sheets;',jobs.length,'speech references. Existing 200 IDs preserved.');
