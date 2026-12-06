import * as THREE from 'three';
import { gsap } from 'gsap';
import './style.css';

// Demo content. Replace image URLs with your own project assets.
const projects = [
  { title:'Yantos: Interesting Facts', type:'Video Creatives', category:'motion', image:'https://images.unsplash.com/photo-1519003722824-194d4455a60c?auto=format&fit=crop&w=1200&q=85' },
  { title:'Northline — On the Move', type:'Brand Film', category:'motion', image:'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=85' },
  { title:'Objects of Tomorrow', type:'Digital Experience', category:'web', image:'https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?auto=format&fit=crop&w=1200&q=85' },
  { title:'Monochrome Supply', type:'Visual Identity', category:'identity', image:'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=1200&q=85' },
  { title:'Aurelia Objects', type:'Campaign / Motion', category:'motion', image:'https://images.unsplash.com/photo-1531058020387-3be344556be6?auto=format&fit=crop&w=1200&q=85' },
  { title:'Volta Mobility', type:'Web Experience', category:'web', image:'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?auto=format&fit=crop&w=1200&q=85' }
];

const canvas = document.querySelector('#webgl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias:false, alpha:true, powerPreference:'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, innerWidth/innerHeight, .1, 2000);
camera.position.z = 900;

const target = new THREE.WebGLRenderTarget(
  Math.floor(innerWidth * renderer.getPixelRatio()),
  Math.floor(innerHeight * renderer.getPixelRatio()),
  { minFilter:THREE.LinearMipmapLinearFilter, magFilter:THREE.LinearFilter, generateMipmaps:true, depthBuffer:false, stencilBuffer:false }
);
target.texture.colorSpace = THREE.SRGBColorSpace;

const postScene = new THREE.Scene();
const postCamera = new THREE.OrthographicCamera(-1,1,1,-1,0,1);
const uniforms = {
  tStrip:{value:target.texture},
  uCenter:{value:new THREE.Vector2(.5,.5)},
  uLens:{value:.58},
  uLensStart:{value:.48},
  uAberration:{value:.012},
  uEdgeBlur:{value:1.1},
  uMotion:{value:0},
  uFocus:{value:0},
  uResolution:{value:new THREE.Vector2(innerWidth,innerHeight)}
};
const postMaterial = new THREE.ShaderMaterial({
  uniforms,
  vertexShader:`varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position,1.0); }`,
  fragmentShader:`precision highp float;
    uniform sampler2D tStrip; uniform vec2 uCenter;
    uniform float uLens,uLensStart,uAberration,uEdgeBlur,uMotion,uFocus;
    uniform vec2 uResolution; varying vec2 vUv;
    vec4 tap(vec2 uv,float blurBias){ return texture2D(tStrip,clamp(uv,vec2(.001),vec2(.999)),blurBias); }
    void main(){
      float ax=abs(vUv.x-.5)*2.;
      float e=max(ax-uLensStart,0.)/(1.-uLensStart);
      e=e*e*e;
      float m=1.+uLens*e;
      float bias=e*(uEdgeBlur+uMotion)+uFocus*6.;
      float ca=uAberration*e;
      vec2 d=vUv-uCenter;
      vec4 g=tap(uCenter+vec2(d.x,d.y/m),bias);
      vec4 r=tap(uCenter+vec2(d.x*(1.-ca*.5),d.y/(m*(1.+ca))),bias);
      vec4 b=tap(uCenter+vec2(d.x*(1.+ca*.5),d.y/(m*(1.-ca))),bias);
      gl_FragColor=vec4(r.r,g.g,b.b,max(max(r.a,g.a),b.a));
    }`
});
const postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2,2),postMaterial);
postScene.add(postQuad);

const strip = new THREE.Group();
scene.add(strip);
const loader = new THREE.TextureLoader();
loader.setCrossOrigin('anonymous');
const meshes = [];
const cardGeometry = new THREE.PlaneGeometry(1,1,1,1);
const cardMaterial = new THREE.MeshBasicMaterial({ color:0xffffff, transparent:true, opacity:1, toneMapped:false });
const poolCount = 9;
let viewport = { w:innerWidth, h:innerHeight, rem:innerHeight/100 };
let cardW = Math.min(viewport.w*.43, viewport.h*.48);
let cardH = cardW*.66;
let pitch = cardW*1.12;
let offset = 0, goal = 0, velocity = 0, dragging = false, dragX = 0, dragOffset = 0, lastX = 0, lastTime = performance.now();
let activeIndex = 0, mode = 'strip', filtered = projects.slice(), filterName='all';
let pointerX=0, pointerY=0, orbitX=0, orbitY=0, moving=0;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

