// North is -Z in the game. Fit the walkable bounds into a square without
// stretching the aspect ratio or showing overhead bridges as closed lanes.
export function floorPlan({bounds,blocks}) {
  const {minX,maxX,minZ,maxZ}=bounds;
  const scale=88/Math.max(maxX-minX,maxZ-minZ);
  const project=({x,z})=>[50+(x-(minX+maxX)/2)*scale,50+(z-(minZ+maxZ)/2)*scale];
  function outline(box){
    const [x,y]=project({x:box.minX,z:box.minZ});
    const w=(box.maxX-box.minX)*scale,h=(box.maxZ-box.minZ)*scale;
    return 'M'+x.toFixed(2)+' '+y.toFixed(2)+'h'+w.toFixed(2)+'v'+h.toFixed(2)+'h-'+w.toFixed(2)+'z';
  }
  const paths={base:outline(bounds),low:'',wall:''};
  for(const box of blocks){
    if(box.bottom>1.76)continue;
    paths[box.top<1.76?'low':'wall']+=outline(box);
  }
  return {project,paths};
}

export function createLocator(root,choose) {
  const toggle=root.querySelector('button'),panel=root.querySelector('#plan');
  const markers=panel.querySelector('.places'),needle=panel.querySelector('.needle');
  const caption=panel.querySelector('.caption');
  const compact=()=>matchMedia('(max-width:760px), (max-height:535px)').matches;
  let previous,project,pose;
  const open=()=>!panel.hidden;
  function visible(state){
    panel.hidden=!state;
    toggle.setAttribute('aria-expanded',String(state));
    pose='';
    if(state)caption.textContent='点数字前往街景机位';
  }
  toggle.addEventListener('click',()=>visible(!open()));
  function configure(layout,{views,name}){
    if(previous===layout)return;
    // Do not retain an old layout and its spatial index after leaving 3D.
    previous=layout;
    const plan=floorPlan(layout);
    project=plan.project;
    for(const [key,d] of Object.entries(plan.paths))panel.querySelector('.'+key).setAttribute('d',d);
    panel.setAttribute('aria-label',name+'的街景机位');
    markers.replaceChildren();
    for(const [i,v] of views.entries()){
      if(!v.street)continue;
      const btn=document.createElement('button'),[left,top]=project(v.camera);
      btn.textContent=String(i+1);btn.title=v.title;
      btn.setAttribute('aria-label','前往'+v.title);
      btn.style.left=left+'%';btn.style.top=top+'%';
      btn.addEventListener('click',()=>{
        if(compact())visible(false);
        choose(i);
      });
      const label=()=>{caption.textContent=(i+1)+' · '+v.title;};
      const clear=()=>{caption.textContent='点数字前往街景机位';};
      btn.addEventListener('pointerenter',label);
      btn.addEventListener('focus',label);
      btn.addEventListener('pointerleave',clear);
      btn.addEventListener('blur',clear);
      markers.append(btn);
    }
    pose='';
    caption.textContent='点数字前往街景机位';
  }
  function track(body){
    if(!open()||!project)return;
    const [x,y]=project(body),angle=-body.yaw*180/Math.PI;
    const next='translate('+x.toFixed(2)+' '+y.toFixed(2)+') rotate('+angle.toFixed(1)+')';
    if(next===pose)return;
    needle.setAttribute('transform',next);
    pose=next;
  }
  function clear(){
    previous=project=null;
    visible(false);
    markers.replaceChildren();
  }
  return {configure,track,open,visible,clear};
}
