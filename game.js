(() => {
  'use strict';
  const canvas = document.getElementById('world');
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas rendering is unavailable.');
  const ui = Object.fromEntries(['speedValue','speedMeter','timerValue','airValue','progressText','progressFill','introPanel','startButton','checkpointToast','crashOverlay','finishPanel','finishTime','finishAir','replayButton','soundButton'].map(id => [id, document.getElementById(id)]));
  const keys = new Set(), touch = { throttle: false, brake: false, lean: false };
  const courseEnd = 31.5, gaps = [[11.7,13.2],[23.25,24.25]];
  const checkpoints = [8.2,17.1,25.9];
  let width = 0, height = 0, scale = 80, dpr = 1, lastFrame = 0, audio = null, oscillator = null, gain = null;
  const game = { started:false, finished:false, crashed:false, crashTime:0, x:0, z:0, vz:0, speed:0, lean:0, leanVelocity:0, grounded:true, air:0, bestAir:0, time:0, lastCheckpoint:0, checkpointToast:0, spin:0, wobble:0 };
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const mix=(a,b,t)=>a+(b-a)*t;
  const inGap=x=>gaps.some(([a,b])=>x>=a&&x<=b);
  function surface(x){
    const pieces=[[-6,0,0],[0,4,0],[4,6,0,1.05],[6,9,1.05],[9,11.65,1.05,2.85],[13.2,15,2.85,1.35],[15,19,1.35],[19,21,1.35,3.55],[21,23.2,3.55],[24.25,26,3.55,0.65],[26,31.5,0.65],[31.5,37,0]];
    for(const [a,b,za,zb] of pieces) if(x>=a&&x<=b) return zb===undefined?za:mix(za,zb,(x-a)/(b-a));
    if(x< -6)return 0;
    return 0;
  }
  function slope(x){return (surface(x+.035)-surface(x-.035))/.07;}
  function resize(){
    const rect=canvas.getBoundingClientRect(); width=rect.width; height=rect.height; dpr=Math.min(window.devicePixelRatio||1,2);
    canvas.width=Math.round(width*dpr); canvas.height=Math.round(height*dpr); ctx.setTransform(dpr,0,0,dpr,0,0);
    scale=Math.min(width/12.7,height/8.5); scale=clamp(scale,27,118);
  }
  window.addEventListener('resize',resize,{passive:true}); resize();
  function project(x,y,z,cameraX){return {x:width*.30+(x-cameraX)*scale*.866-y*scale*.866,y:height*.50+(x-cameraX)*scale*.5+y*scale*.5-z*scale};}
  function pathPoly(points,fill,stroke=null,line=1){ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y);ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=line;ctx.stroke()}}
  function roundedRect(x,y,w,h,r,fill){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill()}
  function drawSky(now){
    const sky=ctx.createLinearGradient(0,0,0,height);sky.addColorStop(0,'#1c3037');sky.addColorStop(.38,'#50656a');sky.addColorStop(.67,'#e28b68');sky.addColorStop(1,'#24302e');ctx.fillStyle=sky;ctx.fillRect(0,0,width,height);
    const sunX=width*.73,sunY=height*.36,sunR=Math.min(width,height)*.09;
    const halo=ctx.createRadialGradient(sunX,sunY,2,sunX,sunY,sunR*2.7);halo.addColorStop(0,'rgba(255,195,126,.38)');halo.addColorStop(1,'rgba(255,169,114,0)');ctx.fillStyle=halo;ctx.fillRect(sunX-sunR*3,sunY-sunR*3,sunR*6,sunR*6);
    ctx.fillStyle='#ffcf99';ctx.beginPath();ctx.arc(sunX,sunY,sunR,0,Math.PI*2);ctx.fill();
    for(let layer=0;layer<3;layer++){
      const base=height*(.47+layer*.095), amp=height*(.12+layer*.025), shift=(game.x*.035*(layer+1))%width;
      ctx.beginPath();ctx.moveTo(0,height);ctx.lineTo(0,base);
      for(let x=0;x<=width+12;x+=12){const xx=x;const n=Math.sin((xx+shift+layer*91)/(width*.12))*amp*.44+Math.sin((xx-shift*.4+31)/(width*.052))*amp*.19+Math.sin((xx+layer*70)/(width*.027))*amp*.08;ctx.lineTo(xx,base+n)}
      ctx.lineTo(width,height);ctx.closePath();ctx.fillStyle=['#68716c','#424e49','#283531'][layer];ctx.fill();
      if(layer===0){ctx.strokeStyle='rgba(255,205,158,.13)';ctx.lineWidth=1;ctx.stroke()}
    }
    const haze=ctx.createLinearGradient(0,height*.44,0,height*.75);haze.addColorStop(0,'rgba(255,186,139,0)');haze.addColorStop(1,'rgba(233,142,107,.18)');ctx.fillStyle=haze;ctx.fillRect(0,height*.4,width,height*.4);
    const starAlpha=.2+Math.sin(now*.0003)*.06;ctx.fillStyle=`rgba(255,243,210,${starAlpha})`;
    for(let i=0;i<34;i++){const x=((i*197+73)%Math.max(1,width)),y=(i*83+21)%(height*.30);ctx.fillRect(x,y,1.2,1.2)}
  }
  function drawPine(x,y,z,cameraX,variant=0){
    const p=project(x,y,z,cameraX), h=scale*(.48+(variant%4)*.085), w=h*.3;
    ctx.fillStyle='rgba(12,21,20,.25)';ctx.beginPath();ctx.ellipse(p.x+5,p.y+4,w*1.25,h*.11,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#283b35';ctx.fillRect(p.x-2,p.y-h*.19,4,h*.25);
    for(let i=0;i<3;i++){const yy=p.y-h*(.28+i*.23),ww=w*(1-i*.19);ctx.beginPath();ctx.moveTo(p.x,yy-h*.45);ctx.lineTo(p.x-ww,yy+h*.1);ctx.lineTo(p.x+ww,yy+h*.1);ctx.closePath();ctx.fillStyle=i===0?'#34483f':i===1?'#293d35':'#20352f';ctx.fill()}
  }
  function drawLandscape(cameraX){
    for(let i=-10;i<45;i++){const wx=i*1.38+((i%3)*.23);drawPine(wx,3.7,0,cameraX,i)}
    for(let i=-8;i<42;i+=2){const wx=i*1.5+1;drawPine(wx,-3.1,-.15,cameraX,i+2)}
    for(let i=4;i<34;i+=7){const p=project(i,-2.5,surface(i),cameraX);ctx.fillStyle='rgba(255,199,116,.9)';ctx.beginPath();ctx.arc(p.x,p.y-scale*.42,2.2,0,Math.PI*2);ctx.fill();const g=ctx.createRadialGradient(p.x,p.y-scale*.42,0,p.x,p.y-scale*.42,17);g.addColorStop(0,'rgba(255,184,100,.32)');g.addColorStop(1,'rgba(255,184,100,0)');ctx.fillStyle=g;ctx.fillRect(p.x-17,p.y-scale*.42-17,34,34)}
  }
  function roadExists(x){return !inGap(x)&&x>-6&&x<courseEnd+1}
  function drawTrack(cameraX){
    const near=cameraX-7,far=cameraX+17,step=.24;
    for(let x=near;x<far;x+=step){const mid=x+step*.5;if(!roadExists(mid))continue;
      const x0=x,x1=x+step,z0=surface(x0),z1=surface(x1),w=1.12;
      const a=project(x0,-w,z0,cameraX),b=project(x1,-w,z1,cameraX),c=project(x1,w,z1,cameraX),d=project(x0,w,z0,cameraX);
      const down=project(0,0,-.16,cameraX).y-project(0,0,0,cameraX).y;
      pathPoly([a,b,{x:b.x,y:b.y+down},{x:a.x,y:a.y+down}],'#413c35');
      pathPoly([c,d,{x:d.x,y:d.y+down},{x:c.x,y:c.y+down}],'#322f2c');
      pathPoly([a,b,c,d],Math.floor(mid*5)%4===0?'#69665b':'#605f56');
      if(Math.floor(mid*2)%7===0){const m1=project(mid,-.025,surface(mid)+.012,cameraX),m2=project(mid+.13,-.025,surface(mid+.13)+.012,cameraX);pathPoly([m1,m2,{x:m2.x+2,y:m2.y+1},{x:m1.x+2,y:m1.y+1}],'rgba(235,211,167,.62)')}
      // Painted ochre edge and narrow steel rail posts.
      const edgeA=project(x0,-w,z0+.025,cameraX),edgeB=project(x1,-w,z1+.025,cameraX),edgeC=project(x1,w,z1+.025,cameraX),edgeD=project(x0,w,z0+.025,cameraX);
      ctx.strokeStyle='#d5a35f';ctx.lineWidth=Math.max(1.1,scale*.019);ctx.beginPath();ctx.moveTo(edgeA.x,edgeA.y);ctx.lineTo(edgeB.x,edgeB.y);ctx.moveTo(edgeD.x,edgeD.y);ctx.lineTo(edgeC.x,edgeC.y);ctx.stroke();
      if(Math.floor(mid*1.8)%5===0){
        for(const side of [-w,w]){const p=project(mid,side,surface(mid),cameraX),q=project(mid,side,surface(mid)+.34,cameraX);ctx.strokeStyle='#ac9770';ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();ctx.fillStyle='#dbc292';ctx.beginPath();ctx.arc(q.x,q.y,1.3,0,Math.PI*2);ctx.fill()}
      }
    }
    // A few sturdy piers make the elevated trail read as a constructed course.
    for(let x=Math.ceil(near/2)*2;x<far;x+=2){if(!roadExists(x))continue;const z=surface(x);if(z<.8)continue;for(const y of [-.78,.78]){const top=project(x,y,z-.12,cameraX),bottom=project(x,y,-.55,cameraX);ctx.fillStyle='#393d37';ctx.beginPath();ctx.moveTo(top.x-3,top.y);ctx.lineTo(top.x+3,top.y);ctx.lineTo(bottom.x+5,bottom.y);ctx.lineTo(bottom.x-5,bottom.y);ctx.closePath();ctx.fill();ctx.strokeStyle='rgba(207,190,154,.25)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(top.x,top.y);ctx.lineTo(bottom.x,bottom.y);ctx.stroke()}}
    // Hazard flags at the takeoff and landing edges.
    for(const x of [11.65,13.2,23.2,24.25]){const p=project(x,-1.18,surface(x),cameraX);ctx.strokeStyle='#e3c18d';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x,p.y-scale*.38);ctx.stroke();ctx.fillStyle='#ff713d';ctx.beginPath();ctx.moveTo(p.x,p.y-scale*.38);ctx.lineTo(p.x+scale*.12,p.y-scale*.32);ctx.lineTo(p.x,p.y-scale*.26);ctx.fill()}
    const finish=project(courseEnd,-1.25,surface(courseEnd),cameraX);
    if(finish.x>-80&&finish.x<width+80){ctx.strokeStyle='#e9e0ca';ctx.lineWidth=2;const top=project(courseEnd,-1.25,surface(courseEnd)+2.2,cameraX),bot=project(courseEnd,-1.25,surface(courseEnd),cameraX);ctx.beginPath();ctx.moveTo(top.x,top.y);ctx.lineTo(bot.x,bot.y);ctx.stroke();for(let i=0;i<5;i++){ctx.fillStyle=i%2?'#1e2926':'#f1e8d6';ctx.fillRect(top.x-3+i*6,top.y+i*6,6,6)}}
  }
  function drawTrackSide(cameraX){
    // Low foreground rock silhouettes and sparse tufts add depth without obscuring the road.
    ctx.fillStyle='#202b28';ctx.beginPath();ctx.moveTo(0,height*.91);
    for(let x=0;x<=width+30;x+=30){const y=height*(.84+Math.sin(x*.027+game.x*.17)*.025+Math.sin(x*.061)*.014);ctx.lineTo(x,y)}
    ctx.lineTo(width,height);ctx.lineTo(0,height);ctx.closePath();ctx.fill();
    for(let i=-12;i<45;i+=2){const wx=i*1.4,p=project(wx,-2.8,-.25,cameraX);ctx.fillStyle='#1b2824';ctx.beginPath();ctx.ellipse(p.x,p.y+4,scale*.2,scale*.09,(i%3)*.16,0,Math.PI*2);ctx.fill();if(i%4===0){ctx.strokeStyle='#79806d';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x+3,p.y-scale*.12);ctx.lineTo(p.x+5,p.y);ctx.stroke()}}
  }
  function drawBike(cameraX,now){
    const wheelZ=game.z+(game.grounded?0:Math.min(.2,Math.max(0,game.z-surface(game.x))));
    const center=project(game.x,0,wheelZ+.34,cameraX),shadow=project(game.x,0,surface(game.x)+.025,cameraX);
    const altitude=Math.max(0,wheelZ-surface(game.x));ctx.fillStyle=`rgba(12,18,16,${Math.max(.13,.38-altitude*.06)})`;ctx.beginPath();ctx.ellipse(shadow.x+scale*.14,shadow.y+scale*.12,scale*(.48-altitude*.025),scale*.13,0,0,Math.PI*2);ctx.fill();
    const lean=game.lean, roadAngle=Math.atan(slope(game.x)*.5), tilt=clamp(roadAngle+lean,-.8,.8);
    ctx.save();ctx.translate(center.x,center.y);ctx.rotate(tilt);
    const s=scale*.75;
    // Spinning, knobby tires with spokes.
    for(const wx of [-.58,.57]){
      ctx.save();ctx.translate(wx*s,0);ctx.rotate(game.spin*(wx<0?1:-1));ctx.fillStyle='#171d1c';ctx.beginPath();ctx.arc(0,0,.285*s,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#a5a18e';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,.215*s,0,Math.PI*2);ctx.stroke();ctx.strokeStyle='rgba(220,214,192,.75)';ctx.lineWidth=1;
      for(let j=0;j<8;j++){const a=j*Math.PI/4;ctx.beginPath();ctx.moveTo(Math.cos(a)*.045*s,Math.sin(a)*.045*s);ctx.lineTo(Math.cos(a)*.2*s,Math.sin(a)*.2*s);ctx.stroke()}
      ctx.fillStyle='#e4d8bd';ctx.beginPath();ctx.arc(0,0,.055*s,0,Math.PI*2);ctx.fill();ctx.restore();
    }
    // Fork, swingarm, frame and engine block.
    ctx.strokeStyle='#d8d1bc';ctx.lineWidth=3.2;ctx.beginPath();ctx.moveTo(-.52*s,-.02*s);ctx.lineTo(-.22*s,-.55*s);ctx.lineTo(.38*s,-.03*s);ctx.lineTo(-.42*s,-.02*s);ctx.stroke();ctx.beginPath();ctx.moveTo(.48*s,-.03*s);ctx.lineTo(.26*s,-.52*s);ctx.lineTo(.52*s,-.66*s);ctx.stroke();
    ctx.fillStyle='#b9b29f';ctx.beginPath();ctx.moveTo(-.24*s,-.12*s);ctx.lineTo(.21*s,-.12*s);ctx.lineTo(.3*s,.05*s);ctx.lineTo(-.22*s,.1*s);ctx.closePath();ctx.fill();
    ctx.fillStyle='#f16b3f';ctx.beginPath();ctx.moveTo(-.36*s,-.56*s);ctx.lineTo(.2*s,-.64*s);ctx.lineTo(.38*s,-.49*s);ctx.lineTo(.12*s,-.38*s);ctx.lineTo(-.27*s,-.39*s);ctx.closePath();ctx.fill();
    ctx.fillStyle='#272e2b';ctx.beginPath();ctx.roundRect(-.12*s,-.25*s,.35*s,.27*s,.05*s);ctx.fill();
    ctx.fillStyle='#e8dfcb';ctx.beginPath();ctx.moveTo(-.38*s,-.64*s);ctx.lineTo(.08*s,-.69*s);ctx.lineTo(.27*s,-.63*s);ctx.lineTo(.13*s,-.58*s);ctx.lineTo(-.33*s,-.56*s);ctx.closePath();ctx.fill();
    // Rider's legs, jacket, arm and helmet.
    ctx.strokeStyle='#27312d';ctx.lineWidth=7;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-.13*s,-.68*s);ctx.lineTo(-.34*s,-.39*s);ctx.lineTo(-.08*s,-.18*s);ctx.stroke();
    ctx.fillStyle='#d75e3b';ctx.beginPath();ctx.moveTo(-.22*s,-1.05*s);ctx.lineTo(.05*s,-1.12*s);ctx.lineTo(.2*s,-.88*s);ctx.lineTo(.04*s,-.65*s);ctx.lineTo(-.2*s,-.7*s);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#e7d4b8';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(.08*s,-.99*s);ctx.lineTo(.38*s,-.72*s);ctx.lineTo(.54*s,-.67*s);ctx.stroke();
    ctx.fillStyle='#171f1d';ctx.beginPath();ctx.arc(-.01*s,-1.19*s,.205*s,0,Math.PI*2);ctx.fill();ctx.fillStyle='#d9e3ca';ctx.beginPath();ctx.ellipse(.09*s,-1.18*s,.13*s,.052*s,-.1,0,Math.PI*2);ctx.fill();
    ctx.restore();
    if(game.started&&!game.crashed&&Math.random()<.12&&game.speed>6){const puff=project(game.x-.7,-.1,wheelZ-.05,cameraX);ctx.fillStyle='rgba(226,177,128,.22)';ctx.beginPath();ctx.arc(puff.x,puff.y,scale*(.035+Math.random()*.045),0,Math.PI*2);ctx.fill()}
  }

  function crash(){
    if(game.crashed||game.finished)return;
    game.crashed=true;game.crashTime=performance.now();game.speed=0;game.vz=0;
    ui.crashOverlay.classList.add('show');
    setTimeout(()=>{
      const cp=checkpoints[game.lastCheckpoint-1]??0;
      game.x=cp;game.z=surface(game.x);game.speed=0;game.lean=0;game.leanVelocity=0;game.vz=0;game.grounded=true;game.air=0;game.crashed=false;
      ui.crashOverlay.classList.remove('show');
    },900);
  }

  function update(dt,now){
    if(!game.started||game.finished||game.crashed)return;
    game.time+=dt;
    const throttle=keys.has('w')||keys.has('arrowup')||touch.throttle;
    const brake=keys.has('s')||keys.has('arrowdown')||touch.brake;
    const lean=keys.has('a')||keys.has('arrowleft')||touch.lean?1:(keys.has('d')||keys.has('arrowright')?-1:0);

    if(throttle)game.speed+=dt*7.8;else game.speed-=dt*1.15;
    if(brake)game.speed-=dt*12.5;
    game.speed=clamp(game.speed,0,14.5);

    game.leanVelocity+=(lean*.95-game.lean)*dt*6.5;game.leanVelocity*=Math.pow(.04,dt);game.lean+=game.leanVelocity;
    game.lean=clamp(game.lean,-1,1);

    if(game.grounded){
      game.z=surface(game.x);
      const hill=slope(game.x);
      if(hill<-.12&&game.speed>5.2&&lean>0)game.vz=Math.max(game.vz,game.speed*.23);
      game.speed+=hill*dt*2.2;
    }else{
      game.vz-=9.8*dt;game.z+=game.vz*dt;game.air+=dt;
      if(game.z<=surface(game.x)){game.z=surface(game.x);game.vz=0;game.grounded=true;if(game.air>.12){game.bestAir=Math.max(game.bestAir,game.air)}game.air=0}
    }

    game.x+=game.speed*dt;game.spin+=game.speed*dt*1.8;

    if(inGap(game.x)&&game.grounded){game.grounded=false;game.vz=Math.max(game.vz,1.4)}
    if(game.grounded&&game.z<surface(game.x)-.04)game.grounded=false;
    if(!roadExists(game.x)){if(game.z<surface(game.x)-1.35||game.x>courseEnd+2)crash()}
    if(!game.grounded&&game.lean>.78&&game.air>.75)crash();

    checkpoints.forEach((cp,index)=>{if(game.x>=cp&&game.lastCheckpoint===index){game.lastCheckpoint=index+1;showCheckpoint(index+1)}});
    if(game.x>=courseEnd&&!game.finished)finish();
  }

  function showCheckpoint(number){
    const label=ui.checkpointToast.querySelector('span:last-child');if(label)label.innerHTML=`CHECKPOINT ${number}<br><b>LOCKED IN</b>`;
    ui.checkpointToast.classList.add('show');clearTimeout(showCheckpoint.timer);showCheckpoint.timer=setTimeout(()=>ui.checkpointToast.classList.remove('show'),1800);
  }
  function formatTime(seconds){const m=Math.floor(seconds/60),s=Math.floor(seconds%60),cs=Math.floor((seconds%1)*100);return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(cs).padStart(2,'0')}`}
  function finish(){game.finished=true;game.speed=0;ui.finishTime.textContent=formatTime(game.time);ui.finishAir.textContent=`${game.bestAir.toFixed(1)} SEC`;ui.finishPanel.hidden=false}
  function reset(){game.started=true;game.finished=false;game.crashed=false;game.x=0;game.z=surface(0);game.vz=0;game.speed=0;game.lean=0;game.leanVelocity=0;game.grounded=true;game.air=0;game.bestAir=0;game.time=0;game.lastCheckpoint=0;game.spin=0;ui.finishPanel.hidden=true;ui.introPanel.classList.add('is-hidden')}

  function updateUI(){
    const kmh=Math.round(game.speed*3.6);ui.speedValue.textContent=String(kmh).padStart(2,'0');ui.speedMeter.style.width=`${clamp(kmh/52*100,0,100)}%`;ui.timerValue.textContent=formatTime(game.time);ui.airValue.innerHTML=`${game.bestAir.toFixed(1)} <small>SEC</small>`;
    const progress=clamp(game.x/courseEnd*100,0,100);ui.progressText.textContent=`${String(Math.round(progress)).padStart(2,'0')}%`;ui.progressFill.style.width=`${progress}%`;
    ['checkpoint1','checkpoint2','checkpoint3'].forEach((id,index)=>{document.getElementById(id).style.background=game.lastCheckpoint>=index+1?'#d8f16a':''});
  }

  function initAudio(){if(audio)return;audio=new (window.AudioContext||window.webkitAudioContext)();oscillator=audio.createOscillator();gain=audio.createGain();oscillator.type='sawtooth';oscillator.frequency.value=55;gain.gain.value=.018;oscillator.connect(gain);gain.connect(audio.destination);oscillator.start()}
  function toggleSound(){if(!audio)initAudio();if(audio.state==='suspended')audio.resume();const muted=ui.soundButton.dataset.muted==='true';ui.soundButton.dataset.muted=String(!muted);ui.soundButton.querySelector('.sound-label').textContent=!muted?'SOUND ON':'SOUND OFF';if(gain)gain.gain.value=!muted?.018:0}

  window.addEventListener('keydown',e=>{const k=e.key.toLowerCase();keys.add(k);if(['arrowup','arrowdown','arrowleft','arrowright',' ','w','a','s','d'].includes(k))e.preventDefault()},{passive:false});
  window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()),{passive:true});
  document.querySelectorAll('[data-control]').forEach(button=>{const control=button.dataset.control;const on=e=>{e.preventDefault();touch[control]=true;button.classList.add('active')};const off=e=>{e.preventDefault();touch[control]=false;button.classList.remove('active')};button.addEventListener('pointerdown',on);button.addEventListener('pointerup',off);button.addEventListener('pointercancel',off);button.addEventListener('pointerleave',off)});
  ui.startButton.addEventListener('click',()=>{reset();initAudio()});ui.replayButton.addEventListener('click',()=>reset());ui.soundButton.addEventListener('click',toggleSound);

  function frame(now){
    const dt=Math.min(.033,lastFrame?(now-lastFrame)/1000:.016);lastFrame=now;
    update(dt,now);updateUI();
    const cameraX=game.started?clamp(game.x-3,-4,25):2.5;
    drawSky(now);drawLandscape(cameraX);drawTrack(cameraX);drawTrackSide(cameraX);drawBike(cameraX,now);
    if(oscillator&&game.started&&!game.crashed&&!game.finished)oscillator.frequency.setTargetAtTime(48+game.speed*7,audio.currentTime,.08);
    requestAnimationFrame(frame);
  }
  game.z=surface(0);requestAnimationFrame(frame);
})();
