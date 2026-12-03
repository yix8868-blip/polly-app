let pendingInstall=null;
function installed(){return window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true}
function updateInstallButton(){const b=document.getElementById('install-button');if(b)b.textContent=installed()?'分享应用':'添加到桌面'}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();pendingInstall=e;updateInstallButton()});
window.addEventListener('appinstalled',()=>{pendingInstall=null;updateInstallButton();document.getElementById('help')?.close()});
async function installApp(){
 if(pendingInstall&&!installed()){const event=pendingInstall;pendingInstall=null;try{await event.prompt();await event.userChoice;updateInstallButton();return}catch{updateInstallButton()}}
 const sharing=installed();
 const ua=navigator.userAgent,ios=/iPad|iPhone|iPod/.test(ua)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1,inApp=/MicroMessenger|QQ\/|FBAN|FBAV|Instagram|Bytedance|Douyin/i.test(ua);let steps;
 if(sharing)steps='复制链接，分享给想一起学单词的朋友。';
 else if(inApp)steps='当前是应用内置浏览器，通常无法直接安装。<ol><li>点击右上角「…」。</li><li>选择「在浏览器打开」'+(ios?'，使用 Safari':'，建议使用 Chrome')+'。</li><li>重新打开本页，按添加到桌面的说明操作。</li></ol>也可以复制下方链接到系统浏览器打开。';
 else if(ios)steps='iPhone / iPad 需要手动添加，网页按钮不能代替系统操作。<ol><li>用 Safari 打开本页。</li><li>点击浏览器的分享按钮（方框向上箭头；有些版本位于「…」菜单内）。</li><li>向下找「添加到主屏幕」。</li><li>如出现「作为网页 App 打开」，请开启，然后点击「添加」。</li></ol>找不到该选项时，请确认当前使用的是 Safari，而非聊天软件内置浏览器。';
 else if(/Android/i.test(ua))steps='当前浏览器尚未提供一键安装提示。<ol><li>点击浏览器右上角「⋮」菜单。</li><li>选择「安装应用」或「添加到主屏幕」。</li><li>按系统提示确认。</li></ol>如果菜单没有该选项，请用最新版 Chrome 打开本页后重试。';
 else steps='在支持的 Chrome / Edge 浏览器中，使用地址栏的安装图标或浏览器菜单中的「安装polly 单词」。也可以在手机 Safari 或 Chrome 中打开此链接，添加到主屏幕。';
 document.getElementById('install-title').textContent=sharing?'分享 Polly 单词':'添加到手机桌面';
 document.getElementById('install-steps').innerHTML=steps;document.getElementById('install-status').textContent='';const dialog=document.getElementById('help');if(!dialog.open)dialog.showModal();
}
async function copyInstallLink(){const url=new URL('./',document.baseURI).href;try{await navigator.clipboard.writeText(url);document.getElementById('install-status').textContent='链接已复制，分享给朋友后会使用各自手机的进度。'}catch{const box=document.getElementById('install-status');box.textContent='请长按复制：'+url;box.style.userSelect='text'}}
document.addEventListener('DOMContentLoaded',updateInstallButton);
