(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const cashEl = document.getElementById("cash");
  const scoreEl = document.getElementById("score");
  const wantedEl = document.getElementById("wanted");
  const missionEl = document.getElementById("missionText");
  const statusEl = document.getElementById("statusText");
  const toastEl = document.getElementById("toast");
  const helpPanel = document.getElementById("helpPanel");
  document.getElementById("helpBtn").onclick = () => helpPanel.classList.remove("hidden");
  document.getElementById("closeHelp").onclick = () => helpPanel.classList.add("hidden");

  const W = 4200, H = 3000;
  const keys = {};
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const lerp=(a,b,t)=>a+(b-a)*t;
  const rand=(a,b)=>a+Math.random()*(b-a);
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

  addEventListener("keydown", e => {
    keys[e.key.toLowerCase()] = true;
    if (e.key === "Escape") helpPanel.classList.add("hidden");
    if (e.key.toLowerCase() === "r") resetPlayer();
  });
  addEventListener("keyup", e => keys[e.key.toLowerCase()] = false);

  document.querySelectorAll("[data-key]").forEach(btn=>{
    const k=btn.dataset.key;
    const down=e=>{e.preventDefault();keys[k]=true};
    const up=e=>{e.preventDefault();keys[k]=false};
    btn.addEventListener("pointerdown",down);
    btn.addEventListener("pointerup",up);
    btn.addEventListener("pointercancel",up);
    btn.addEventListener("pointerleave",up);
  });

  function toast(msg){
    toastEl.textContent=msg;
    toastEl.classList.add("show");
    clearTimeout(toast._t);
    toast._t=setTimeout(()=>toastEl.classList.remove("show"),1800);
  }

  const roads = [];
  const roadW=170;
  for(let x=260;x<W;x+=520) roads.push({x:x-roadW/2,y:0,w:roadW,h:H,vertical:true});
  for(let y=220;y<H;y+=470) roads.push({x:0,y:y-roadW/2,w:W,h:roadW,vertical:false});

  const buildings=[];
  for(let gx=0;gx<8;gx++){
    for(let gy=0;gy<7;gy++){
      const bx=gx*520+115, by=gy*470+100;
      const bw=260+((gx*37+gy*19)%90), bh=230+((gx*23+gy*29)%75);
      if(bx+bw<W && by+bh<H) buildings.push({x:bx,y:by,w:bw,h:bh,t:(gx+gy)%4});
    }
  }

  const parks=[
    {x:2820,y:1880,w:420,h:310},
    {x:745,y:1550,w:300,h:270}
  ];

  function solidAt(x,y,r=10){
    if(x<r||y<r||x>W-r||y>H-r) return true;
    for(const b of buildings){
      if(x+r>b.x && x-r<b.x+b.w && y+r>b.y && y-r<b.y+b.h) return true;
    }
    return false;
  }

  const player={x:320,y:310,r:13,angle:0,onFoot:true,car:null,health:100};
  const camera={x:0,y:0};
  let cash=0, score=0, wanted=0, wantedDecay=0, last=performance.now();

  const carColors=["#d64c4c","#4d7fd6","#e0b949","#55a56f","#b86ed1","#e7e7e7","#333941"];
  const cars=[];
  const police=[];

  function makeCar(x,y,angle,ai=true,color=null){
    return {
      x,y,angle,speed:0,w:34,h:62,ai,color:color||carColors[Math.floor(Math.random()*carColors.length)],
      occupied:false,turnTimer:rand(.5,2),max:ai?rand(75,110):185,health:100
    };
  }

  // Parked cars
  for(let i=0;i<38;i++){
    let c;
    do c=makeCar(rand(160,W-160),rand(130,H-130),Math.random()<.5?0:Math.PI/2,false);
    while(solidAt(c.x,c.y,30));
    cars.push(c);
  }
  // Traffic cars, placed on roads
  for(let i=0;i<42;i++){
    const vr=Math.random()<.5;
    if(vr){
      const road=roads.filter(r=>r.vertical)[Math.floor(Math.random()*roads.filter(r=>r.vertical).length)];
      const lane=road.x+road.w*(Math.random()<.5?.34:.66);
      cars.push(makeCar(lane,rand(0,H),Math.random()<.5?Math.PI/2:-Math.PI/2,true));
    }else{
      const road=roads.filter(r=>!r.vertical)[Math.floor(Math.random()*roads.filter(r=>!r.vertical).length)];
      const lane=road.y+road.h*(Math.random()<.5?.34:.66);
      cars.push(makeCar(rand(0,W),lane,Math.random()<.5?0:Math.PI,true));
    }
  }

  const phone={x:850,y:290};
  let mission={active:false,type:null,target:null,timer:0,reward:0};

  function startMission(){
    const choices=["delivery","checkpoint","escape"];
    const type=choices[Math.floor(Math.random()*choices.length)];
    mission.active=true; mission.type=type;
    if(type==="delivery"){
      mission.target={x:rand(500,W-450),y:rand(420,H-420)};
      while(solidAt(mission.target.x,mission.target.y,40)) mission.target={x:rand(500,W-450),y:rand(420,H-420)};
      mission.reward=500;
      missionEl.textContent="Delivery: reach the green marker.";
      toast("Job started: delivery");
    }else if(type==="checkpoint"){
      mission.target={x:rand(500,W-450),y:rand(420,H-420)};
      while(solidAt(mission.target.x,mission.target.y,40)) mission.target={x:rand(500,W-450),y:rand(420,H-420)};
      mission.timer=45; mission.reward=750;
      missionEl.textContent="Timed run: reach the blue marker.";
      toast("Timed run: 45 seconds");
    }else{
      wanted=Math.max(wanted,2); wantedDecay=18;
      mission.timer=28; mission.reward=900;
      missionEl.textContent="Escape: lose the police until timer ends.";
      toast("Escape job started");
    }
  }

  function finishMission(){
    cash+=mission.reward; score+=mission.reward*2;
    toast(`Job complete +$${mission.reward}`);
    mission={active:false,type:null,target:null,timer:0,reward:0};
    missionEl.textContent="Find the yellow phone marker.";
  }

  function failMission(){
    toast("Job failed");
    mission={active:false,type:null,target:null,timer:0,reward:0};
    missionEl.textContent="Find the yellow phone marker.";
  }

  function resetPlayer(){
    if(player.car){ player.car.occupied=false; player.car.ai=false; }
    player.onFoot=true; player.car=null; player.x=320; player.y=310;
    toast("Reset");
  }

  function tryEnterExit(){
    if(player.onFoot){
      let best=null,bd=58;
      for(const c of cars){
        const d=Math.hypot(c.x-player.x,c.y-player.y);
        if(d<bd){bd=d;best=c;}
      }
      if(best){
        player.car=best; player.onFoot=false; best.occupied=true; best.ai=false;
        best.speed*=.35;
        statusEl.textContent="Driving";
        toast("Vehicle entered");
      }
    } else {
      const c=player.car;
      const sideA={x:c.x+Math.cos(c.angle+Math.PI/2)*45,y:c.y+Math.sin(c.angle+Math.PI/2)*45};
      const sideB={x:c.x+Math.cos(c.angle-Math.PI/2)*45,y:c.y+Math.sin(c.angle-Math.PI/2)*45};
      const p=!solidAt(sideA.x,sideA.y,14)?sideA:sideB;
      if(!solidAt(p.x,p.y,14)){
        player.x=p.x;player.y=p.y;player.onFoot=true;c.occupied=false;player.car=null;
        statusEl.textContent="On foot";
        toast("Vehicle exited");
      }
    }
  }
  let eLatch=false;

  function updatePlayer(dt){
    if(keys["e"]&&!eLatch){tryEnterExit();eLatch=true}
    if(!keys["e"])eLatch=false;

    if(player.onFoot){
      let dx=(keys["d"]?1:0)-(keys["a"]?1:0),dy=(keys["s"]?1:0)-(keys["w"]?1:0);
      const len=Math.hypot(dx,dy)||1; dx/=len;dy/=len;
      const sp=keys["shift"]?180:125;
      const nx=player.x+dx*sp*dt, ny=player.y+dy*sp*dt;
      if(!solidAt(nx,player.y,player.r))player.x=nx;
      if(!solidAt(player.x,ny,player.r))player.y=ny;
      if(dx||dy)player.angle=Math.atan2(dy,dx);
    }else{
      const c=player.car;
      const acc=(keys["w"]?1:0)-(keys["s"]?1:0);
      c.speed+=acc*255*dt;
      c.speed*=Math.pow(keys[" "]?.86:.975,dt*60);
      c.speed=clamp(c.speed,-85,c.max);
      const steer=((keys["d"]?1:0)-(keys["a"]?1:0))*2.25*dt*(Math.abs(c.speed)/80+.25);
      c.angle+=steer*(c.speed>=0?1:-1);
      const nx=c.x+Math.cos(c.angle)*c.speed*dt, ny=c.y+Math.sin(c.angle)*c.speed*dt;
      if(!solidAt(nx,ny,20)){c.x=nx;c.y=ny}else{
        c.speed*=-.23; c.health-=8;
        wanted=Math.min(5,wanted+.04); wantedDecay=8;
      }
      player.x=c.x;player.y=c.y;
    }
  }

  function updateTraffic(dt){
    for(const c of cars){
      if(c===player.car||!c.ai)continue;
      c.turnTimer-=dt;
      c.speed=lerp(c.speed,c.max*.58,.018*dt*60);
      let nx=c.x+Math.cos(c.angle)*c.speed*dt,ny=c.y+Math.sin(c.angle)*c.speed*dt;
      if(nx<0)nx=W;if(nx>W)nx=0;if(ny<0)ny=H;if(ny>H)ny=0;
      if(!solidAt(nx,ny,18)){c.x=nx;c.y=ny}else{c.angle+=Math.PI;c.speed*=.5}
    }
  }

  function spawnPolice(){
    if(police.length>=Math.ceil(wanted*1.6))return;
    const ang=rand(0,Math.PI*2), r=rand(420,620);
    const p=makeCar(clamp(player.x+Math.cos(ang)*r,80,W-80),clamp(player.y+Math.sin(ang)*r,80,H-80),ang,true,"#15191f");
    p.police=true;p.max=155;police.push(p);
  }

  function updatePolice(dt){
    if(wanted>0){
      spawnPolice();
      for(const p of police){
        const target=Math.atan2(player.y-p.y,player.x-p.x);
        let diff=((target-p.angle+Math.PI*3)%(Math.PI*2))-Math.PI;
        p.angle+=clamp(diff,-1,1)*1.6*dt;
        p.speed=lerp(p.speed,p.max,.025*dt*60);
        const nx=p.x+Math.cos(p.angle)*p.speed*dt,ny=p.y+Math.sin(p.angle)*p.speed*dt;
        if(!solidAt(nx,ny,17)){p.x=nx;p.y=ny}else{p.angle+=rand(.8,1.7)}
        if(Math.hypot(p.x-player.x,p.y-player.y)<48){
          wantedDecay=12;
          if(player.car)player.car.speed*=.92;
        }
      }
    } else {
      police.length=0;
    }
  }

  function updateMission(dt){
    if(!mission.active){
      if(Math.hypot(player.x-phone.x,player.y-phone.y)<50) startMission();
    }else{
      if(mission.type==="delivery"||mission.type==="checkpoint"){
        if(mission.type==="checkpoint"){
          mission.timer-=dt;
          missionEl.textContent=`Timed run: ${Math.max(0,Math.ceil(mission.timer))}s remaining.`;
          if(mission.timer<=0)return failMission();
        }
        if(dist(player,mission.target)<58)finishMission();
      }else if(mission.type==="escape"){
        mission.timer-=dt;
        missionEl.textContent=`Escape: hold out ${Math.max(0,Math.ceil(mission.timer))}s.`;
        if(mission.timer<=0){wanted=0;police.length=0;finishMission();}
      }
    }
  }

  function updateWanted(dt){
    if(wanted>0 && mission.type!=="escape"){
      wantedDecay-=dt;
      if(wantedDecay<=0){
        wanted=Math.max(0,wanted-dt*.20);
        if(wanted<.25)wanted=0;
      }
    }
  }

  function drawWorld(){
    ctx.fillStyle="#42613e";ctx.fillRect(0,0,W,H);

    // parks
    for(const p of parks){
      ctx.fillStyle="#2e593b";ctx.fillRect(p.x,p.y,p.w,p.h);
      for(let i=0;i<22;i++){
        const tx=p.x+((i*67)%p.w),ty=p.y+((i*91)%p.h);
        ctx.fillStyle="#214a32";ctx.beginPath();ctx.arc(tx,ty,9,0,Math.PI*2);ctx.fill();
      }
    }

    // roads
    ctx.fillStyle="#33383e";
    for(const r of roads)ctx.fillRect(r.x,r.y,r.w,r.h);

    // lane stripes
    ctx.strokeStyle="#d6c863";ctx.lineWidth=4;ctx.setLineDash([26,24]);
    for(const r of roads){
      ctx.beginPath();
      if(r.vertical){ctx.moveTo(r.x+r.w/2,0);ctx.lineTo(r.x+r.w/2,H)}
      else{ctx.moveTo(0,r.y+r.h/2);ctx.lineTo(W,r.y+r.h/2)}
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // sidewalks
    ctx.strokeStyle="#a4a29b";ctx.lineWidth=8;
    for(const r of roads){
      if(r.vertical){
        ctx.beginPath();ctx.moveTo(r.x+7,0);ctx.lineTo(r.x+7,H);ctx.stroke();
        ctx.beginPath();ctx.moveTo(r.x+r.w-7,0);ctx.lineTo(r.x+r.w-7,H);ctx.stroke();
      } else {
        ctx.beginPath();ctx.moveTo(0,r.y+7);ctx.lineTo(W,r.y+7);ctx.stroke();
        ctx.beginPath();ctx.moveTo(0,r.y+r.h-7);ctx.lineTo(W,r.y+r.h-7);ctx.stroke();
      }
    }

    // buildings
    const cols=["#6f5e57","#606879","#765e69","#6d735b"];
    for(const b of buildings){
      ctx.fillStyle="#0005";ctx.fillRect(b.x+9,b.y+12,b.w,b.h);
      ctx.fillStyle=cols[b.t];ctx.fillRect(b.x,b.y,b.w,b.h);
      ctx.fillStyle="#222a30";
      for(let yy=b.y+24;yy<b.y+b.h-18;yy+=42){
        for(let xx=b.x+24;xx<b.x+b.w-18;xx+=46){
          ctx.fillRect(xx,yy,18,12);
        }
      }
      ctx.fillStyle="#d4c6a2";ctx.fillRect(b.x+b.w/2-17,b.y+b.h-8,34,8);
    }

    // phone marker
    if(!mission.active)drawMarker(phone.x,phone.y,"#ffd84a","☎");

    if(mission.active && mission.target){
      drawMarker(mission.target.x,mission.target.y,mission.type==="delivery"?"#63e58f":"#61a9ff","★");
    }
  }

  function drawMarker(x,y,color,label){
    const pulse=8+Math.sin(performance.now()/180)*4;
    ctx.strokeStyle=color;ctx.lineWidth=4;ctx.beginPath();ctx.arc(x,y,26+pulse,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,18,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#171717";ctx.font="bold 18px system-ui";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(label,x,y+1);
  }

  function drawCar(c){
    ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.angle+Math.PI/2);
    ctx.fillStyle="#0006";ctx.fillRect(-c.w/2+5,-c.h/2+7,c.w,c.h);
    ctx.fillStyle=c.color;ctx.fillRect(-c.w/2,-c.h/2,c.w,c.h);
    ctx.fillStyle="#9fb7c8";ctx.fillRect(-c.w/2+5,-c.h/2+9,c.w-10,15);
    ctx.fillStyle="#20262c";ctx.fillRect(-c.w/2+5,c.h/2-20,c.w-10,11);
    ctx.fillStyle="#f8e38b";ctx.fillRect(-c.w/2+3,-c.h/2,7,4);ctx.fillRect(c.w/2-10,-c.h/2,7,4);
    if(c.police){
      ctx.fillStyle="#2d7cff";ctx.fillRect(-8,-4,8,5);ctx.fillStyle="#ff3d45";ctx.fillRect(0,-4,8,5);
    }
    ctx.restore();
  }

  function drawPlayer(){
    if(!player.onFoot)return;
    ctx.fillStyle="#1119";ctx.beginPath();ctx.ellipse(player.x+4,player.y+6,11,7,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#f0c7a0";ctx.beginPath();ctx.arc(player.x,player.y-6,7,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#2d68c4";ctx.beginPath();ctx.arc(player.x,player.y+6,10,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle="#fff";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(player.x,player.y);ctx.lineTo(player.x+Math.cos(player.angle)*14,player.y+Math.sin(player.angle)*14);ctx.stroke();
  }

  function render(){
    const targetX=player.x-canvas.width/2,targetY=player.y-canvas.height/2;
    camera.x=lerp(camera.x,clamp(targetX,0,W-canvas.width),.12);
    camera.y=lerp(camera.y,clamp(targetY,0,H-canvas.height),.12);

    ctx.save();
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.translate(-camera.x,-camera.y);
    drawWorld();
    for(const c of cars)drawCar(c);
    for(const p of police)drawCar(p);
    drawPlayer();
    ctx.restore();

    // mini map
    const mw=180,mh=120,mx=canvas.width-mw-16,my=canvas.height-mh-16;
    ctx.fillStyle="#0a0d12d9";ctx.fillRect(mx,my,mw,mh);
    ctx.strokeStyle="#ffffff22";ctx.strokeRect(mx,my,mw,mh);
    ctx.fillStyle="#858b93";
    for(const r of roads){
      if(r.vertical)ctx.fillRect(mx+r.x/W*mw,my,Math.max(2,r.w/W*mw),mh);
      else ctx.fillRect(mx,my+r.y/H*mh,mw,Math.max(2,r.h/H*mh));
    }
    ctx.fillStyle="#ffd84a";if(!mission.active)ctx.fillRect(mx+phone.x/W*mw-2,my+phone.y/H*mh-2,4,4);
    if(mission.target){ctx.fillStyle="#70ef95";ctx.fillRect(mx+mission.target.x/W*mw-2,my+mission.target.y/H*mh-2,5,5)}
    ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(mx+player.x/W*mw,my+player.y/H*mh,4,0,Math.PI*2);ctx.fill();
  }

  function hud(){
    cashEl.textContent="$"+Math.floor(cash).toLocaleString();
    scoreEl.textContent=Math.floor(score).toLocaleString();
    const stars=Math.min(5,Math.ceil(wanted));
    wantedEl.textContent="★".repeat(stars)+"☆".repeat(5-stars);
  }

  function frame(now){
    const dt=Math.min(.034,(now-last)/1000);last=now;
    updatePlayer(dt);updateTraffic(dt);updatePolice(dt);updateMission(dt);updateWanted(dt);
    render();hud();
    requestAnimationFrame(frame);
  }

  toast("Reach the yellow phone to start a job");
  requestAnimationFrame(frame);
})();