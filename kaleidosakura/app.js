/* Kaleidosakura: local-first canvas, WebGL and Web Audio instrument. No external runtime. */
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TAU = Math.PI * 2;
  const palettes = {
    sakura: ['#ff3fa4','#22e6ff','#9a4dff','#ff99cc','#e8c574'],
    kyoto: ['#e8c574','#ef4444','#ff99cc','#f97316','#fde68a'],
    lotus: ['#22e6ff','#9a4dff','#ff99cc','#38bdf8','#c084fc'],
    prism: ['#ff3fa4','#facc15','#22e6ff','#9a4dff','#ff99cc']
  };
  const scales = {hirajoshi:[0,2,3,7,8],insen:[0,1,5,7,10],yo:[0,2,5,7,9],iwato:[0,1,5,6,10],kumoi:[0,2,3,7,9]};
  const presets = {
    sakura:{name:'Sakura Resonance',scale:'hirajoshi',bpm:76,mode:'sphere',levels:[78,65,48,22,30]},
    rain:{name:'Kyoto Rain',scale:'insen',bpm:64,mode:'particles',levels:[35,80,65,85,10]},
    neon:{name:'Neon Shrine',scale:'yo',bpm:112,mode:'highway',levels:[82,45,35,15,82]},
    moon:{name:'Moonlit Zen',scale:'iwato',bpm:60,mode:'magnetics',levels:[45,78,80,40,0]},
    drift:{name:'Asanoha Drift',scale:'kumoi',bpm:94,mode:'kaleido',levels:[88,60,55,25,55]}
  };
  const state = {
    view:'pattern',shape:'sakura',petals:12,layers:3,scale:.78,brush:'filigree',rule:'harmonic',
    folds:12,sync:true,width:1.1,palette:'sakura',glow:65,rotation:.25,ground:'asanoha',
    spin:true,mirror:true,grid:false,angle:0,strokes:[],redo:[],activeStroke:null,
    mode:'sphere',preset:'sakura',musicScale:'hirajoshi',bpm:76,volume:80,
    sensitivity:.75,patch:{size:'bass',color:'mid',warp:'high',pulse:'beat'},
    motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,haptics:true,
    score:0,combo:0,elapsed:0,solved:0,wheels:[1.15,-2.05,2.35,-1.4],
    wheelActive:-1,wheelAngle:0,particleMode:'orbit',attractors:[{x:.5,y:.5}],
    lanterns:[],notes:[],laneHeld:new Set(),highwayControl:'tap',catcher:.5,
    kaleidoFolds:12,motifs:[{type:'sakura',r:.3,a:.2},{type:'fan',r:.56,a:.5},{type:'wave',r:.76,a:-.2}]
  };
  let toastTimer;
  function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),2300)}
  function haptic(ms=12){if(state.haptics&&navigator.vibrate)navigator.vibrate(ms)}
  const pCanvas=$('#pattern-canvas'), pctx=pCanvas.getContext('2d');
  const sCanvas=$('#sound-canvas'), sctx=sCanvas.getContext('2d');
  const glCanvas=$('#gl-canvas');
  const strokeCache=document.createElement('canvas'),strokeCtx=strokeCache.getContext('2d');
  let strokeCacheDirty=true;
  const dims={pattern:{w:500,h:500,r:225},sound:{w:800,h:500}};
  function fitCanvas(el,ctx,key){
    const box=el.getBoundingClientRect();
    if(box.width<10||box.height<10)return;
    const ratio=Math.min(devicePixelRatio||1,2);
    el.width=Math.round(box.width*ratio);el.height=Math.round(box.height*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    dims[key].w=box.width;dims[key].h=box.height;
    if(key==='pattern'){
      dims.pattern.r=Math.min(box.width,box.height)*.455;
      const size=Math.ceil(dims.pattern.r*2.08);
      strokeCache.width=Math.ceil(size*ratio);strokeCache.height=Math.ceil(size*ratio);
      strokeCtx.setTransform(ratio,0,0,ratio,0,0);strokeCacheDirty=true;
    }
    if(key==='sound'){glCanvas.width=el.width;glCanvas.height=el.height}
  }
  function resize(){fitCanvas(pCanvas,pctx,'pattern');fitCanvas(sCanvas,sctx,'sound');initLanterns()}
  addEventListener('resize',resize);
  new ResizeObserver(resize).observe(pCanvas.parentElement);
  new ResizeObserver(resize).observe(sCanvas.parentElement);
  function setView(view){
    state.view=view;
    $('#pattern-view').classList.toggle('hidden',view!=='pattern');
    $('#sound-view').classList.toggle('hidden',view!=='sound');
    document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
    requestAnimationFrame(resize);
  }
  document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
  function selectControl(group,value){
    document.querySelectorAll('[data-control="'+group+'"] button').forEach(b=>b.classList.toggle('active',b.dataset.value===value));
    if(group==='preset')return setPreset(value);
    if(group==='mode')return setMode(value);
    state[group]=value;
    if(group==='rule')$('#rule-description').textContent=({harmonic:'Smooths the line and tapers its end.',snap:'Attracts strokes toward rings and radial axes.',free:'Preserves your hand without magnetic guidance.'})[value];
    if(group==='musicScale')toast('Scale: '+value);
    status();
  }
  document.querySelectorAll('[data-control]').forEach(group=>group.addEventListener('click',e=>{
    const b=e.target.closest('button[data-value]');if(b)selectControl(group.dataset.control,b.dataset.value);
  }));
  function slider(id,format,change){
    const input=$('#'+id),out=$('#'+id+'-value');
    input.addEventListener('input',()=>{const n=Number(input.value);out.value=format(n);change(n)});
  }
  slider('petals',n=>n,n=>{state.petals=n;if(state.sync){state.folds=n;$('#folds').value=n;$('#folds-value').value=n}status()});
  slider('layers',n=>n,n=>state.layers=n);
  slider('scale',n=>n+'%',n=>state.scale=n/100);
  slider('folds',n=>n,n=>{state.folds=n;state.sync=n===state.petals;$('#sync-folds').checked=state.sync});
  slider('width',n=>n.toFixed(1)+' px',n=>state.width=n);
  slider('glow',n=>n+'%',n=>state.glow=n);
  slider('rotation',n=>n.toFixed(2),n=>state.rotation=n);
  slider('bpm',n=>n+' BPM',n=>{state.bpm=n;if(audio.playing)audio.schedule()});
  slider('volume',n=>n+'%',n=>{state.volume=n;audio.setVolume()});
  slider('sensitivity',n=>n+'%',n=>state.sensitivity=n/100);
  $('#sync-folds').onchange=e=>{state.sync=e.target.checked;if(state.sync){state.folds=state.petals;$('#folds').value=state.folds;$('#folds-value').value=state.folds}};
  $('#haptics').onchange=e=>state.haptics=e.target.checked;
  function status(){$('#pattern-status').textContent=`${state.shape.toUpperCase()} · ${state.petals} PETALS · ${state.rule.toUpperCase()}`}
  for(const [id,key] of [['spin','spin'],['mirror','mirror'],['grid','grid']])$('#'+id).onclick=()=>{state[key]=!state[key];$('#'+id).classList.toggle('active',state[key])};
  $('#undo').onclick=()=>{if(state.strokes.length){state.redo.push(state.strokes.pop());strokeCacheDirty=true;toast('Stroke undone')}};
  $('#redo').onclick=()=>{if(state.redo.length){state.strokes.push(state.redo.pop());strokeCacheDirty=true;toast('Stroke restored')}};
  $('#clear').onclick=()=>{state.strokes=[];state.redo=[];strokeCacheDirty=true;toast('Strokes cleared')};
  $('#export').onclick=()=>{
    const a=document.createElement('a');a.download=`kaleidosakura-${state.shape}-${state.petals}.png`;a.href=pCanvas.toDataURL('image/png');a.click();toast('PNG exported');
  };
  addEventListener('keydown',e=>{if(state.view!=='pattern'||!((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())))return;e.preventDefault();if(e.key.toLowerCase()==='y'||e.shiftKey)$('#redo').click();else $('#undo').click()});
  function localPattern(e){
    const box=pCanvas.getBoundingClientRect(),{w,h,r}=dims.pattern;
    const x=e.clientX-box.left-w/2,y=e.clientY-box.top-h/2;
    const a=Math.atan2(y,x)-state.angle,dist=clamp(Math.hypot(x,y)/r,0,.98);
    let radius=dist,theta=a;
    if(state.rule==='snap'){
      const rings=[.2,.35,.5,.65,.8,.92];const near=rings.reduce((best,n)=>Math.abs(n-radius)<Math.abs(best-radius)?n:best,rings[0]);
      if(Math.abs(near-radius)<.055)radius=radius*.62+near*.38;
      const step=Math.PI/state.folds,axis=Math.round(theta/step)*step;
      if(Math.abs(theta-axis)<step*.28)theta=theta*.66+axis*.34;
    }
    return {x:Math.cos(theta)*radius,y:Math.sin(theta)*radius,r:radius,raw:Math.hypot(x,y)/r};
  }
  pCanvas.addEventListener('pointerdown',e=>{
    const p=localPattern(e);if(p.raw>1.04)return;
    pCanvas.setPointerCapture(e.pointerId);
    const col=palettes[state.palette],idx=state.strokes.length%5;
    state.activeStroke={points:[p],brush:state.brush,rule:state.rule,folds:state.folds,mirror:state.mirror,width:state.width,glow:state.glow,c1:col[idx],c2:col[(idx+1)%5]};
  });
  pCanvas.addEventListener('pointermove',e=>{
    const stroke=state.activeStroke;if(!stroke)return;
    const p=localPattern(e),prev=stroke.points.at(-1);
    if(Math.hypot(p.x-prev.x,p.y-prev.y)*dims.pattern.r<1.7)return;
    if(stroke.rule!=='free'){p.x=p.x*.8+prev.x*.2;p.y=p.y*.8+prev.y*.2}
    stroke.points.push(p);
  });
  function endPattern(){if(state.activeStroke){state.strokes.push(state.activeStroke);state.activeStroke=null;state.redo=[];strokeCacheDirty=true}}
  pCanvas.addEventListener('pointerup',endPattern);pCanvas.addEventListener('pointercancel',endPattern);
  function petalPath(c,shape,length,width){
    c.beginPath();c.moveTo(length*.09,0);
    if(shape==='origami'){c.lineTo(length*.55,-width*.74);c.lineTo(length,0);c.lineTo(length*.55,width*.74)}
    else if(shape==='kiku'){c.bezierCurveTo(length*.4,-width*.42,length*.85,-width*.36,length,0);c.bezierCurveTo(length*.85,width*.36,length*.4,width*.42,length*.09,0)}
    else if(shape==='lotus'){c.bezierCurveTo(length*.3,-width*.9,length*.7,-width*.52,length,0);c.bezierCurveTo(length*.7,width*.52,length*.3,width*.9,length*.09,0)}
    else if(shape==='peony'){c.bezierCurveTo(length*.38,-width,length*.8,-width,length*.94,-width*.3);c.quadraticCurveTo(length*.84,0,length*.94,width*.3);c.bezierCurveTo(length*.8,width,length*.38,width,length*.09,0)}
    else {c.bezierCurveTo(length*.35,-width,length*.88,-width*.75,length,-width*.18);c.lineTo(length*.86,0);c.lineTo(length,width*.18);c.bezierCurveTo(length*.88,width*.75,length*.35,width,length*.09,0)}
    c.closePath();
  }
  function drawStroke(c,s,r){
    const pts=s.points;
    c.save();c.lineCap='round';c.lineJoin='round';c.shadowColor=s.c1;c.shadowBlur=s.glow*.15;
    for(let f=0;f<s.folds;f++)for(let m=0;m<(s.mirror?2:1);m++){
      c.save();c.rotate(f*TAU/s.folds);if(m)c.scale(1,-1);
      const draw=(color,mult,alpha,offset=0)=>{
        c.strokeStyle=color;c.globalAlpha=alpha;c.lineWidth=Math.max(.35,s.width*mult);
        if(pts.length===1){c.fillStyle=color;c.beginPath();c.arc(pts[0].x*r,pts[0].y*r,Math.max(1,s.width),0,TAU);c.fill();return}
        c.beginPath();c.moveTo(pts[0].x*r,pts[0].y*r+offset);
        for(let i=1;i<pts.length;i++){const p=pts[i],q=pts[i-1];c.quadraticCurveTo(q.x*r,q.y*r+offset,(p.x+q.x)*r/2,(p.y+q.y)*r/2+offset)}
        c.lineTo(pts.at(-1).x*r,pts.at(-1).y*r+offset);c.stroke();
      };
      if(s.brush==='stars'){pts.forEach((p,i)=>{c.globalAlpha=.8;c.fillStyle=i%3?s.c1:'#fff6d8';c.beginPath();c.arc(p.x*r,p.y*r,1.2,0,TAU);c.fill()})}
      else if(s.brush==='silk'){draw(s.c1,2,.33);draw('#ff99cc',1,.9);draw('#e8c574',.45,.6,2)}
      else if(s.brush==='gold'){draw('#b8892d',1.5,.8);draw('#fff4cc',.5,.94)}
      else if(s.brush==='neon'){draw(s.c2,2,.3);draw(s.c1,1,.96);draw('#fff',.3,.8)}
      else {draw(s.c1,1,.86);draw('#e8c574',.45,.84);if(s.rule==='harmonic')draw(s.c2,.4,.35,2.8)}
      c.restore();
    }
    c.restore();
  }
  function rebuildStrokeCache(r){
    const size=strokeCache.width/(Math.min(devicePixelRatio||1,2));
    strokeCtx.clearRect(0,0,size,size);
    strokeCtx.save();strokeCtx.translate(size/2,size/2);
    for(const s of state.strokes)drawStroke(strokeCtx,s,r);
    strokeCtx.restore();strokeCacheDirty=false;
  }
  function renderPattern(t){
    const {w,h,r}=dims.pattern,c=pctx,x=w/2,y=h/2,col=palettes[state.palette];
    c.clearRect(0,0,w,h);c.save();c.beginPath();c.arc(x,y,r,0,TAU);c.clip();
    const bg=c.createRadialGradient(x,y,0,x,y,r);bg.addColorStop(0,'#20143b');bg.addColorStop(1,'#070714');c.fillStyle=bg;c.fillRect(x-r,y-r,2*r,2*r);
    if(state.ground!=='none'){c.save();c.strokeStyle='#e8c57418';c.lineWidth=.75;
      for(let yy=y-r;yy<y+r+35;yy+=32)for(let xx=x-r;xx<x+r+35;xx+=32){
        if(state.ground==='asanoha'){for(let k=0;k<6;k++){const a=k*Math.PI/3;c.beginPath();c.moveTo(xx,yy);c.lineTo(xx+Math.cos(a)*21,yy+Math.sin(a)*21);c.stroke()}}
        else for(let k=1;k<=3;k++){c.beginPath();c.arc(xx,yy,k*9,Math.PI,TAU);c.stroke()}
      }c.restore();}
    if(state.grid){c.save();c.translate(x,y);c.rotate(state.angle);c.strokeStyle='#e8c57444';c.setLineDash([3,5]);for(const rr of [.2,.35,.5,.65,.8,.92]){c.beginPath();c.arc(0,0,r*rr,0,TAU);c.stroke()}for(let i=0;i<state.folds;i++){let a=i*TAU/state.folds;c.beginPath();c.moveTo(0,0);c.lineTo(Math.cos(a)*r,Math.sin(a)*r);c.stroke()}c.restore()}
    c.save();c.translate(x,y);c.rotate(state.angle);
    const boost=state.motion?1+.015*Math.sin(t*1.4)+audio.signal.bass*.07:1;
    for(let layer=state.layers;layer>=1;layer--){const len=r*state.scale*(.28+.72*layer/state.layers)*boost,width=len*Math.min(.45,2/state.petals);
      for(let i=0;i<state.petals;i++){c.save();c.rotate((i+(layer%2?.0:.5))*TAU/state.petals);petalPath(c,state.shape,len,width);
        const g=c.createLinearGradient(0,0,len,0);g.addColorStop(0,col[(layer+1)%5]+'55');g.addColorStop(.62,col[(layer-1)%5]+'70');g.addColorStop(1,'#e8c574aa');
        c.fillStyle=g;c.strokeStyle=col[(layer-1)%5];c.lineWidth=.9;c.shadowColor=col[(layer-1)%5];c.shadowBlur=state.glow*.16;c.fill();c.stroke();c.restore();}
    }c.shadowBlur=14;c.fillStyle='#fff6da';c.beginPath();c.arc(0,0,5,0,TAU);c.fill();
    if(strokeCacheDirty)rebuildStrokeCache(r);
    if(state.strokes.length){const size=strokeCache.width/(Math.min(devicePixelRatio||1,2));c.drawImage(strokeCache,-size/2,-size/2,size,size)}
    if(state.activeStroke)drawStroke(c,state.activeStroke,r);
    c.restore();c.restore();
    c.strokeStyle='#e8c574bd';c.lineWidth=1.4;c.shadowColor=col[0];c.shadowBlur=14;c.beginPath();c.arc(x,y,r,0,TAU);c.stroke();c.shadowBlur=0;
    c.strokeStyle='#e8c57455';c.beginPath();c.arc(x,y,r+7,0,TAU);c.stroke();
    for(let i=0;i<72;i++){let a=i*TAU/72;c.strokeStyle=i%6?'#e8c57455':'#fff3c6b0';c.beginPath();c.moveTo(x+Math.cos(a)*(r+2),y+Math.sin(a)*(r+2));c.lineTo(x+Math.cos(a)*(r+(i%6?5:8)),y+Math.sin(a)*(r+(i%6?5:8)));c.stroke()}
  }
  const stems=['Plucks','Drone','Chimes','Rain','Sub'];
  const audio={
    ctx:null,playing:false,step:0,timer:null,analyser:null,freq:null,
    signal:null,source:null,uploaded:null,uploadedPlaying:false,
    recorder:null,chunks:[],loops:[],loopsPlaying:false,recordTimer:null,
    levels:[78,65,48,22,30],muted:[false,false,false,false,false],
    buses:[],synth:null,interactionBus:null,uploadGain:null,loopBus:null,master:null,capture:null,
    init(){
      if(this.ctx)return;
      const ac=this.ctx=new (window.AudioContext||window.webkitAudioContext)();
      this.master=ac.createGain();this.master.gain.value=state.volume/100*.68;
      const filter=ac.createBiquadFilter();filter.type='lowpass';filter.frequency.value=5100;
      const compressor=ac.createDynamicsCompressor();compressor.threshold.value=-16;compressor.ratio.value=3.5;
      this.analyser=ac.createAnalyser();this.analyser.fftSize=512;this.analyser.smoothingTimeConstant=.8;
      this.master.connect(filter);filter.connect(compressor);compressor.connect(this.analyser);this.analyser.connect(ac.destination);
      this.freq=new Uint8Array(this.analyser.frequencyBinCount);
      this.capture=ac.createMediaStreamDestination();
      // The recorder taps source buses. Playback loops go directly to master, avoiding recursive capture.
      this.synth=ac.createGain();this.synth.gain.value=0;this.synth.connect(this.master);this.synth.connect(this.capture);
      this.interactionBus=ac.createGain();this.interactionBus.gain.value=.48;this.interactionBus.connect(this.master);this.interactionBus.connect(this.capture);
      this.buses=stems.map((_,i)=>{const g=ac.createGain();g.gain.value=this.levels[i]/100*[.34,.23,.25,.17,.3][i];g.connect(this.synth);return g});
      this.uploadGain=ac.createGain();this.uploadGain.gain.value=.45;this.uploadGain.connect(this.master);this.uploadGain.connect(this.capture);
      this.loopBus=ac.createGain();this.loopBus.gain.value=.55;this.loopBus.connect(this.master);
      const drone=ac.createOscillator();drone.type='sine';drone.frequency.value=73.42;drone.connect(this.buses[1]);drone.start();
      const noise=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate),data=noise.getChannelData(0);
      let v=0;for(let i=0;i<data.length;i++){v=v*.985+(Math.random()*2-1)*.015;data[i]=v}
      const rain=ac.createBufferSource();rain.buffer=noise;rain.loop=true;
      const rainFilter=ac.createBiquadFilter();rainFilter.type='bandpass';rainFilter.frequency.value=1200;rainFilter.Q.value=.5;
      rain.connect(rainFilter);rainFilter.connect(this.buses[3]);rain.start();
      this.setStemLevels();
    },
    setVolume(){if(this.ctx)this.master.gain.setTargetAtTime(state.volume/100*.68,this.ctx.currentTime,.04)},
    setStemLevels(){if(!this.ctx)return;this.buses.forEach((bus,i)=>bus.gain.setTargetAtTime(this.muted[i]?0:this.levels[i]/100*[.34,.23,.25,.17,.3][i],this.ctx.currentTime,.04))},
    tone(index,when=this.ctx.currentTime,kind='pluck',amp=.2,interactive=false){
      if(!this.ctx)return;
      const ac=this.ctx,midi=(kind==='sub'?38:kind==='chime'?74:62)+scales[state.musicScale][index%5];
      const freq=440*Math.pow(2,(midi-69)/12),o=ac.createOscillator(),env=ac.createGain();
      o.type=kind==='pluck'?'triangle':'sine';o.frequency.setValueAtTime(freq,when);
      if(kind==='sub')o.frequency.exponentialRampToValueAtTime(freq*.8,when+.18);
      const duration=kind==='chime'?1.6:kind==='sub'?.38:.95;
      env.gain.setValueAtTime(.0001,when);env.gain.linearRampToValueAtTime(amp,when+.012);
      env.gain.exponentialRampToValueAtTime(.0001,when+duration);
      o.connect(env);env.connect(interactive?this.interactionBus:this.buses[kind==='sub'?4:kind==='chime'?2:0]);
      o.start(when);o.stop(when+duration+.03);
    },
    interact(index,kind='pluck'){this.init();this.ctx.resume();this.tone(index,this.ctx.currentTime+.01,kind,.24,true)},
    beat(){
      if(!this.playing||!this.ctx)return;
      const n=this.step++,when=this.ctx.currentTime+.012;
      this.tone([0,2,3,1,4,3,2,1][n%8],when,'pluck',.22);
      if(n%2===0)this.tone(0,when,'sub',.28);
      if(n%4===2)this.tone(n%5,when,'chime',.16);
      audio.signal.beat=1;
      if(state.mode==='highway')spawnNote(n%5);
    },
    schedule(){clearInterval(this.timer);if(this.playing){this.beat();this.timer=setInterval(()=>this.beat(),30000/state.bpm)}},
    toggle(){
      try{
        this.init();this.ctx.resume();this.playing=!this.playing;
        this.synth.gain.setTargetAtTime(this.playing?1:0,this.ctx.currentTime,.08);
        this.schedule();$('#play').innerHTML=this.playing?'❚❚ <span>Pause sound</span>':'▶ <span>Play sound</span>';
        $('#play').setAttribute('aria-label',this.playing?'Pause soundscape':'Play soundscape');
        toast(this.playing?'Playing '+presets[state.preset].name:'Soundscape paused');
      }catch(err){toast('Web Audio unavailable')}
    }
  };
  audio.signal={bass:0,mid:0,high:0,beat:0};
  $('#play').onclick=()=>audio.toggle();
  const mixer=$('#stem-mixer');
  stems.forEach((name,i)=>{
    const row=document.createElement('div');row.className='stem-row';
    row.innerHTML=`<button type="button" aria-label="Mute ${name}" aria-pressed="false">ON</button><label>${name}<input type="range" min="0" max="100" value="${audio.levels[i]}" aria-label="${name} level"></label><output>${audio.levels[i]}%</output>`;
    const b=row.querySelector('button'),range=row.querySelector('input'),out=row.querySelector('output');
    b.onclick=()=>{audio.muted[i]=!audio.muted[i];b.textContent=audio.muted[i]?'OFF':'ON';b.setAttribute('aria-pressed',String(audio.muted[i]));audio.setStemLevels()};
    range.oninput=()=>{audio.levels[i]=Number(range.value);out.value=range.value+'%';audio.setStemLevels()};
    mixer.append(row);
  });
  const patch=$('#patch-controls');
  ['size','color','warp','pulse'].forEach(target=>{
    const row=document.createElement('label');row.className='patch-row';row.textContent=target[0].toUpperCase()+target.slice(1);
    const sel=document.createElement('select');sel.setAttribute('aria-label',target+' audio source');
    ['bass','mid','high','beat'].forEach(source=>{const o=document.createElement('option');o.value=source;o.textContent=source==='beat'?'BPM pulse':source;sel.append(o)});
    sel.value=state.patch[target];sel.onchange=()=>state.patch[target]=sel.value;row.append(sel);patch.append(row);
  });
  function setPreset(key){
    const p=presets[key];state.preset=key;
    state.musicScale=p.scale;state.bpm=p.bpm;
    $('#bpm').value=p.bpm;$('#bpm-value').value=p.bpm+' BPM';
    document.querySelectorAll('[data-control="preset"] button').forEach(b=>b.classList.toggle('active',b.dataset.value===key));
    document.querySelectorAll('[data-control="musicScale"] button').forEach(b=>b.classList.toggle('active',b.dataset.value===p.scale));
    p.levels.forEach((n,i)=>{audio.levels[i]=n;const row=mixer.children[i];row.querySelector('input').value=n;row.querySelector('output').value=n+'%'});
    audio.setStemLevels();if(audio.playing)audio.schedule();setMode(p.mode);toast('Preset: '+p.name);
  }
  $('#audio-file').onchange=async e=>{
    const file=e.target.files?.[0];if(!file)return;
    if(file.size>25*1024*1024){toast('Audio exceeds 25 MB');return}
    try{
      audio.init();$('#upload-status').textContent='Decoding '+file.name+'…';
      const buffer=await audio.ctx.decodeAudioData(await file.arrayBuffer());
      if(audio.source){audio.source.stop();audio.source=null;audio.uploadedPlaying=false}
      audio.uploaded=buffer;$('#upload-status').textContent=`${file.name} · ${buffer.duration.toFixed(1)}s · local`;
      $('#upload-play').disabled=false;toast('Audio loaded locally');
    }catch(err){$('#upload-status').textContent='Could not decode audio';toast('Unsupported audio file')}
  };
  $('#upload-play').onclick=()=>{
    if(!audio.uploaded)return;
    audio.ctx.resume();
    if(audio.uploadedPlaying){audio.source.stop();audio.source=null;audio.uploadedPlaying=false}
    else{
      const src=audio.ctx.createBufferSource();src.buffer=audio.uploaded;src.loop=true;src.connect(audio.uploadGain);src.start();
      audio.source=src;audio.uploadedPlaying=true;
    }
    $('#upload-play').textContent=audio.uploadedPlaying?'Stop uploaded track':'Play uploaded track';
  };
  const loopSources=[];
  function stopLoopSources(){while(loopSources.length){const src=loopSources.pop();try{src.stop()}catch{}}}
  function updateLoops(){ $('#loop-status').textContent=`${audio.loops.length} / 3 loops · 12 second limit. Captures synth and uploaded audio, excluding loop playback.`;$('#loops-play').textContent=audio.loopsPlaying?'Stop loops':'Play loops'}
  function startLoops(){
    stopLoopSources();if(!audio.loopsPlaying)return;
    audio.ctx.resume();
    audio.loops.forEach(buffer=>{const src=audio.ctx.createBufferSource();src.buffer=buffer;src.loop=true;src.connect(audio.loopBus);src.start();loopSources.push(src)});
  }
  $('#record').onclick=()=>{
    if(audio.recorder&&audio.recorder.state==='recording'){audio.recorder.stop();return}
    if(audio.loops.length>=3){toast('Three-loop cap reached');return}
    try{
      audio.init();audio.ctx.resume();
      if(!audio.playing&&!audio.uploadedPlaying)audio.toggle();
      const rec=new MediaRecorder(audio.capture.stream);audio.recorder=rec;audio.chunks=[];
      rec.ondataavailable=e=>{if(e.data.size)audio.chunks.push(e.data)};
      rec.onstop=async()=>{
        clearTimeout(audio.recordTimer);$('#record').textContent='● Record loop';
        try{
          const blob=new Blob(audio.chunks,{type:rec.mimeType||'audio/webm'});
          const buffer=await audio.ctx.decodeAudioData(await blob.arrayBuffer());
          audio.loops.push(buffer);if(audio.loopsPlaying)startLoops();updateLoops();toast('Loop captured · '+buffer.duration.toFixed(1)+'s');
        }catch{toast('Recorder output could not be decoded')}
      };
      rec.start();$('#record').textContent='■ Stop recording';audio.recordTimer=setTimeout(()=>rec.state==='recording'&&rec.stop(),12000);toast('Recording up to 12 seconds');
    }catch{toast('Recording unavailable in this browser')}
  };
  $('#loops-play').onclick=()=>{if(!audio.loops.length){toast('Record a loop first');return}audio.loopsPlaying=!audio.loopsPlaying;startLoops();updateLoops()};
  $('#loops-clear').onclick=()=>{stopLoopSources();audio.loopsPlaying=false;audio.loops=[];updateLoops();toast('Loops cleared')};
  $('#motion').onclick=()=>{state.motion=!state.motion;$('#motion').textContent=state.motion?'Reduce motion':'Enable motion';toast(state.motion?'Motion enabled':'Motion reduced')};
  $('#share').onclick=async()=>{
    const cfg={shape:state.shape,petals:state.petals,layers:state.layers,palette:state.palette,mode:state.mode,preset:state.preset};
    const url=new URL(location.href);url.searchParams.set('cfg',btoa(JSON.stringify(cfg)));
    try{await navigator.clipboard.writeText(url.href);toast('Settings link copied')}catch{prompt('Copy settings link',url.href)}
  };
  const modeInfo={
    sphere:['Glass Sphere Puzzle','Drag each wheel until its gold gem meets the top marker.'],
    magnetics:['Koi Lantern Instrument','Tap lanterns to sound notes; drag matching colors into a three-orb chord.'],
    highway:['Torii Highway','Tap a lane when its note crosses the gold hit bar.'],
    kaleido:['Kaleido Mandala','Choose a motif, then tap the canvas to weave its mirrored copies.'],
    particles:['Sakura Particles','Tap to place up to four attractors. Drag a node to move it.']
  };
  function setMode(mode){
    state.mode=mode;state.combo=0;state.wheelActive=-1;state.laneHeld.clear();
    document.querySelectorAll('[data-control="mode"] button').forEach(b=>b.classList.toggle('active',b.dataset.value===mode));
    $('#mode-name').textContent=modeInfo[mode][0];$('#goal').textContent=modeInfo[mode][1];
    const dock=$('#mode-dock');dock.replaceChildren();
    const action=(label,fn)=>{const b=document.createElement('button');b.textContent=label;b.onclick=fn;dock.append(b)};
    if(mode==='sphere'){
      action('Shuffle wheels',()=>{state.wheels=[0,1,2,3].map(()=>Math.random()*TAU-3);toast('Wheels shuffled')});
      action('Change form',()=>{state.sphereForm=(state.sphereForm+1)%4;toast(['Glass sphere','Lotus torus','Crystal crown','Geodesic'][state.sphereForm])});
    }else if(mode==='particles'){
      ['orbit','bloom','ripple','vortex'].forEach(value=>action(value[0].toUpperCase()+value.slice(1),()=>{state.particleMode=value;toast('Flow: '+value)}));
      action('Reset nodes',()=>state.attractors=[{x:.5,y:.5}]);
    }else if(mode==='magnetics'){
      action('Strum',()=>{for(let i=0;i<5;i++)setTimeout(()=>audio.interact(i,'chime'),i*100);haptic(15)});
      action('Scatter',()=>{for(const b of state.lanterns){b.vx=(Math.random()-.5)*5;b.vy=(Math.random()-.5)*5}});
    }else if(mode==='highway'){
      action('Tap keys',()=>{state.highwayControl='tap';toast('Tap mode')});
      action('Glide catcher',()=>{state.highwayControl='glide';toast('Glide mode')});
      action('Zen / Flow / Master: '+(state.difficulty||'Flow'),()=>{const opts=['Zen','Flow','Master'];state.difficulty=opts[(opts.indexOf(state.difficulty||'Flow')+1)%3];dock.lastChild.textContent='Zen / Flow / Master: '+state.difficulty});
    }else{
      ['sakura','torii','koi','fan','wave','lantern'].forEach(value=>action(value,()=>{state.motifType=value;toast('Place '+value+' on canvas')}));
      action('Folds '+state.kaleidoFolds+'×',()=>{const opts=[6,8,10,12,16];state.kaleidoFolds=opts[(opts.indexOf(state.kaleidoFolds)+1)%opts.length];dock.lastChild.textContent='Folds '+state.kaleidoFolds+'×'});
    }
    closeStudio();updateHud();requestAnimationFrame(resize);
  }
  const dial=$('#radial-dial'),wheel=$('#radial-wheel');
  const dialModes=['sphere','magnetics','highway','kaleido','particles'];
  let dialOpen=false,dialSelected=-1,dialStart=null,ignoreDialClickUntil=0;
  function closeStudio(){
    $('#sound-controls').classList.remove('studio-open');
    $('#studio-toggle').setAttribute('aria-expanded','false');
  }
  $('#studio-toggle').onclick=()=>{
    const open=$('#sound-controls').classList.toggle('studio-open');
    $('#studio-toggle').setAttribute('aria-expanded',String(open));
    if(open)$('#studio-close').focus();
  };
  $('#studio-close').onclick=()=>{$('#studio-toggle').focus();closeStudio()};
  [...wheel.querySelectorAll('button')].forEach((b,i)=>{
    const a=-Math.PI/2+i*TAU/5;
    b.style.transform=`translate(-50%,-50%) translate(${Math.cos(a)*87}px,${Math.sin(a)*87}px)`;
    b.onclick=()=>{setMode(b.dataset.dialMode);closeDial()};
  });
  function highlightDial(index){
    dialSelected=index;
    wheel.querySelectorAll('button').forEach((b,i)=>b.classList.toggle('selected',i===index));
  }
  function openDial(){
    const r=dial.getBoundingClientRect(),margin=130;
    const cx=clamp(r.left+r.width/2,margin,innerWidth-margin);
    const cy=clamp(r.top+r.height/2,margin,innerHeight-margin);
    wheel.style.left=cx+'px';wheel.style.top=cy+'px';
    wheel.classList.remove('hidden');dialOpen=true;dial.setAttribute('aria-expanded','true');
    highlightDial(dialModes.indexOf(state.mode));
  }
  function closeDial(){wheel.classList.add('hidden');dialOpen=false;dial.setAttribute('aria-expanded','false');highlightDial(-1)}
  dial.onpointerdown=e=>{
    e.preventDefault();dial.setPointerCapture(e.pointerId);
    dialStart={x:e.clientX,y:e.clientY};openDial();
  };
  dial.onpointermove=e=>{
    if(!dialOpen||!dialStart)return;
    const rect=wheel.getBoundingClientRect(),dx=e.clientX-(rect.left+rect.width/2),dy=e.clientY-(rect.top+rect.height/2);
    const dist=Math.hypot(dx,dy);if(dist<28){highlightDial(-1);return}
    const sector=Math.floor(((Math.atan2(dy,dx)+Math.PI/2+TAU+Math.PI/5)%TAU)/(TAU/5));
    if(sector!==dialSelected){highlightDial(sector);haptic(5)}
  };
  dial.onpointerup=e=>{
    if(!dialOpen)return;
    const moved=dialStart&&Math.hypot(e.clientX-dialStart.x,e.clientY-dialStart.y)>12;
    dialStart=null;ignoreDialClickUntil=performance.now()+350;
    if(moved&&dialSelected>=0){const next=dialModes[dialSelected];closeDial();setMode(next)}
    // A stationary tap leaves the menu open for accessible direct selection.
  };
  dial.onpointercancel=()=>{dialStart=null;closeDial()};
  dial.onclick=()=>{if(performance.now()<ignoreDialClickUntil)return;dialOpen?closeDial():openDial()};
  addEventListener('keydown',e=>{if(e.key==='Escape'){closeDial();closeStudio()}});
  state.sphereForm=0;state.motifType='sakura';
  function updateHud(){
    const mode=state.mode,progress=mode==='sphere'?'Aligned '+state.wheels.filter(w=>Math.abs(Math.atan2(Math.sin(w),Math.cos(w)))<.13).length+' / 4':
      mode==='particles'?gpu.count.toLocaleString()+' GPU points · '+state.attractors.length+' nodes':
      mode==='magnetics'?'Cluster matching colors':
      mode==='highway'?(state.difficulty||'Flow')+' · '+state.highwayControl:
      state.kaleidoFolds+' folds · '+state.motifs.length+' motifs';
    $('#progress').textContent=progress;$('#score').textContent='Score '+state.score.toLocaleString();$('#combo').textContent='Combo '+state.combo;
  }
  function award(points,label,x,y){
    state.combo++;state.score+=Math.round(points*(1+Math.floor(state.combo/5)*.25));
    state.feedback={label,x,y,until:performance.now()+850};updateHud();haptic(points>100?[12,18,12]:10);
  }
  function initLanterns(){
    const {w,h}=dims.sound;if(!w||!h)return;
    if(!state.lanterns.length)for(let i=0;i<16;i++){
      const a=i*TAU/16,r=45+(i%4)*24;
      state.lanterns.push({x:w/2+Math.cos(a)*r,y:h/2+Math.sin(a)*r,vx:Math.cos(a+1)*.4,vy:Math.sin(a+1)*.4,color:i%5,cool:0,flash:0});
    }else for(const b of state.lanterns){b.x=clamp(b.x,30,w-30);b.y=clamp(b.y,85,h-30)}
  }
  function spawnNote(lane){
    if(state.notes.length>38)state.notes.shift();
    const difficulty=state.difficulty||'Flow';
    state.notes.push({lane,z:1.2,hold:Math.random()<(difficulty==='Master'?.3:.16),hit:false});
  }
  const gpu={gl:null,program:null,buffer:null,count:0,available:false,tried:false};
  function shader(gl,type,code){
    const sh=gl.createShader(type);gl.shaderSource(sh,code);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){console.warn('Kaleidosakura shader:',gl.getShaderInfoLog(sh));return null}return sh;
  }
  function initGpu(){
    if(gpu.tried)return;gpu.tried=true;
    const gl=glCanvas.getContext('webgl',{alpha:true,antialias:false,powerPreference:'low-power'});
    if(!gl){$('#goal').textContent+=' WebGL unavailable: 2D controls remain usable.';return}
    gpu.gl=gl;
    const vs=shader(gl,gl.VERTEX_SHADER,`
      precision mediump float;
      attribute vec4 aSeed;
      uniform float uTime,uAspect,uBass,uMid,uHigh,uPulse,uMode,uBehavior,uIntensity,uForm;
      uniform vec4 uAngles,uAttr[4];
      varying float vBand,vAlpha;
      void main(){
        float a=aSeed.x,r=aSeed.y,band=aSeed.z;
        vec2 pos;
        if(uMode<0.5){
          float ring=floor(band*4.0);
          float angle=ring<0.5?uAngles.x:ring<1.5?uAngles.y:ring<2.5?uAngles.z:uAngles.w;
          float radius=(0.18+ring*0.15)+sin(a*(10.0+ring*4.0))*.013;
          if(uForm>.5&&uForm<1.5)radius+=sin(a*5.0)*.045;
          else if(uForm>1.5&&uForm<2.5)radius+=abs(sin(a*6.0))*.05;
          else if(uForm>2.5)radius+=cos(a*8.0+ring*1.7)*.036;
          float depth=sin(a*3.0+uTime*.25+ring)*.12;
          pos=vec2(cos(a+angle)*radius,sin(a+angle)*radius)*(1.0+depth);
          pos.y*=1.0+uMid*.1;
          gl_PointSize=2.2+uBass*2.0;
          vAlpha=.6;
        }else{
          a+=uTime*(.14+(1.0-r)*.24)*(band>.5?1.0:-1.0);
          if(uBehavior<.5)a+=r*3.8;
          else if(uBehavior<1.5)r*=.72+.28*cos(a*5.0+uTime*.5);
          else if(uBehavior<2.5)r+=sin(r*25.0-uTime*3.0)*(.03+uHigh*.08);
          else {r=mod(r-uTime*(.08+uPulse*.09),1.0);a+=(1.0-r)*6.28;}
          pos=vec2(cos(a)*r*uAspect*.88,sin(a)*r*.88);
          for(int i=0;i<4;i++){
            if(uAttr[i].z>.5){
              vec2 d=vec2((uAttr[i].x*2.0-1.0)*uAspect,1.0-uAttr[i].y*2.0)-pos;
              float pull=min(.22,(.035+uBass*.09)/(dot(d,d)+.12));
              pos+=vec2(d.x-d.y*.35,d.y+d.x*.35)*pull;
            }
          }
          gl_PointSize=1.3+uIntensity*(.8+uHigh*2.2);
          vAlpha=.24+uMid*.3;
        }
        gl_Position=vec4(pos.x/uAspect,pos.y,0.0,1.0);
        vBand=band;
      }
    `);
    const fs=shader(gl,gl.FRAGMENT_SHADER,`
      precision mediump float;
      varying float vBand,vAlpha;
      void main(){
        float d=length(gl_PointCoord-.5);if(d>.5)discard;
        vec3 pink=vec3(1.0,.25,.64),violet=vec3(.6,.3,1.0),gold=vec3(.91,.77,.45),cyan=vec3(.13,.9,1.0);
        vec3 col=vBand<.33?mix(pink,violet,vBand*3.0):vBand<.66?mix(violet,gold,(vBand-.33)*3.0):mix(gold,cyan,(vBand-.66)*3.0);
        gl_FragColor=vec4(col,(1.0-smoothstep(.1,.5,d))*vAlpha);
      }
    `);
    if(!vs||!fs)return;
    const program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){console.warn('Kaleidosakura WebGL link:',gl.getProgramInfoLog(program));return}
    gpu.program=program;gpu.buffer=gl.createBuffer();gpu.available=true;
    const mobile=matchMedia('(pointer:coarse)').matches;
    gpu.count=mobile?Math.min(14000,innerWidth<450?8000:14000):28000;
    const seed=new Float32Array(gpu.count*4);
    for(let i=0;i<gpu.count;i++){seed[4*i]=Math.random()*TAU;seed[4*i+1]=Math.pow(Math.random(),.7);seed[4*i+2]=Math.random();seed[4*i+3]=Math.random()}
    gl.bindBuffer(gl.ARRAY_BUFFER,gpu.buffer);gl.bufferData(gl.ARRAY_BUFFER,seed,gl.STATIC_DRAW);
  }
  function renderGpu(t){
    if(!gpu.tried)initGpu();
    const gl=gpu.gl;if(!gpu.available||!gl)return;
    gl.viewport(0,0,glCanvas.width,glCanvas.height);gl.clearColor(.025,.021,.07,1);gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
    gl.useProgram(gpu.program);gl.bindBuffer(gl.ARRAY_BUFFER,gpu.buffer);
    const loc=gl.getAttribLocation(gpu.program,'aSeed');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,4,gl.FLOAT,false,0,0);
    const u=(name)=>gl.getUniformLocation(gpu.program,name);
    gl.uniform1f(u('uTime'),t);gl.uniform1f(u('uAspect'),dims.sound.w/dims.sound.h);
    gl.uniform1f(u('uMode'),state.mode==='sphere'?0:1);
    gl.uniform1f(u('uForm'),state.sphereForm);
    gl.uniform1f(u('uBehavior'),['orbit','bloom','ripple','vortex'].indexOf(state.particleMode));
    gl.uniform1f(u('uBass'),signal('size'));gl.uniform1f(u('uMid'),signal('color'));
    gl.uniform1f(u('uHigh'),signal('warp'));gl.uniform1f(u('uPulse'),signal('pulse'));
    gl.uniform1f(u('uIntensity'),state.sensitivity);
    gl.uniform4f(u('uAngles'),...state.wheels);
    for(let i=0;i<4;i++){const a=state.attractors[i];gl.uniform4f(u('uAttr['+i+']'),a?.x??.5,a?.y??.5,a?1:0,0)}
    gl.drawArrays(gl.POINTS,0,state.mode==='sphere'?Math.min(7400,gpu.count):gpu.count);
  }
  function signal(key){
    const source=state.patch[key],v=audio.signal[source];
    return clamp(v*state.sensitivity*1.8,0,1);
  }
  function soundPoint(e){const b=sCanvas.getBoundingClientRect();return{x:e.clientX-b.left,y:e.clientY-b.top}}
  const pointers=new Map();
  sCanvas.addEventListener('pointerdown',e=>{
    const {x,y}=soundPoint(e),{w,h}=dims.sound;
    sCanvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x,y,lane:-1,lantern:-1,node:-1,wheel:-1});
    const ptr=pointers.get(e.pointerId);
    if(state.mode==='sphere'){
      const r=Math.hypot(x-w/2,y-h/2)/(Math.min(w,h)*.44);
      ptr.wheel=clamp(Math.round((r-.18)/.15),0,3);ptr.angle=Math.atan2(y-h/2,x-w/2);
      haptic(8);
    }else if(state.mode==='particles'){
      let idx=state.attractors.findIndex(a=>Math.hypot(a.x*w-x,a.y*h-y)<36);
      if(idx<0){if(state.attractors.length>=4)state.attractors.shift();state.attractors.push({x:x/w,y:y/h});idx=state.attractors.length-1}
      ptr.node=idx;audio.interact(idx,'chime');haptic(8);
    }else if(state.mode==='magnetics'){
      ptr.lantern=state.lanterns.findIndex(b=>Math.hypot(b.x-x,b.y-y)<31);
      if(ptr.lantern>=0){const b=state.lanterns[ptr.lantern];b.flash=1;audio.interact(b.color);haptic([9,12,9])}
    }else if(state.mode==='highway'){
      if(state.highwayControl==='glide')state.catcher=clamp(x/w,0,1);
      else{
        ptr.lane=clamp(Math.floor(x/w*5),0,4);state.laneHeld.add(ptr.lane);hitLane(ptr.lane);
      }
    }else{
      const r=clamp(Math.hypot(x-w/2,y-h/2)/(Math.min(w,h)*.45),.12,.86);
      state.motifs.push({type:state.motifType,r,a:Math.atan2(y-h/2,x-w/2)-state.elapsed*.08});
      if(state.motifs.length>18)state.motifs.shift();
      audio.interact(state.motifs.length%5);award(75,'WOVEN ✦',x,y);
    }
  });
  sCanvas.addEventListener('pointermove',e=>{
    const ptr=pointers.get(e.pointerId);if(!ptr)return;
    const {x,y}=soundPoint(e),{w,h}=dims.sound;
    if(state.mode==='sphere'&&ptr.wheel>=0){
      const a=Math.atan2(y-h/2,x-w/2);
      let d=a-ptr.angle;if(d>Math.PI)d-=TAU;if(d< -Math.PI)d+=TAU;
      state.wheels[ptr.wheel]+=d;
      if(ptr.wheel<3)state.wheels[ptr.wheel+1]-=d*.08;
      ptr.angle=a;
    }else if(state.mode==='particles'&&ptr.node>=0){
      const a=state.attractors[ptr.node];if(a){a.x=clamp(x/w,.04,.96);a.y=clamp(y/h,.04,.96)}
    }else if(state.mode==='magnetics'&&ptr.lantern>=0){
      const b=state.lanterns[ptr.lantern];b.vx+=(x-b.x)*.08;b.vy+=(y-b.y)*.08;
    }else if(state.mode==='highway'&&state.highwayControl==='glide')state.catcher=clamp(x/w,0,1);
    ptr.x=x;ptr.y=y;
  });
  function releasePointer(e){const ptr=pointers.get(e.pointerId);if(ptr?.lane>=0)state.laneHeld.delete(ptr.lane);pointers.delete(e.pointerId)}
  sCanvas.addEventListener('pointerup',releasePointer);sCanvas.addEventListener('pointercancel',releasePointer);
  function hitLane(lane){
    const note=state.notes.filter(n=>n.lane===lane&&!n.hit).sort((a,b)=>Math.abs(a.z-.14)-Math.abs(b.z-.14))[0];
    if(note&&Math.abs(note.z-.14)<.19){
      const d=Math.abs(note.z-.14);note.hit=true;
      const judgment=d<.055?'PERFECT ✦':d<.11?'GREAT':'GOOD';
      audio.interact(lane);award(d<.055?150:d<.11?100:60,judgment,(lane+.5)*dims.sound.w/5,dims.sound.h*.72);
    }else{audio.interact(lane);haptic(6)}
  }
  function background(c,w,h){const g=c.createRadialGradient(w/2,h/2,5,w/2,h/2,Math.max(w,h)*.65);g.addColorStop(0,'#21113c');g.addColorStop(1,'#060612');c.fillStyle=g;c.fillRect(0,0,w,h)}
  function drawSphere(t){
    const c=sctx,{w,h}=dims.sound,x=w/2,y=h/2,r=Math.min(w,h)*.43;
    if(gpu.available)c.clearRect(0,0,w,h);else background(c,w,h);
    const glass=c.createRadialGradient(x-r*.2,y-r*.25,4,x,y,r);
    glass.addColorStop(0,'#22e6ff33');glass.addColorStop(.6,'#9a4dff25');glass.addColorStop(.85,'#ff3fa428');glass.addColorStop(1,'#fff5d618');
    c.fillStyle=glass;c.beginPath();c.arc(x,y,r,0,TAU);c.fill();
    c.strokeStyle='#fff5d655';c.lineWidth=2;c.beginPath();c.arc(x,y,r,0,TAU);c.stroke();
    c.setLineDash([4,5]);c.strokeStyle='#e8c57488';c.beginPath();c.moveTo(x,y-r*.92);c.lineTo(x,y-r*.12);c.stroke();c.setLineDash([]);
    c.fillStyle='#fff5d6';c.beginPath();c.moveTo(x,y-r*.97);c.lineTo(x+7,y-r*.87);c.lineTo(x,y-r*.78);c.lineTo(x-7,y-r*.87);c.fill();
    let aligned=0;
    state.wheels.forEach((angle,i)=>{
      const ringR=r*(.18+i*.15),diff=Math.atan2(Math.sin(angle),Math.cos(angle));
      const lock=Math.abs(diff)<.13;if(lock)aligned++;
      const col=palettes.sakura[i];c.strokeStyle=lock?'#fae8b6':col;c.lineWidth=state.wheelActive===i?3:1.6;
      c.shadowColor=col;c.shadowBlur=13;c.beginPath();c.arc(x,y,ringR,0,TAU);c.stroke();
      const gx=x+Math.cos(-Math.PI/2+angle)*ringR,gy=y+Math.sin(-Math.PI/2+angle)*ringR;
      c.fillStyle=lock?'#fff6da':col;c.beginPath();c.arc(gx,gy,lock?7:6,0,TAU);c.fill();c.shadowBlur=0;
    });
    if(aligned===4&&!state.celebrate){state.celebrate=performance.now()+1700;state.solved++;audio.interact(state.solved%5,'chime');award(400,'HARMONIZED ✦',x,y-r*.6)}
    if(state.celebrate&&performance.now()>state.celebrate){state.celebrate=0;state.wheels=state.wheels.map(()=>Math.random()*TAU-3)}
    updateHud();
  }
  function drawParticles(t){
    const c=sctx,{w,h}=dims.sound;if(gpu.available)c.clearRect(0,0,w,h);else background(c,w,h);
    if(!gpu.available){for(let i=0;i<900;i++){const a=i*2.39996+t*.1,r=Math.sqrt(i/900)*Math.min(w,h)*.44;c.fillStyle=palettes.sakura[i%5]+'77';c.fillRect(w/2+Math.cos(a)*r,h/2+Math.sin(a)*r,2,2)}}
    state.attractors.forEach((a,i)=>{const x=a.x*w,y=a.y*h;c.setLineDash([4,4]);c.strokeStyle=palettes.sakura[i%5];c.lineWidth=1.5;c.beginPath();c.arc(x,y,20+audio.signal.bass*12,0,TAU);c.stroke();c.setLineDash([]);c.fillStyle='#fff6da';c.fillRect(x-3,y-3,6,6)});
    updateHud();
  }
  function drawLanterns(t,dt){
    const c=sctx,{w,h}=dims.sound;background(c,w,h);
    c.strokeStyle='#e8c57418';for(let r=60;r<Math.min(w,h)*.5;r+=65){c.beginPath();c.arc(w/2,h/2,r,0,TAU);c.stroke()}
    for(let i=0;i<state.lanterns.length;i++){
      const b=state.lanterns[i];b.flash*=.9;b.cool=Math.max(0,b.cool-dt);
      const pulled=[...pointers.values()].some(p=>p.lantern===i);
      if(!pulled){b.vx+=(w/2-b.x)*.0005;b.vy+=(h/2-b.y)*.0005}
      for(let j=i+1;j<state.lanterns.length;j++){
        const q=state.lanterns[j],dx=q.x-b.x,dy=q.y-b.y,dist=Math.max(1,Math.hypot(dx,dy));
        if(dist<100&&q.color===b.color){
          c.strokeStyle=palettes.sakura[b.color]+'88';c.lineWidth=1;c.beginPath();c.moveTo(b.x,b.y);c.lineTo(q.x,q.y);c.stroke();
          const pull=.018/dist;b.vx+=dx*pull;b.vy+=dy*pull;q.vx-=dx*pull;q.vy-=dy*pull;
        }
        if(dist<28){const push=(28-dist)*.05;b.vx-=dx/dist*push;b.vy-=dy/dist*push;q.vx+=dx/dist*push;q.vy+=dy/dist*push}
      }
      b.vx=clamp(b.vx*.985,-4,4);b.vy=clamp(b.vy*.985,-4,4);
      b.x=clamp(b.x+b.vx,24,w-24);b.y=clamp(b.y+b.vy,95,h-30);
      if(b.x<=24||b.x>=w-24)b.vx*=-.8;if(b.y<=95||b.y>=h-30)b.vy*=-.8;
      const col=palettes.sakura[b.color];
      c.save();c.translate(b.x,b.y);c.rotate(Math.atan2(b.vy,b.vx));
      for(let k=-1;k<=1;k++){c.strokeStyle=col+'88';c.beginPath();c.moveTo(-10,k*6);c.bezierCurveTo(-26,k*10+Math.sin(t*4+i)*6,-40,k*11,-50,k*14);c.stroke()}
      c.shadowColor=col;c.shadowBlur=13+b.flash*20;c.fillStyle='#09091b';c.strokeStyle=col;c.lineWidth=2;c.beginPath();c.arc(0,0,14+b.flash*3,0,TAU);c.fill();c.stroke();c.fillStyle=col;c.beginPath();c.arc(0,0,5,0,TAU);c.fill();c.restore();
    }
    if(performance.now()-(state.lastChord||0)>1300){
      for(let color=0;color<5;color++){const group=state.lanterns.filter(b=>b.color===color&&b.cool<=0);
        if(group.length<3)continue;
        const close=group.filter(b=>group.filter(q=>Math.hypot(q.x-b.x,q.y-b.y)<86).length>=3);
        if(close.length>=3){state.lastChord=performance.now();close.forEach(b=>{b.cool=3;b.flash=1;b.vx+=(Math.random()-.5)*3;b.vy+=(Math.random()-.5)*3});audio.interact(color,'chime');award(300,'COLOR CHORD ✦',close[0].x,close[0].y-26);break}
      }
    }
  }
  function drawHighway(t,dt){
    const c=sctx,{w,h}=dims.sound,horizon=h*.24,hitY=h*.83,top=w*.09,bottom=w*.98;
    const bg=c.createLinearGradient(0,0,0,h);bg.addColorStop(0,'#060513');bg.addColorStop(.25,'#2c1148');bg.addColorStop(1,'#070715');c.fillStyle=bg;c.fillRect(0,0,w,h);
    c.fillStyle='#f1b86c33';c.beginPath();c.arc(w/2,horizon,Math.min(w,h)*.12,Math.PI,TAU);c.fill();
    c.fillStyle='#0b0920';c.beginPath();c.moveTo(w/2-top/2,horizon);c.lineTo(w/2+top/2,horizon);c.lineTo(w/2+bottom/2,h);c.lineTo(w/2-bottom/2,h);c.fill();
    for(let i=0;i<=5;i++){let f=i/5-.5;c.strokeStyle=i===0||i===5?'#e8c574':'#9a4dff88';c.lineWidth=i===0||i===5?2:1;c.beginPath();c.moveTo(w/2+f*top,horizon);c.lineTo(w/2+f*bottom,h);c.stroke()}
    const speed=(state.difficulty==='Zen'?.29:state.difficulty==='Master'?.62:.42)*(state.bpm/76);
    if(!audio.playing&&t-(state.lastIdleNote||0)>60/state.bpm*.8){state.lastIdleNote=t;spawnNote(Math.floor(Math.random()*5))}
    for(const n of state.notes){n.z-=dt*speed;const p=Math.pow(clamp(1-n.z/1.2,0,1),2.3),y=horizon+(h-horizon)*p,x=w/2+((n.lane+.5)/5-.5)*(top+(bottom-top)*p);
      if(state.highwayControl==='glide'&&!n.hit&&Math.abs(n.z-.14)<.09&&Math.abs(state.catcher-(n.lane+.5)/5)<.12){n.hit=true;audio.interact(n.lane);award(120,'PERFECT ✦',x,hitY)}
      if(!n.hit&&n.z<-.04){n.hit=true;state.combo=0;state.feedback={label:'MISS',x,y:hitY-36,until:performance.now()+400};updateHud()}
      if(!n.hit){const col=palettes.sakura[n.lane];c.fillStyle=col;c.shadowColor=col;c.shadowBlur=15;c.beginPath();c.ellipse(x,y,4+p*13,3+p*8,0,0,TAU);c.fill();c.shadowBlur=0}
    }state.notes=state.notes.filter(n=>n.z>-.25);
    c.shadowColor='#e8c574';c.shadowBlur=12;c.strokeStyle='#e8c574';c.lineWidth=2.5;c.beginPath();c.moveTo(w*.02,hitY);c.lineTo(w*.98,hitY);c.stroke();c.shadowBlur=0;
    for(let i=0;i<5;i++){const x=(i+.5)*w/5;c.fillStyle=state.laneHeld.has(i)?palettes.sakura[i]+'aa':palettes.sakura[i]+'44';c.strokeStyle=palettes.sakura[i];c.beginPath();c.ellipse(x,hitY,w*.075,16,0,0,TAU);c.fill();c.stroke()}
    if(state.highwayControl==='glide'){c.fillStyle='#fff6da';c.shadowColor='#22e6ff';c.shadowBlur=18;c.beginPath();c.ellipse(state.catcher*w,hitY,w*.08,14,0,0,TAU);c.fill();c.shadowBlur=0}
    updateHud();
  }
  function motif(c,type,size,col){
    c.strokeStyle=col;c.fillStyle=col+'55';c.lineWidth=1.5;c.beginPath();
    if(type==='sakura'){for(let i=0;i<5;i++){const a=i*TAU/5;c.moveTo(0,0);c.ellipse(Math.cos(a)*size*.55,Math.sin(a)*size*.55,size*.5,size*.22,a,0,TAU)}}
    else if(type==='torii'){c.moveTo(-size,-size*.6);c.quadraticCurveTo(0,-size*.35,size,-size*.6);c.moveTo(-size*.7,-size*.25);c.lineTo(size*.7,-size*.25);c.moveTo(-size*.5,-size*.5);c.lineTo(-size*.5,size*.7);c.moveTo(size*.5,-size*.5);c.lineTo(size*.5,size*.7)}
    else if(type==='koi'){c.ellipse(0,0,size*.8,size*.4,.3,0,TAU);c.moveTo(-size*.7,0);c.lineTo(-size*1.1,-size*.5);c.lineTo(-size*1.1,size*.5)}
    else if(type==='fan'){c.moveTo(0,size*.55);c.arc(0,size*.55,size,-Math.PI*.85,-Math.PI*.15);c.closePath()}
    else if(type==='wave'){for(let i=1;i<=3;i++){c.moveTo(i*size*.3,0);c.arc(0,size*.25,i*size*.3,Math.PI,TAU)}}
    else c.ellipse(0,0,size*.45,size*.7,0,0,TAU);
    c.fill();c.stroke();
  }
  function drawKaleido(t){
    const c=sctx,{w,h}=dims.sound,x=w/2,y=h/2,r=Math.min(w,h)*.42;
    background(c,w,h);c.save();c.translate(x,y);c.rotate(state.motion?t*.08:0);
    const folds=state.kaleidoFolds;
    for(let f=0;f<folds;f++){c.save();c.rotate(f*TAU/folds);c.strokeStyle='#e8c5741e';c.beginPath();c.moveTo(0,0);c.lineTo(r,0);c.stroke();
      for(const m of state.motifs)for(const flip of [1,-1]){
        c.save();c.scale(1,flip);c.rotate(m.a);c.translate(m.r*r,0);c.shadowColor=palettes.sakura[f%5];c.shadowBlur=8;motif(c,m.type,12+signal('size')*8,palettes.sakura[f%5]);c.restore();
      }c.restore();
    }c.restore();updateHud();
  }
  function renderSound(t,dt){
    const gpuMode=state.mode==='sphere'||state.mode==='particles';
    glCanvas.style.display=gpuMode?'block':'none';
    if(gpuMode)renderGpu(t);
    if(state.mode==='sphere')drawSphere(t);
    else if(state.mode==='particles')drawParticles(t);
    else if(state.mode==='magnetics')drawLanterns(t,dt);
    else if(state.mode==='highway')drawHighway(t,dt);
    else drawKaleido(t);
    const f=state.feedback;if(f&&performance.now()<f.until){sctx.save();sctx.textAlign='center';sctx.font='700 21px Cinzel,Georgia,serif';sctx.fillStyle='#fae8b6';sctx.shadowColor='#ff3fa4';sctx.shadowBlur=14;sctx.globalAlpha=(f.until-performance.now())/850;sctx.fillText(f.label,f.x,f.y);sctx.restore()}
  }
  function metrics(dt){
    const sig=audio.signal;sig.beat*=Math.pow(.91,dt*60);
    if(audio.ctx&&(audio.playing||audio.uploadedPlaying||audio.loopsPlaying)){
      audio.analyser.getByteFrequencyData(audio.freq);
      const bins=audio.freq;
      for(const [key,start,end] of [['bass',0,12],['mid',12,70],['high',70,190]]){
        let sum=0;for(let i=start;i<end;i++)sum+=bins[i];
        sig[key]=sig[key]*.7+(sum/(end-start)/255)*.3;
      }
    }else for(const key of ['bass','mid','high'])sig[key]*=.92;
  }
  let previous=0;
  function frame(ts){
    const dt=previous?clamp((ts-previous)/1000,0,.05):.016;previous=ts;
    if(document.visibilityState==='visible'){
      metrics(dt);if(state.motion)state.elapsed+=dt;
      if(state.spin&&state.motion)state.angle+=state.rotation*dt*.55;
      if(state.view==='pattern')renderPattern(state.elapsed);
      else renderSound(state.elapsed,dt);
    }
    requestAnimationFrame(frame);
  }
  function loadConfig(){
    const raw=new URL(location.href).searchParams.get('cfg');if(!raw||raw.length>1000)return;
    try{
      const cfg=JSON.parse(atob(raw));
      if(palettes[cfg.palette])selectControl('palette',cfg.palette);
      if(['sakura','lotus','kiku','peony','origami'].includes(cfg.shape))selectControl('shape',cfg.shape);
      if(Number.isInteger(cfg.petals)&&cfg.petals>=5&&cfg.petals<=24){$('#petals').value=cfg.petals;$('#petals').dispatchEvent(new Event('input'))}
      if(Number.isInteger(cfg.layers)&&cfg.layers>=1&&cfg.layers<=5){$('#layers').value=cfg.layers;$('#layers').dispatchEvent(new Event('input'))}
      if(presets[cfg.preset])setPreset(cfg.preset);
      if(modeInfo[cfg.mode])setMode(cfg.mode);
    }catch{toast('Shared settings could not be read')}
  }
  setMode('sphere');loadConfig();requestAnimationFrame(()=>{resize();requestAnimationFrame(frame)});
})();