function coverTexture(texture, aspect) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  const imageAspect = texture.image.width / texture.image.height;
  if (imageAspect > aspect) {
    texture.repeat.x = aspect / imageAspect;
    texture.offset.x = (1 - texture.repeat.x) / 2;
  } else {
    texture.repeat.y = imageAspect / aspect;
    texture.offset.y = (1 - texture.repeat.y) / 2;
  }
}
function createCard(i) {
  const mat = new THREE.MeshBasicMaterial({ color:0xffffff, transparent:true, opacity:0, toneMapped:false });
  const mesh = new THREE.Mesh(cardGeometry,mat);
  mesh.userData.slot=i;
  strip.add(mesh); meshes.push(mesh);
  return mesh;
}
for(let i=0;i<poolCount;i++) createCard(i);
const textureCache = new Map();
function getTexture(project) {
  if(!textureCache.has(project.image)) {
    const tex=loader.load(project.image,()=>{});
    tex.colorSpace=THREE.SRGBColorSpace;
    textureCache.set(project.image,tex);
  }
  return textureCache.get(project.image);
}
function setFiltered(name) {
  filterName=name;
  filtered=name==='all'?projects.slice():projects.filter(p=>p.category===name);
  if(!filtered.length) filtered=projects.slice();
  goal=0; offset=0; velocity=0; activeIndex=0;
  document.querySelectorAll('.filter').forEach(b=>b.classList.toggle('active',b.dataset.filter===name));
  updateCaption();
}
function updateCaption() {
  const p=filtered[((Math.round(offset)%filtered.length)+filtered.length)%filtered.length];
  document.querySelector('#projectTitle').textContent=p.title;
  document.querySelector('#projectType').textContent=p.type;
  document.querySelector('#current').textContent=String((((Math.round(offset)%filtered.length)+filtered.length)%filtered.length)+1).padStart(2,'0');
  document.querySelector('#total').textContent=String(filtered.length).padStart(2,'0');
}
function layoutCards() {
  viewport={w:innerWidth,h:innerHeight,rem:innerHeight/100};
  cardW=Math.min(viewport.w*.43,viewport.h*.48);
  if(viewport.w<768) cardW=Math.min(viewport.w*.69,viewport.h*.43);
  cardH=cardW*.66; pitch=cardW*1.12;
  camera.aspect=viewport.w/viewport.h;
  camera.fov=2*Math.atan(viewport.h/(2*900))*180/Math.PI;
  camera.updateProjectionMatrix();
  camera.position.z=900;
  meshes.forEach(m=>{m.scale.set(cardW,cardH,1);});
  renderer.setSize(viewport.w,viewport.h);
  target.setSize(Math.floor(viewport.w*renderer.getPixelRatio()),Math.floor(viewport.h*renderer.getPixelRatio()));
  uniforms.uResolution.value.set(viewport.w,viewport.h);
  uniforms.uCenter.value.set(.5,.5 + (viewport.h*.03)/viewport.h);
}
function renderCards(dt) {
  const count=filtered.length;
  const center=Math.round(offset);
  meshes.forEach((mesh,i)=>{
    const relSlot=i-Math.floor(poolCount/2);
    const logical=center+relSlot;
    const rel=logical-offset;
    const project=filtered[((logical%count)+count)%count];
    if(mesh.userData.project!==project) {
      mesh.material.map=getTexture(project);
      mesh.material.needsUpdate=true;
      mesh.userData.project=project;
    }
    const x=rel*pitch;
    const depth= Math.abs(rel);
    const z=-depth*depth*44;
    mesh.position.set(x, Math.sin(rel*.28)*5, z);
    mesh.scale.set(cardW*(1-depth*.055),cardH*(1-depth*.04),1);
    mesh.material.opacity=Math.max(.12,1-depth*.19);
    mesh.material.color.setRGB(1-depth*.075,1-depth*.075,1-depth*.075);
    mesh.visible=depth<5;
  });
  const selected=((Math.round(offset)%count)+count)%count;
  if(selected!==activeIndex){activeIndex=selected;updateCaption();}
}
function frame(now) {
  const dt=Math.min((now-lastTime)/1000,.04); lastTime=now;
  if(!dragging) {
    const delta=goal-offset;
    velocity += delta*18*dt;
    velocity *= Math.exp(-7.5*dt);
    offset += velocity*dt;
    if(Math.abs(goal-offset)<.001 && Math.abs(velocity)<.001){offset=goal;velocity=0;}
  }
  moving=THREE.MathUtils.lerp(moving,Math.min(Math.abs(velocity)*.08,1),.12);
  uniforms.uMotion.value=moving*.6;
  orbitX=THREE.MathUtils.lerp(orbitX,pointerX*.025,.04);
  orbitY=THREE.MathUtils.lerp(orbitY,pointerY*.018,.04);
  camera.position.x=orbitX*viewport.w;
  camera.position.y=-orbitY*viewport.h;
  camera.lookAt(0,0,0);
  renderCards(dt);
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene,camera);
  renderer.setRenderTarget(null);
  renderer.render(postScene,postCamera);
  requestAnimationFrame(frame);
}
layoutCards();
updateCaption();
requestAnimationFrame(frame);

