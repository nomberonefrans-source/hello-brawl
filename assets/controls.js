/* Hello Brawl Studio | Editable controls for the local player only. */
(function (win, doc) {
  'use strict';
  const IDS = ['play', 'restart', 'panels'];
  const SPEC = {
    play:    { name:'Воспроизвести / пауза', short:'Пуск',  icon:'M8 5v14l11-7z', fill:true, x:.11, y:.85 },
    restart: { name:'В начало', short:'В начало', icon:'M4 10a8 8 0 1 1 1 7M4 4v6h6', x:.25, y:.85 },
    panels:  { name:'Скрыть / показать настройки', short:'Настройки', icon:'M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4', x:.89, y:.85 }
  };
  const STORE = 'hello-brawl:manual-controls:v1';
  const clamp = (v, lo, hi, fallback) => typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
  const clone = v => JSON.parse(JSON.stringify(v));
  const defaults = () => ({v:1,scale:1,opacity:.9,buttons:Object.fromEntries(IDS.map(id=>[id,{x:SPEC[id].x,y:SPEC[id].y,scale:1}]))});
  function read() {
    const out=defaults();
    try {
      const from=JSON.parse(win.localStorage.getItem(STORE));
      if(!from || from.v!==1) return out;
      out.scale=clamp(from.scale,.18,2,1); out.opacity=clamp(from.opacity,.15,1,.9);
      IDS.forEach(id=>{
        const r=from.buttons && from.buttons[id], b=out.buttons[id];
        if(r && typeof r==='object') {
          b.x=clamp(r.x,0,1,b.x); b.y=clamp(r.y,0,1,b.y); b.scale=clamp(r.scale,.2,2.5,1);
        }
      });
    } catch(_) {}
    return out;
  }
  function add(tag, parent, css, text) {
    const el=doc.createElement(tag);
    if (css) Object.assign(el.style,css);
    if (text!=null) el.textContent=text;
    parent.appendChild(el);
    return el;
  }
  function icon(el,id) {
    const ns='http://www.w3.org/2000/svg',svg=doc.createElementNS(ns,'svg'),p=doc.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true'); svg.setAttribute('focusable','false');
    Object.assign(svg.style,{width:'55%',height:'55%',pointerEvents:'none',display:'block'});
    p.setAttribute('d',SPEC[id].icon);p.setAttribute('fill',SPEC[id].fill?'currentColor':'none');
    p.setAttribute('stroke',SPEC[id].fill?'none':'currentColor');p.setAttribute('stroke-linejoin','round');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-width','1.85');
    svg.appendChild(p);el.appendChild(svg);
  }
  class HBControls {
    constructor(host, options) {
      if(!host || host.nodeType!==1) throw new TypeError('HBControls: overlay element required');
      this.host=host; this.callbacks=options || {}; this.state=read(); this.selectedId='play'; this.editing=false; this.drag=null; this.buttons={};
      if(win.getComputedStyle(host).position==='static') host.style.position='relative';
      this.layer=add('div',host,{position:'absolute',left:'max(6px, env(safe-area-inset-left, 0px))',right:'max(6px, env(safe-area-inset-right, 0px))',top:'max(6px, env(safe-area-inset-top, 0px))',bottom:'max(6px, env(safe-area-inset-bottom, 0px))',pointerEvents:'none',overflow:'hidden',userSelect:'none',webkitUserSelect:'none'});
      this.layer.setAttribute('role','group');this.layer.setAttribute('aria-label','Ручные кнопки плеера');this.layer.dataset.hb='manual-controls';
      IDS.forEach(id=>{
        const b=add('button',this.layer,{position:'absolute',boxSizing:'border-box',borderRadius:'50%',padding:'0',minWidth:'0',minHeight:'0',margin:'0',lineHeight:'1',display:'grid',placeItems:'center',appearance:'none',WebkitAppearance:'none',color:'#f8fbff',background:'rgba(16,23,32,.85)',border:'1px solid rgba(229,239,255,.70)',boxShadow:'0 1px 4px #101a2280',pointerEvents:'auto',touchAction:'none',cursor:'pointer'});
        b.type='button';b.dataset.hbControl=id;b.setAttribute('aria-label',SPEC[id].name); b.title=SPEC[id].name; icon(b,id);this.buttons[id]=b;
        b.addEventListener('click',e=>{
          e.stopPropagation();
          if(this.editing || (this.blockNext && this.blockNext===b && e.detail!==0)){
            e.preventDefault();this.blockNext=null; return;
          }
          const cb=this.callbacks[{play:'onPlay',restart:'onRestart',panels:'onTogglePanels'}[id]];
          if(typeof cb==='function') cb();
        });
        b.addEventListener('pointerdown',e=>this.down(e,id)); b.addEventListener('pointermove',e=>this.move(e));
        b.addEventListener('pointerup',e=>this.up(e));b.addEventListener('pointercancel',e=>this.up(e));b.addEventListener('lostpointercapture',e=>this.up(e));
        b.addEventListener('keydown',e=>this.key(e,id));
      });
      this.tools=add('div',this.layer,{position:'absolute',display:'none',alignItems:'center',gap:'3px',left:'50%',top:'2px',transform:'translateX(-50%)',maxWidth:'100%',height:'30px',background:'#151f2af2',border:'1px solid #698396',borderRadius:'6px',pointerEvents:'auto',font:'600 11px system-ui,sans-serif',color:'#f7fcff',zIndex:'4',whiteSpace:'nowrap',boxSizing:'border-box'});
      this.tools.setAttribute('role','group');this.tools.setAttribute('aria-label','Размер выбранной кнопки');
      const tool=(label,txt,act)=>{
        const btn=add('button',this.tools,{padding:'0 8px',minWidth:'28px',minHeight:'26px',height:'26px',lineHeight:'1',border:'none',borderRadius:'4px',background:'#233744',color:'#ecf8ff',font:'bold 15px system-ui',cursor:'pointer'},txt);
        btn.type='button';btn.setAttribute('aria-label',label);btn.title=label;
        btn.addEventListener('click',e=>{e.stopPropagation();act();});return btn;
      };
      this.stepDown=tool('Уменьшить выбранную кнопку','−',()=>this.stepScale(-1));
      this.tag=add('span',this.tools,{textAlign:'center',padding:'0 2px'});
      this.stepUp=tool('Увеличить выбранную кнопку','+',()=>this.stepScale(1));
      // Cycle selection if a tiny/overlapping control is difficult to pick by touch.
      tool('Следующая кнопка','›',()=>this.select(IDS[(IDS.indexOf(this.selectedId)+1)%IDS.length]));
      this.onResize=()=>this.layout();win.addEventListener('resize',this.onResize);
      if(typeof win.ResizeObserver==='function'){this.ro=new win.ResizeObserver(this.onResize);this.ro.observe(this.layer);}
      this.layout();
    }
    select(id){
      if(!IDS.includes(id))return;this.selectedId=id;this.layout();this.notify();
    }
    size(id,w,h){
      const raw=44*this.state.scale*this.state.buttons[id].scale;
      return Math.max(1, Math.min(Math.max(7,Math.round(raw)),Math.max(1,Math.floor(Math.min(w,h)*.45))));
    }
    layout(){
      const w=this.layer.clientWidth,h=this.layer.clientHeight;
      IDS.forEach(id=>{
        const b=this.buttons[id],r=this.state.buttons[id],sz=this.size(id,w,h),selected=this.editing && id===this.selectedId;
        const l=Math.round(r.x*Math.max(0,w-sz)),t=Math.round(r.y*Math.max(0,h-sz));
        Object.assign(b.style,{width:sz+'px',height:sz+'px',left:l+'px',top:t+'px',opacity:String(this.editing?Math.max(.78,this.state.opacity):this.state.opacity),borderColor:selected?'#9affd4':'rgba(229,239,255,.70)',boxShadow:selected?'inset 0 0 0 1px #9affd4':'0 1px 4px #101a2280',zIndex:selected?'3':'1',cursor:this.editing?'move':'pointer'});
        b.setAttribute('aria-label',this.editing?'Настроить: '+SPEC[id].short:SPEC[id].name);
        if(this.editing)b.setAttribute('aria-pressed',String(selected));else b.removeAttribute('aria-pressed');
      });
      if(this.tools){this.tools.style.display=this.editing?'flex':'none';this.tag.textContent=SPEC[this.selectedId].short+' '+ Math.round(this.state.buttons[this.selectedId].scale*100)+'%';}
    }
    notify(){
      this.host.dispatchEvent(new CustomEvent('hbcontrolschange',{bubbles:true,detail:this.getState()}));
    }
    save(){try{win.localStorage.setItem(STORE,JSON.stringify(this.state));}catch(_){}}
    commit(){this.layout();this.save();this.notify();}
    getState(){return Object.assign(clone(this.state),{editing:this.editing,selectedId:this.selectedId});}
    setEditing(on){
      const next=!!on;if(next===this.editing)return;
      if(this.drag)this.up({pointerId:this.drag.pointerId});
      this.editing=next;this.layout();this.notify();
    }
    setScale(v){this.state.scale=clamp(v,.18,2,this.state.scale);this.commit();}
    setOpacity(v){this.state.opacity=clamp(v,.15,1,this.state.opacity);this.commit();}
    setButtonScale(id,v){
      if(!IDS.includes(id))return;const r=this.state.buttons[id];r.scale=clamp(v,.2,2.5,r.scale);this.commit();
    }
    stepScale(direction){
      const id=this.selectedId; this.setButtonScale(id,Math.round((this.state.buttons[id].scale+direction*.1)*100)/100);
    }
    reset(){if(this.drag)this.up({pointerId:this.drag.pointerId});this.state=defaults();this.selectedId='play';this.commit();}
    down(e,id){
      if(!this.editing){this.blockNext=null;return;}
      e.stopPropagation();if(this.drag || e.button!==0)return;
      e.preventDefault();this.select(id);
      const b=this.buttons[id],r=this.state.buttons[id],w=this.layer.clientWidth,h=this.layer.clientHeight,size=this.size(id,w,h);
      this.drag={pointerId:e.pointerId,b,id,startX:e.clientX,startY:e.clientY,x:r.x,y:r.y,dx:Math.max(1,w-size),dy:Math.max(1,h-size)};
      this.blockNext=b;
      try{b.focus({preventScroll:true});b.setPointerCapture(e.pointerId);}catch(_){}
    }
    move(e){
      const d=this.drag;if(!d || d.pointerId!==e.pointerId || !this.editing)return;
      e.stopPropagation();e.preventDefault();const r=this.state.buttons[d.id];
      r.x=clamp(d.x+(e.clientX-d.startX)/d.dx,0,1,r.x);r.y=clamp(d.y+(e.clientY-d.startY)/d.dy,0,1,r.y);this.layout();
    }
    up(e){
      const d=this.drag;if(!d||e.pointerId!==d.pointerId)return;
      this.drag=null;try{if(d.b.hasPointerCapture(d.pointerId))d.b.releasePointerCapture(d.pointerId);}catch(_){}
      this.commit();if(e.stopPropagation)e.stopPropagation();
    }
    key(e,id){
      if(!this.editing)return;
      if(['Enter',' ','Spacebar'].includes(e.key)){e.preventDefault();e.stopPropagation();this.select(id);return;}
      const rr=this.state.buttons[id],d=e.shiftKey?10:1, w=this.layer.clientWidth,h=this.layer.clientHeight,size=this.size(id,w,h);
      const delta={ArrowLeft:[-d,0],ArrowRight:[d,0],ArrowUp:[0,-d],ArrowDown:[0,d]}[e.key];
      if(delta){e.preventDefault();e.stopPropagation();this.selectedId=id;rr.x=clamp(rr.x+delta[0]/Math.max(1,w-size),0,1,rr.x);rr.y=clamp(rr.y+delta[1]/Math.max(1,h-size),0,1,rr.y);this.commit();}
      else if(['+','=','-','_'].includes(e.key)){e.preventDefault();e.stopPropagation();this.selectedId=id;this.stepScale(e.key==='-'||e.key==='_'?-1:1);}
    }
    destroy(){if(this.ro)this.ro.disconnect();win.removeEventListener('resize',this.onResize);this.layer.remove();this.drag=null;}
  }
  win.HBControls=HBControls;
})(window,document);
