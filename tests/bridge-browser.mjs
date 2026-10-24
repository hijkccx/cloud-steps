import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const report={checks:[],errors:[],screenshots:[],devices:[]};
mkdirSync(new URL('../qa/',import.meta.url),{recursive:true});
const check=(name,condition)=>{assert.ok(condition,name);report.checks.push(name);console.log(`PASS ${name}`);};
const near=(a,b)=>Math.abs(a-b)<1e-6;
// Independent separating-axis check against conservative world-space bounds
// obtained from the actual rendered stair, pillar and stop meshes.
function overlaps(deck,obstacle){
  if(deck.bottom>=obstacle.max.y||deck.top<=obstacle.min.y)return false;
  const a=deck.corners,b=[
    {x:obstacle.min.x,z:obstacle.min.z},{x:obstacle.max.x,z:obstacle.min.z},
    {x:obstacle.max.x,z:obstacle.max.z},{x:obstacle.min.x,z:obstacle.max.z},
  ];
  for(const polygon of [a,b])for(let i=0;i<polygon.length;i++){
    const p=polygon[i],q=polygon[(i+1)%polygon.length],axis={x:q.z-p.z,z:p.x-q.x};
    const project=points=>points.map(v=>v.x*axis.x+v.z*axis.z);
    const pa=project(a),pb=project(b);
    if(Math.max(...pa)<=Math.min(...pb)+1e-7||Math.max(...pb)<=Math.min(...pa)+1e-7)return false;
  }
  return true;
}
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
try{
  for(const touch of [false,true]){
    const device=touch?'mobile':'desktop';
    const context=await browser.newContext({viewport:touch?{width:390,height:844}:{width:1440,height:960},hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
    const page=await context.newPage();
    page.on('pageerror',error=>report.errors.push(`${device}: ${error.message}`));
    page.on('console',message=>{if(message.type()==='error')report.errors.push(`${device}: ${message.text()}`);});
    const idle=()=>page.waitForFunction(()=>{const s=window.cloudSteps.snapshot();return !s.moving&&!s.rotating;},null,{timeout:30000});
    const snapshot=()=>page.evaluate(()=>window.cloudSteps.snapshot());
    const node=async id=>{
      const p=await page.evaluate(id=>window.cloudSteps.projectNode(id),id);
      await page[touch?'touchscreen':'mouse'][touch?'tap':'click'](p.x,p.y);await idle();
    };
    const shot=async label=>{
      if(!touch)await page.mouse.move(8,8);
      const path=`qa/bridge-${device}-${label}.png`;
      await page.screenshot({path,fullPage:true});report.screenshots.push(path);
    };
    await page.goto(process.env.GAME_URL||'http://127.0.0.1:4173/',{waitUntil:'networkidle'});
    await page.waitForFunction(()=>window.cloudSteps?.ready);
    await page.locator('#start-button')[touch?'tap':'click']();await page.waitForTimeout(1400);
    await page.evaluate(()=>{
      window.__bridgeQA={frames:[],walks:[],obstacles:window.cloudSteps.bridgeGeometry.obstacles};
      const sample=()=>{
        const s=window.cloudSteps.snapshot(),g=window.cloudSteps.bridgeGeometry;
        if(s.rotating)window.__bridgeQA.frames.push({angle:g.angle,corners:g.corners,top:g.top,bottom:g.bottom});
        if(s.moving&&!s.rotating&&g.localActor.x>=0&&g.localActor.x<=3&&Math.abs(g.localActor.z)<.001){
          window.__bridgeQA.walks.push({orientation:s.orientation,local:g.localActor,pose:window.cloudSteps.actorPose});
        }
        requestAnimationFrame(sample);
      };requestAnimationFrame(sample);
    });
    await node('b2');
    check(`${device}: disconnected bridge accepts a real click and walks to b2`,(await snapshot()).position==='b2');
    const pose=await page.evaluate(()=>window.cloudSteps.actorPose);
    check(`${device}: feet are on the visible disconnected deck`,near(pose.visual.x,1)&&near(pose.visual.y,1.4)&&near(pose.visual.z,1));
    check(`${device}: rotation is locked while standing on the disconnected bridge`,await page.locator('#rotate-button').isDisabled());
    await shot('unconnected-b2');
    await node('seam');
    check(`${device}: disconnected tip is reachable`,(await snapshot()).position==='seam');
    await shot('unconnected-tip');
    await node('goal');
    check(`${device}: disconnected tip cannot jump to the goal`,(await snapshot()).position==='seam'&&!(await snapshot()).won);
    await node('hub');
    check(`${device}: can return from the dead end to the stationary hub`,(await snapshot()).position==='hub');
    await page.locator('#rotate-button')[touch?'tap':'click']();
    await page.waitForFunction(()=>window.cloudSteps.bridgeGeometry.angle>.3&&window.cloudSteps.snapshot().rotating);
    await shot('turning');await idle();
    check(`${device}: first turn reaches the connected stop`,(await snapshot()).orientation===1);
    check(`${device}: the joined end faces remain aligned`,await page.evaluate(()=>window.cloudSteps.renderInfo.seamBoundaryPixels<.001));
    await node('b2');
    check(`${device}: connected bridge uses its rotated click targets`,(await snapshot()).position==='b2');
    await shot('connected-b2');
    await node('hub');
    await page.locator('#rotate-button')[touch?'tap':'click']();await idle();
    check(`${device}: second turn returns to the open side instead of overlapping stairs`,(await snapshot()).orientation===0);
    await node('b2');
    check(`${device}: bridge remains walkable after turning back`,(await snapshot()).position==='b2');
    await shot('returned-b2');
    await node('hub');
    for(let turn=0;turn<4;turn++){
      await page.locator('#rotate-button')[touch?'tap':'click']();await idle();
      check(`${device}: repeated turn ${turn+1} respects the two stops`,(await snapshot()).orientation===(turn+1)%2);
    }
    const geometry=await page.evaluate(()=>window.cloudSteps.bridgeGeometry);
    for(const pick of geometry.picks){
      const distance={b1:1,b2:2,seam:3}[pick.id];
      check(`${device}: ${pick.id} picker moves with the physical bridge`,near(pick.point.x,-1+distance)&&near(pick.point.y,1.48)&&near(pick.point.z,1));
    }
    // Verify the entire sweep, including between actual rendered frames, using
    // measured deck corners and conservative obstacle bounds from the scene.
    const sweep=[];
    for(let step=0;step<=900;step++){
      const angle=step*Math.PI/1800,c=Math.cos(angle),s=Math.sin(angle);
      sweep.push({...geometry,angle,corners:geometry.corners.map(p=>({x:-1+(p.x+1)*c+(p.z-1)*s,z:1-(p.x+1)*s+(p.z-1)*c}))});
    }
    const collision=sweep.flatMap(frame=>geometry.obstacles.filter(o=>overlaps(frame,o)).map(o=>({angle:frame.angle,name:o.name})));
    check(`${device}: full swept deck clears stairs, columns, arch and stops`,collision.length===0);
    await page.locator('#rotate-button')[touch?'tap':'click']();await idle();
    await node('goal');await page.waitForFunction(()=>window.cloudSteps.snapshot().won,null,{timeout:30000});
    check(`${device}: exploration and repeated rotations still permit completion`,(await snapshot()).won);
    const sample=await page.evaluate(()=>window.__bridgeQA);
    check(`${device}: actual forward and reverse rotation frames were sampled`,sample.frames.length>20);
    check(`${device}: every rendered angle stays in the permitted sector`,sample.frames.every(f=>f.angle>=0&&f.angle<=Math.PI/2));
    check(`${device}: no rendered rotation frame intersects obstacles`,sample.frames.every(f=>sample.obstacles.every(o=>!overlaps(f,o))));
    check(`${device}: feet stay at bridge height throughout movement in both poses`,sample.walks.some(w=>w.orientation===0)&&sample.walks.some(w=>w.orientation===1)&&sample.walks.every(w=>near(w.local.y,0)));
    check(`${device}: unconnected movement has no hidden visual depth shift`,sample.walks.filter(w=>w.orientation===0).every(w=>near(w.pose.depthOffset.x,0)&&near(w.pose.depthOffset.y,0)&&near(w.pose.depthOffset.z,0)));
    report.devices.push({device,rotationFrames:sample.frames.length,walkingFrames:sample.walks.length,sweptAngles:sweep.length,obstacleCount:geometry.obstacles.length});
    await context.close();
  }
  check('no browser errors',report.errors.length===0);report.passed=true;
}catch(error){report.passed=false;report.failure=error.stack;console.error(error.stack);process.exitCode=1;}
finally{
  writeFileSync(new URL('../qa/bridge-browser-report.json',import.meta.url),JSON.stringify(report,null,2));
  console.log(JSON.stringify({passed:report.passed,checks:report.checks.length,devices:report.devices,errors:report.errors},null,2));
  await browser.close();
}