function snap(direction=0) {
  const nearest=Math.round(goal);
  if(direction>0 && nearest<=offset) goal=Math.floor(offset)+1;
  else if(direction<0 && nearest>=offset) goal=Math.ceil(offset)-1;
  else goal=nearest;
}
canvas.addEventListener('pointerdown',e=>{
  dragging=true; dragX=e.clientX; dragOffset=offset; lastX=e.clientX; lastTime=performance.now();
  canvas.setPointerCapture?.(e.pointerId);
});
canvas.addEventListener('pointermove',e=>{
  pointerX=(e.clientX/innerWidth-.5)*2; pointerY=(e.clientY/innerHeight-.5)*2;
  if(dragging) {
    const dx=e.clientX-dragX;
    offset=dragOffset-dx/pitch;
    goal=offset;
    velocity=-(e.clientX-lastX)/pitch*12;
    lastX=e.clientX;
  }
});
canvas.addEventListener('pointerup',e=>{
  if(!dragging)return; dragging=false;
  const dx=e.clientX-dragX;
  if(Math.abs(dx)<5) {
    // Click on the gallery advances toward the closest side, or opens the active item in a future case-study phase.
  }
  goal=offset+velocity*.14;
  snap(velocity);
});
canvas.addEventListener('pointercancel',()=>{dragging=false;snap();});
canvas.addEventListener('wheel',e=>{
  e.preventDefault();
  goal += (Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY)/pitch*.75;
  velocity=0;
  clearTimeout(canvas._wheelTimer);
  canvas._wheelTimer=setTimeout(()=>snap(Math.sign(goal-offset)),110);
},{passive:false});
window.addEventListener('keydown',e=>{
  if(e.key==='ArrowRight'){goal=Math.round(offset)+1; e.preventDefault();}
  if(e.key==='ArrowLeft'){goal=Math.round(offset)-1; e.preventDefault();}
});
window.addEventListener('resize',layoutCards);
document.querySelectorAll('.filter').forEach(b=>b.addEventListener('click',()=>setFiltered(b.dataset.filter)));
document.querySelector('#stripView').addEventListener('click',()=>{
  mode='strip';
  document.querySelector('#stripView').classList.add('active');
  document.querySelector('#gridView').classList.remove('active');
  gsap.to(uniforms.uLens,{value:.58,duration:.65,ease:'power3.out'});
});
document.querySelector('#gridView').addEventListener('click',()=>{
  mode='grid';
  document.querySelector('#gridView').classList.add('active');
  document.querySelector('#stripView').classList.remove('active');
  // V1 grid mode eases the lens toward a flatter, wider arrangement.
  gsap.to(uniforms.uLens,{value:.08,duration:.65,ease:'power3.out'});
  gsap.to(meshes.map(m=>m.scale),{duration:.65,ease:'power3.out',x:cardW*.78,y:cardH*.78});
});
