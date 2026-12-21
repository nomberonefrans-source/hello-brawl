/* Hello Brawl Studio: local preview engine. All demo geometry is drawn here. */
(() => {
  'use strict';
  const defaults = Object.freeze({stretch:1, blur:0, exposure:0, contrast:1, saturation:1, warmth:0, lightweight:false});
  const bounds = {stretch:[.65,1.55], blur:[0,.85], exposure:[-2,2], contrast:[0,2], saturation:[0,2], warmth:[-1,1]};
  const clamp = (v,l,h) => Math.max(l,Math.min(h,v));
  function surface() { return document.createElement('canvas'); }
  function setupSize(canvas, w,h) {
    if (canvas.width === w && canvas.height === h) return false;
    canvas.width=w; canvas.height=h; return true;
  }
  class HBRenderer {
    constructor(canvas, video) {
      if (!canvas || typeof canvas.getContext!=='function') throw new TypeError('Canvas required');
      this.canvas=canvas; this.video=video||null;
      this._dst=canvas.getContext('2d',{alpha:false});
      this._frame=surface(); this._f=this._frame.getContext('2d',{alpha:false});
      this._demo=surface(); this._bg=surface(); this._g=this._demo.getContext('2d',{alpha:false});
      this._grade=surface();this._gc=this._grade.getContext('2d',{alpha:false});
      this._history=false;this._prev=0;this._videoTime=null;this._source='';this._raf=0;this._running=false;
      this._hasFilter='filter' in this._gc; this._opts=Object.assign({},defaults);
      this._demoPhase=0;this._demoLast=null;this._holdDemo=false;this._frameSerial=0;this._frameToken=null;this._vcbId=null;
      this._presented=()=>{this._frameSerial++;this._vcbId=this.video.requestVideoFrameCallback(this._presented);};
      if(this.video && typeof this.video.requestVideoFrameCallback === 'function') this._vcbId=this.video.requestVideoFrameCallback(this._presented);
      this._loop = t => {
        if (!this._running) return;
        // Fractional rAF ticks under 33 ms are common; allow 1.5 ms slop.
        if (!document.hidden && (!this._history || t-this._prev >= (this._opts.lightweight?48.5:31.8))) this.draw(t);
        this._raf=requestAnimationFrame(this._loop);
      };
      this._seek=()=>this.resetHistory();
      if(this.video) ['emptied','seeking','loadedmetadata'].forEach(k=>this.video.addEventListener(k,this._seek));
    }
    set(config={}) {
      const next = Object.assign({},this._opts);
      for (const [k,[l,h]] of Object.entries(bounds)) {
        if(config && config[k]!==undefined && config[k]!==null && config[k]!=='' && Number.isFinite(Number(config[k])))
          next[k]=clamp(Number(config[k]),l,h);
      }
      if(config && typeof config.lightweight==='boolean') next.lightweight=config.lightweight;
      if(Object.keys(next).some(k=>next[k]!==this._opts[k])) this.resetHistory();
      this._opts=next;
      return Object.assign({},next);
    }
    start() {
      if(this._running)return;
      this._running=true;this._holdDemo=false;this._demoLast=null;this.draw(performance.now());this._raf=requestAnimationFrame(this._loop);
    }
    stop() {this._running=false;this._holdDemo=true;this._demoLast=null;cancelAnimationFrame(this._raf);this._raf=0;}
    restartDemo() {
      this._demoPhase=0;this._demoLast=null;this.resetHistory();
      if(!this.video || !this.video.videoWidth || this.video.readyState<2) this.draw(performance.now());
    }
    destroy() { this.stop(); if(this._vcbId!==null && typeof this.video.cancelVideoFrameCallback==='function')this.video.cancelVideoFrameCallback(this._vcbId); if(this.video) ['emptied','seeking','loadedmetadata'].forEach(k=>this.video.removeEventListener(k,this._seek)); }
    resetHistory() {this._history=false;this._videoTime=null;this._frameToken=null;}
    _makeDemoBase(w,h) {
      if (!setupSize(this._bg,w,h) && this._builtBase) return;
      this._builtBase=true;
      const c=this._bg.getContext('2d',{alpha:false}), sx=w/960, sy=h/540;
      c.save();c.scale(sx,sy);
      const field=c.createLinearGradient(0,0,900,540);field.addColorStop(0,'#122633');field.addColorStop(.58,'#16313a');field.addColorStop(1,'#233e36');
      c.fillStyle=field;c.fillRect(0,0,960,540);
      c.lineWidth=1;c.strokeStyle='rgba(152,206,204,.12)';c.beginPath();
      for(let x=0;x<=960;x+=24){c.moveTo(x+.5,0);c.lineTo(x+.5,540);}
      for(let y=0;y<=540;y+=24){c.moveTo(0,y+.5);c.lineTo(960,y+.5);}
      c.stroke();c.save();c.translate(480,272);
      for(let i=1;i<=3;i++){c.beginPath();c.ellipse(0,0,130+i*50,53+i*27,-.12,0,Math.PI*2);c.strokeStyle=i===2?'rgba(180,231,218,.5)':'rgba(180,231,218,.16)';c.lineWidth=i===2?2:1;c.stroke();}
      c.restore();
      c.font='bold 13px monospace';c.fillStyle='#b9d0ce';c.fillText('HB   /   CALIBRATION',32,39);
      c.font='12px monospace';c.fillStyle='#a4c3be';c.fillText('LOCAL SOURCE   •   01',32,505);
      c.textAlign='right';c.fillText('LUMA / CHROMA',928,505);c.textAlign='left';
      const colors=['#e9e5d6','#e6c262','#78c8bf','#71a77f','#d786a0','#d97259','#738fc0','#8c8a9c'];
      colors.forEach((s,i)=>{c.fillStyle=s;c.fillRect(739+i*23,29,20,8);});
      for(let i=0;i<9;i++){const l=25+i*26;c.fillStyle='rgb('+l+','+l+','+l+')';c.fillRect(740+i*20,44,19,4);}
      for (const [x,y,dx,dy] of [[24,64,1,1],[936,64,-1,1],[24,475,1,-1],[936,475,-1,-1]]) {
        c.strokeStyle='#71948e';c.lineWidth=2;c.beginPath();c.moveTo(x+dx*13,y);c.lineTo(x,y);c.lineTo(x,y+dy*13);c.stroke();
      }
      c.restore();
    }
    _drawDemo(t,w,h) {
      this._makeDemoBase(w,h);setupSize(this._demo,w,h);const c=this._g;
      c.drawImage(this._bg,0,0);c.save();c.scale(w/960,h/540);
      const a=t*.00165, e=-.12, xx=230*Math.cos(a), yy=107*Math.sin(a);
      const x=480+xx*Math.cos(e)-yy*Math.sin(e), y=272+xx*Math.sin(e)+yy*Math.cos(e);
      c.save();c.translate(480,272);c.rotate(a*.32);c.fillStyle='#d0e4d1';c.fillRect(-3,-24,6,48);c.fillRect(-24,-3,48,6);c.restore();
      c.beginPath();c.arc(x,y,24,0,Math.PI*2);c.fillStyle='#fb9a60';c.fill();c.strokeStyle='#fff2c9';c.lineWidth=2;c.stroke();
      c.fillStyle='#273137';c.beginPath();c.arc(x,y,7,0,Math.PI*2);c.fill();
      c.strokeStyle='#f9c399';c.lineWidth=1;c.strokeRect(x-32,y-32,64,64);
      c.restore(); return this._demo;
    }
    _software(o,w,h) {
      const c=this._gc;let buf;
      try{buf=c.getImageData(0,0,w,h);}catch(_){return;}
      const p=buf.data,b=Math.pow(2,o.exposure),g=o.contrast,s=o.saturation,k=(1-g)*127.5;
      for(let i=0;i<p.length;i+=4){const r=p[i]*b*g+k,gg=p[i+1]*b*g+k,bb=p[i+2]*b*g+k;
        const y=.2126*r+.7152*gg+.0722*bb;
        p[i]=y+(r-y)*s; p[i+1]=y+(gg-y)*s;p[i+2]=y+(bb-y)*s;
      }c.putImageData(buf,0,0);
    }
    draw(t=performance.now()) {
      const W=this.canvas.width,H=this.canvas.height;
      if(W<=0||H<=0 || !this._dst)return;
      const o=this._opts,v=this.video, live=!!(v && v.videoWidth>0 && v.videoHeight>0 && v.readyState>=2);
      const srcId=live?(v.currentSrc||'local-video'):'demo';
      if(this._source!==srcId){this.resetHistory();this._source=srcId;}
      const since=t-this._prev;
      if(since<0) this.resetHistory();
      if(live && this._videoTime!==null && (v.currentTime<this._videoTime-.05||v.currentTime-this._videoTime>.5)) this.resetHistory();
      if(live)this._videoTime=v.currentTime;
      if(live && o.lightweight){
        // Prefer an actual presentation counter. For old WebViews the fallback
        // still avoids redundant redraws while a video is paused.
        const token=this._frameSerial>0 ? this._frameSerial : v.currentTime;
        const unchanged=this._history && this._oldW===W && this._oldH===H && this._frameToken===token;
        this._frameToken=token;
        if(unchanged) return false;
      }
      if(since>500) this._history=false;
      // Cap the internal grade surfaces; presentation follows the caller's backing store.
      const cap=o.lightweight?720:1280;const scale=Math.min(1,cap/W,cap/H);const w=Math.max(1,Math.round(W*scale)),h=Math.max(1,Math.round(H*scale));
      const changed=setupSize(this._frame,w,h);setupSize(this._grade,w,h);
      if(changed||this._oldW!==W||this._oldH!==H)this._history=false;
      this._oldW=W;this._oldH=H;
      const dst=this._dst, f=this._f, gc=this._gc;
      let src,iw,ih;
      if(live){src=v;iw=v.videoWidth;ih=v.videoHeight;}
      else{
        const dw=Math.min(960,Math.max(160,w)),dh=Math.round(dw*9/16);
        if(!this._holdDemo && this._demoLast!==null)this._demoPhase+=Math.max(0,Math.min(250,t-this._demoLast));
        this._demoLast=t;src=this._drawDemo(this._demoPhase,dw,dh);iw=dw;ih=dh;
      }
      const fit=Math.min(w/iw,h/ih),dw=iw*fit*o.stretch,dh=ih*fit;
      f.fillStyle='#080b10';f.fillRect(0,0,w,h);f.drawImage(src,(w-dw)/2,(h-dh)/2,dw,dh);
      if(this._hasFilter){
        gc.filter=(o.exposure||o.contrast!==1||o.saturation!==1)
          ? 'brightness('+Math.pow(2,o.exposure)+') contrast('+o.contrast+') saturate('+o.saturation+')' : 'none';
        gc.drawImage(this._frame,0,0);gc.filter='none';
      }else{gc.drawImage(this._frame,0,0);if(o.exposure||o.contrast!==1||o.saturation!==1)this._software(o,w,h);}
      if(o.warmth){gc.save();gc.globalCompositeOperation='multiply';gc.fillStyle=o.warmth>0?'rgba(255,215,172,'+o.warmth+')':'rgba(182,218,255,'+(-o.warmth)+')';gc.fillRect(0,0,w,h);gc.restore();}
      // Time-correct exponential motion trail: static clips remain sharp.
      dst.globalAlpha=this._history&&o.blur>0?1-Math.pow(o.blur,Math.max(1,since)/33.333):1;
      dst.drawImage(this._grade,0,0,W,H);dst.globalAlpha=1;
      this._history=true;this._prev=t;return true;
    }
  }
  HBRenderer.defaults=defaults;globalThis.HBRenderer=HBRenderer;
})();
