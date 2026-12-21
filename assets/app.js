(() => {
'use strict';
const $=id=>document.getElementById(id);
const video=$('sourcePlayer'),canvas=$('screen'),stage=$('stage');
const reduced=!!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const defaults={stretch:1,blur:0,exposure:0,contrast:1,saturation:1,warmth:0,reduceMotion:reduced,lightweight:false};
const fields={
 stretch:['frameSliders','Растяг по горизонтали',.65,1.55,.01,v=>Math.round(v*100)+' %'],
 blur:['frameSliders','Шлейф движения',0,.85,.01,v=>Math.round(v*100)+' %'],
 exposure:['colorSliders','Экспозиция',-2,2,.05,v=>(v>0?'+':'')+v.toFixed(2)+' EV'],
 contrast:['colorSliders','Контраст',0,2,.01,v=>Math.round(v*100)+' %'],
 saturation:['colorSliders','Насыщенность',0,2,.01,v=>Math.round(v*100)+' %'],
 warmth:['colorSliders','Теплее / холоднее',-1,1,.01,v=>(v>0?'+':'')+Math.round(v*100)],
 scale:['layoutSliders','Размер кнопок',.18,2,.01,v=>Math.round(v*100)+' %'],
 opacity:['layoutSliders','Непрозрачность кнопок',.15,1,.01,v=>Math.round(v*100)+' %']
};
const settings={...defaults}; let ctl=null,engine=null,editing=false,clean=false,demoPlaying=!reduced,blob=null,cleanTimer=0,pausedDemoTime=0,sourceReady=false;
try{const stored=JSON.parse(localStorage.getItem('hb-studio-picture-v1')||'{}');
 for(const k of Object.keys(defaults)){const n=stored[k];if(typeof defaults[k]==='boolean'){if(typeof n==='boolean')settings[k]=n;}
 else if(typeof n==='number'&&Number.isFinite(n)){const f=fields[k];settings[k]=Math.min(f[3],Math.max(f[2],n));}}}catch(_){}
const save=()=>{try{localStorage.setItem('hb-studio-picture-v1',JSON.stringify(settings));}catch(_){}};
const status=text=>{$('status').textContent=text;};
function syncSlider(k,v){const el=$(k);if(!el)return;el.value=String(v);const txt=fields[k][5](Number(el.value));$(k+'Out').textContent=txt;el.setAttribute('aria-valuetext',txt);}
function requestSingleFrame(){if(!engine)return;if(!blob&&!demoPlaying&&typeof engine.draw==='function')engine.draw(pausedDemoTime||performance.now());}
function apply(){
 if(engine)engine.set({stretch:settings.stretch,blur:settings.reduceMotion?0:settings.blur,exposure:settings.exposure,contrast:settings.contrast,saturation:settings.saturation,warmth:settings.warmth,lightweight:settings.lightweight});
 for(const k of ['stretch','blur','exposure','contrast','saturation','warmth'])syncSlider(k,settings[k]);
 $('blur').disabled=settings.reduceMotion;$('reduceMotion').checked=settings.reduceMotion;$('lightweight').checked=settings.lightweight;
 requestSingleFrame();
}
for(const [id,[container,label,min,max,step]] of Object.entries(fields)){
 const row=document.createElement('div'),lab=document.createElement('label'),out=document.createElement('output'),input=document.createElement('input');
 row.className='slider';lab.htmlFor=id;lab.textContent=label;out.id=id+'Out';out.setAttribute('for',id);input.type='range';input.id=id;input.min=min;input.max=max;input.step=step;
 row.append(lab,out,input);$(container).append(row);
 input.addEventListener('input',()=>{const n=Number(input.value);if(id==='scale'||id==='opacity'){if(ctl){if(id==='scale')ctl.setScale(n);else ctl.setOpacity(n);} syncSlider(id,n);}
 else{settings[id]=n;apply();save();}});
}
function time(s){if(!Number.isFinite(s))return '0:00';s=Math.floor(Math.max(0,s));return Math.floor(s/60)+':'+('0'+(s%60)).slice(-2);}
function transport(){
 const isFile=!!blob, running=isFile?!video.paused:demoPlaying;
 $('play').textContent=running?'Пауза':'Старт';$('play').setAttribute('aria-label',running?'Приостановить':'Воспроизвести');
 const d=video.duration,valid=isFile&&Number.isFinite(d)&&d>0;
 $('seek').disabled=!valid;if(valid)$('seek').value=Math.round(video.currentTime/d*1000);else $('seek').value=0;
 $('time').textContent=isFile?time(video.currentTime)+' / '+time(d):'Демо';$('restart').disabled=isFile?!valid:!engine;
 $('sourceTag').textContent=isFile?'ЛОКАЛЬНОЕ ВИДЕО':'ДЕМОРЕЖИМ';$('demo').hidden=!isFile;
}
function play(){
 if(blob){if(!sourceReady){status('Дождитесь открытия файла.');return;}
 if(video.paused){if(video.ended)video.currentTime=0;video.play().catch(()=>status('Не удалось воспроизвести дорожку. Попробуйте видео в формате MP4 (H.264).'));}
 else video.pause();}
 else if(engine){demoPlaying=!demoPlaying;if(demoPlaying)engine.start();else {pausedDemoTime=performance.now();engine.stop();}}
 transport();
}
function restart(){if(blob&&sourceReady&&Number.isFinite(video.duration)){video.currentTime=0;if(engine)engine.resetHistory();transport();}else if(!blob&&engine){engine.restartDemo();}}
function edit(on){editing=!!on;if(ctl)ctl.setEditing(editing);$('editControls').setAttribute('aria-pressed',String(editing));$('editControls').textContent=editing?'Готово · сохранить раскладку':'Редактировать раскладку';}
function showCleanControls(){document.body.classList.remove('quiet');clearTimeout(cleanTimer);if(clean)cleanTimer=setTimeout(()=>{if(clean&&document.activeElement!==$('exitClean'))document.body.classList.add('quiet');},2600);}
function setClean(on){clean=!!on;if(clean&&editing)edit(false);document.body.classList.toggle('clean',clean);$('exitClean').hidden=!clean;showCleanControls();
 if(!clean)$('clean').focus();queueResize();}
$('clean').onclick=()=>setClean(true);$('exitClean').onclick=()=>setClean(false);
stage.addEventListener('pointerdown',()=>{if(clean)showCleanControls();});
$('openFile').onclick=()=>$('pickFile').click();$('play').onclick=play;$('restart').onclick=restart;
$('seek').addEventListener('input',()=>{if(blob&&Number.isFinite(video.duration)){video.currentTime=Number($('seek').value)/1000*video.duration;if(engine)engine.resetHistory();}});
$('editControls').onclick=()=>edit(!editing);
function setTab(key){for(const btn of document.querySelectorAll('[data-pane]')){const selected=btn.dataset.pane===key;btn.setAttribute('aria-pressed',String(selected));$(btn.dataset.pane).hidden=!selected;}if(editing&&key!=='controls')edit(false);}
for(const btn of document.querySelectorAll('[data-pane]'))btn.onclick=()=>setTab(btn.dataset.pane);
for(const k of ['reduceMotion','lightweight'])$(k).onchange=()=>{settings[k]=$(k).checked;if(engine)engine.resetHistory();apply();save();};
function resetThese(keys){for(const k of keys)settings[k]=defaults[k];if(engine)engine.resetHistory();apply();save();status('Настройки раздела сброшены.');}
$('resetFrame').onclick=()=>resetThese(['stretch','blur','reduceMotion','lightweight']);$('resetColor').onclick=()=>resetThese(['exposure','contrast','saturation','warmth']);
function updateLayout(e){let s=e&&e.detail||ctl&&ctl.getState&&ctl.getState()||{};syncSlider('scale',Number.isFinite(s.scale)?s.scale:1);syncSlider('opacity',Number.isFinite(s.opacity)?s.opacity:.9);}
$('resetControls').onclick=()=>{if(ctl)ctl.reset();updateLayout();status('Кнопки возвращены на исходные места.');};
$('controlLayer').addEventListener('hbcontrolschange',updateLayout);
function forgetClip(){const old=blob;blob=null;sourceReady=false;video.pause();video.removeAttribute('src');video.load();if(old)URL.revokeObjectURL(old);if(engine)engine.resetHistory();}
$('demo').onclick=()=>{forgetClip();$('filename').textContent='Демонстрационная сцена';status('Включена демонстрационная сцена.');if(engine){if(demoPlaying)engine.start();else{engine.stop();requestSingleFrame();}}transport();};
$('pickFile').addEventListener('change',ev=>{const file=ev.target.files&&ev.target.files[0];ev.target.value='';if(!file)return;
 forgetClip();try {blob=URL.createObjectURL(file);video.src=blob;video.load();if(engine)engine.start();$('filename').textContent=file.name||'Локальное видео';status('Открываю видео…');transport();}catch(_){status('Не удалось открыть файл.');}});
video.addEventListener('loadedmetadata',()=>{if(!blob)return;sourceReady=true;transport();status('Видео открыто. Нажмите «Старт».');});
video.addEventListener('error',()=>{if(blob){sourceReady=false;status('Видео не удалось прочитать. Откройте другой файл, например MP4 (H.264).');transport();}});
for(const type of ['durationchange','timeupdate','play','pause','ended'])video.addEventListener(type,transport);
video.addEventListener('seeked',()=>{if(engine)engine.resetHistory();transport();});
function handleBack(){if(clean){setClean(false);return true;}if(editing){edit(false);return true;}if($('frame').hidden){setTab('frame');return true;}return false;}
window.addEventListener('hb:back',e=>{if(handleBack())e.preventDefault();});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&handleBack()){e.preventDefault();return;}if(e.code==='Space'&&!/^(INPUT|BUTTON|VIDEO|SELECT|TEXTAREA)$/.test(e.target.tagName)){e.preventDefault();play();}});
let resizeFrame=0;function queueResize(){if(resizeFrame)return;resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;const r=canvas.getBoundingClientRect();if(r.width<1||r.height<1)return;const scale=Math.min(2,window.devicePixelRatio||1,1280/Math.max(r.width,r.height));const w=Math.max(1,Math.round(r.width*scale)),h=Math.max(1,Math.round(r.height*scale));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;if(engine){engine.resetHistory();requestSingleFrame();}}});}
window.addEventListener('resize',queueResize);if(window.ResizeObserver)new ResizeObserver(queueResize).observe(canvas);
try{engine=new window.HBRenderer(canvas,video);if(demoPlaying)engine.start();else{pausedDemoTime=performance.now();engine.stop();requestSingleFrame();}}
catch(_){status('Предпросмотр не запустился. Проверьте обновление Android System WebView.');}
try{ctl=new window.HBControls($('controlLayer'),{onPlay:play,onRestart:restart,onTogglePanels:()=>setClean(!clean)});}
catch(_){$('editControls').disabled=true;$('scale').disabled=true;$('opacity').disabled=true;$('resetControls').disabled=true;}
apply();updateLayout();transport();queueResize();
})();
