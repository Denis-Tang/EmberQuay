import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const $ = s => document.querySelector(s);
const titles = ['战术近未来步枪', '等离子脉冲步枪', '暗影电磁无托枪'];
const colors = ['#75e5cf', '#83ceff', '#ff887c'];
async function start() {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(28, 1, .005, 40);
  const canvas = $('canvas'), renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const room = new RoomEnvironment(), pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, .04).texture;
  scene.environmentIntensity = .74;
  room.dispose(); pmrem.dispose();
  for (const [x,y,z,energy] of [[1,3,2,1.6],[-2,2,-3,1.9],[0,-2,1,.42]]) {
    const light = new T.DirectionalLight(0xffffff, energy);
    light.position.set(x,y,z); scene.add(light);
  }
  const models = await Promise.all(JSON.parse($('#models').textContent).map(async data => {
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const { scene: gun } = await new GLTFLoader().parseAsync(bytes.buffer, '');
    gun.position.sub(new T.Box3().setFromObject(gun).getCenter(new T.Vector3()));
    gun.visible = false; scene.add(gun); return gun;
  }));
  const controls = new OrbitControls(camera, canvas);
  controls.minDistance = .06; controls.maxDistance = 20; controls.zoomToCursor = true;
  const draw = () => renderer.render(scene, camera);
  controls.addEventListener('change', draw);
  function view(i) {
    const dir = [[-.36,.21,-1],[0,0,-1],[-1,0,0],[0,1,.0001]][i] || [-.36,.21,-1];
    const distance = 2.08 * Math.max(i === 2 ? .75 : .94, (i === 2 ? .32 : 1.06) / camera.aspect);
    camera.position.set(...dir).setLength(distance); controls.target.set(0,0,0); controls.update(); draw();
  }
  function select(i) {
    models.forEach((m,j) => {m.visible = i === j; $('#guns').children[j].setAttribute('aria-pressed', String(m.visible));});
    $('h1').textContent = titles[i]; $('#index').textContent = `EQ-17   /   0${i+1}`;
    document.body.style.setProperty('--tone', colors[i]); draw();
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w,h,false); camera.aspect = w/h; camera.updateProjectionMatrix(); view(0);
  }
  document.querySelectorAll('#guns button').forEach((b,i) => b.onclick = () => select(i));
  document.querySelectorAll('#views button').forEach((b,i) => b.onclick = () => view(i));
  addEventListener('keydown', e => {if (/^[123]$/.test(e.key)) select(+e.key-1);});
  resize(); select(0); new ResizeObserver(resize).observe($('main')); $('#status').hidden = true;
}
start().catch(e => {$('#status').textContent = '无法显示模型：' + e.message;});
