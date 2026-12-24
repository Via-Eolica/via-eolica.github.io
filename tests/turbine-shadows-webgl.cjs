/* Compile and exercise the actual receiver fragment shader with real WebGL. */
const assert=require("node:assert/strict");
const { chromium }=require("playwright-core");
const S=require("../turbine-shadows.js"),path=require("node:path");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
  const page=await browser.newPage();
  const result=await page.evaluate(({source,max})=>{
   const canvas=document.createElement("canvas");canvas.width=1;canvas.height=1;
   const gl=canvas.getContext("webgl",{preserveDrawingBuffer:true});if(!gl)throw Error("WebGL unavailable");
   const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
   const p=gl.createProgram();
   gl.attachShader(p,compile(gl.VERTEX_SHADER,"attribute vec2 a;uniform vec3 point;varying vec3 veShadowPosition;void main(){veShadowPosition=point;gl_Position=vec4(a,0.,1.);}"));
   gl.attachShader(p,compile(gl.FRAGMENT_SHADER,"precision highp float;precision highp int;"+source+"\nvoid main(){gl_FragColor=vec4(veTurbineShade(),0.,0.,1.);}"));
   gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));gl.useProgram(p);
   const v=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,v);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);const a=gl.getAttribLocation(p,"a");gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
   const u=n=>gl.getUniformLocation(p,n),cast=new Float32Array(max*4),angle=new Float32Array(max*4);
   cast.set([0,0,0,1e-7]);angle.set([1,0,1,0]);gl.uniform4fv(u("veShadowCaster[0]"),cast);gl.uniform4fv(u("veShadowAngle[0]"),angle);
   gl.uniform1fv(u("veShadowVertical[0]"),new Float32Array(max).fill(1));gl.uniform1i(u("veShadowCount"),1);gl.uniform4f(u("veShadowShape"),100,4,2,50);gl.uniform3f(u("veShadowHub"),0,0,100);gl.uniform3f(u("veShadowRotor"),0,-1,100);gl.uniform2f(u("veShadowTilt"),1,0);gl.uniform3f(u("veShadowSun"),0,-Math.SQRT1_2,Math.SQRT1_2);gl.uniform1f(u("veShadowStrength"),.3);
   const sample=(x,y,z)=>{gl.uniform3f(u("point"),x*1e-7,y*1e-7,z*1e-7);gl.drawArrays(gl.TRIANGLES,0,3);const b=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,b);return b[0];};
   const data={flatTower:sample(0,50,0),highCrown:sample(0,50,20),aboveTower:sample(0,50,110),unlitOutside:sample(30,50,0),blade:sample(0,139,0),bladeRaised:sample(0,119,20)};
   angle.set([1,0,0,1]);gl.uniform4fv(u("veShadowAngle[0]"),angle);data.rotatedBlade=sample(0,139,0);
   gl.uniform1fv(u("veShadowVertical[0]"),new Float32Array(max).fill(1.5));angle.set([1,0,1,0]);gl.uniform4fv(u("veShadowAngle[0]"),angle);
   data.raisedTower=sample(0,120,0);data.raisedBlade=sample(0,189,0);
   gl.uniform1fv(u("veShadowVertical[0]"),new Float32Array(max).fill(1));
   const profile=new Float32Array(max*4),hub=new Float32Array(max*3),rotor=new Float32Array(max*3);
   profile.set([69,2,1.25,30.7]);hub.set([0,-1.85,69]);rotor.set([0,-3,69]);
   gl.uniform4fv(u("veShadowProfile[0]"),profile);gl.uniform3fv(u("veShadowProfileHub[0]"),hub);gl.uniform3fv(u("veShadowProfileRotor[0]"),rotor);
   data.mwtTower=sample(0,50,0);data.mwtOutside=sample(3,50,0);data.mwtCrown=sample(0,35,20);data.mwtBlade=sample(0,93,0);
   gl.uniform1i(u("veShadowCount"),0);data.disabled=sample(0,50,0);
   return data;
  },{source:S.GLSL,max:S.MAX});
  console.log(result);
  assert.ok(result.flatTower>65&&result.highCrown>65&&result.aboveTower===0&&result.unlitOutside===0);
  assert.ok(result.blade>40&&result.bladeRaised>40&&result.rotatedBlade<10&&result.raisedTower>65&&result.raisedBlade>40&&result.disabled===0);
  assert.ok(result.mwtTower>65&&result.mwtOutside===0&&result.mwtCrown>65&&result.mwtBlade>40);
  console.log("PASS real WebGL receiver shaders: terrain, raised canopy, rotating blade, outside silhouette, disabled");
  if(process.env.THREE_PATH){
    const errors=[];page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
    await page.addScriptTag({path:process.env.THREE_PATH});
    await page.addScriptTag({path:path.resolve(__dirname,"../solar-scene.js")});
    await page.addScriptTag({path:path.resolve(__dirname,"../turbine-shadows.js")});
    const levels=await page.evaluate(()=>{
      const T=THREE,S=VETurbineShadows,o={x:.57,y:.36},meter=1e-7,token={};
      const shape={hub:new T.Vector3(0,0,100),base:4,top:2,radius:50,rotor:new T.Vector3(0,-1,100),tilt:0};
      const row={anchor:o,baseZ:0,scale:meter,groundScale:meter,yaw:0,shadowSpin:0};
      const sun={east:0,south:-Math.SQRT1_2,up:Math.SQRT1_2,elevation:45};
      const box=[o.x-1e-5,o.y-1e-5,o.x+1e-5,o.y+1e-5];
      const renderer=new T.WebGLRenderer({preserveDrawingBuffer:true});renderer.setSize(32,32);renderer.setClearColor(0x000000);
      const scene=new T.Scene(),camera=new T.OrthographicCamera(-2e-7,2e-7,2e-7,-2e-7,1e-7,.01);
      camera.position.set(0,50*meter,1e-4);camera.lookAt(0,50*meter,20*meter);
      scene.add(new T.AmbientLight(0xffffff,.8));
      const mat=S.vegetationMaterial(T,new T.MeshLambertMaterial({color:0xffffff,side:T.DoubleSide}),o,box);
      const mesh=new T.InstancedMesh(new T.PlaneGeometry(4e-7,4e-7),mat,1);
      mesh.setMatrixAt(0,new T.Matrix4().makeTranslation(0,50*meter,20*meter));mesh.instanceMatrix.needsUpdate=true;mesh.onBeforeRender=()=>mat.userData.veShadowReceiver.update();scene.add(mesh);
      const read=()=>{renderer.render(scene,camera);const gl=renderer.getContext(),b=new Uint8Array(4);gl.readPixels(16,16,1,1,gl.RGBA,gl.UNSIGNED_BYTE,b);return b[0];};
      S.publish(token,[row],{sun,night:false},shape);const shadow=read();
      S.clear(token);const clear=read();
      renderer.dispose();return {shadow,clear};
    });
    console.log("THREE actual instanced crown receiver",levels,errors);
    assert.deepEqual(errors,[]);assert.ok(levels.shadow>0&&levels.clear>levels.shadow+5);
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
