import * as T from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {QUALITY_PRESETS} from './render-budget.js';
import {computeReflectionTargetSize} from './adaptive-viewport.js';

// One planar view for all puddles. It renders only the city, never the
// first-person model, HUD, AO pass, or the pavement reading this target.
// Its size and MSAA come from the quality preset's `reflection` budget (null = off).
export function createStreetReflection(scene,surfaceY=.021){
  const plane=new Reflector(new T.BufferGeometry(),{textureWidth:512,textureHeight:288,multisample:0,clipBias:.0008});
  plane.rotation.x=-Math.PI/2;plane.position.y=surfaceY;plane.updateMatrixWorld();
  const inverse=plane.matrixWorld.clone().invert(), pavement=[], mirrors=new Set();
  // The map installs its pavement materials and static geometry before this pass is created.
  scene.traverse(object=>{
    const materials=(Array.isArray(object.material)?object.material:[object.material])
      .filter(mat=>mat?.userData?.streetMirror);
    if(!materials.length)return;
    pavement.push({object,materials,wasVisible:true});
    for(const mat of materials)mirrors.add(mat.userData.streetMirror);
  });
  const viewProjection=new T.Matrix4(), frustum=new T.Frustum(), worldBox=new T.Box3();
  const finiteVec=v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
  function needsReflection(renderer,camera){
    if(camera.isArrayCamera||(!camera.isPerspectiveCamera&&!camera.isOrthographicCamera)||
      (renderer.xr.enabled&&renderer.xr.isPresenting))return true;
    // Match WebGLRenderer's clip convention, but test the pavement's world AABB.
    viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(viewProjection,T.WebGLCoordinateSystem,camera.reversedDepth);
    if(frustum.planes.some(p=>!finiteVec(p.normal)||!Number.isFinite(p.constant)))return true;
    return pavement.some(({object,materials})=>{
      if(!materials.some(mat=>mat.visible))return false;
      let manualMatrix=false;
      for(let node=object;node;node=node.parent){
        if(node.visible===false)return false;
        if(!node.matrixAutoUpdate||!node.matrixWorldAutoUpdate)manualMatrix=true;
        if(node===scene)break;
      }
      const geometry=object.geometry;
      if(manualMatrix||object.frustumCulled!==true||!object.isMesh||object.isInstancedMesh||object.isSkinnedMesh||
        object.isBatchedMesh||!geometry?.isBufferGeometry||geometry.morphAttributes.position?.length||
        materials.some(mat=>mat.visible&&mat.displacementMap))return true;
      const position=geometry.getAttribute('position');
      if(!position?.count||position.isGLBufferAttribute)return true;
      if(geometry.boundingBox===null)geometry.computeBoundingBox();
      if(!geometry.boundingBox?.isBox3)return true;
      object.updateWorldMatrix(true,false);
      worldBox.copy(geometry.boundingBox);
      if(worldBox.isEmpty())return true;
      worldBox.applyMatrix4(object.matrixWorld);
      if(!finiteVec(worldBox.min)||!finiteVec(worldBox.max))return true;
      // Allow for Float32 GPU clip rounding (notably the far plane with a .045 near).
      return frustum.intersectsBox(worldBox.expandByScalar(.1));
    });
  }
  return {
    dispose(){
      plane.dispose(); // Reflector owns its material and render target, not the supplied geometry.
      plane.geometry.dispose();
    },
    update(renderer,camera,budget,time,enabled=true,reference=false){
      if(!mirrors.size)return;
      if(typeof budget==='string')budget=QUALITY_PRESETS[budget]?.reflection??null;
      const active=(enabled&&budget)?1:0;
      for(const wet of mirrors){wet.time.value=time;wet.active.value=active;}
      if(!active)return;
      camera.updateWorldMatrix(true,false);
      if(!reference&&!needsReflection(renderer,camera))return;
      const {scale,cap,samples}=budget;
      const {width:w,height:h}=computeReflectionTargetSize({
        domWidth:renderer.domElement.width,
        domHeight:renderer.domElement.height,
        aspect:camera.aspect,
        scale,
        cap,
      });
      const target=plane.getRenderTarget();
      // Only the mirror colour is sampled; skip resolving its MSAA depth.
      target.resolveDepthBuffer=false;
      const changedSamples=target.samples!==samples;
      target.samples=samples;
      if(target.width!==w||target.height!==h)target.setSize(w,h);
      else if(changedSamples)target.dispose();
      for(const surface of pavement){surface.wasVisible=surface.object.visible;surface.object.visible=false;}
      try {
        plane.onBeforeRender(renderer,scene,camera);
      } finally {
        for(const surface of pavement)surface.object.visible=surface.wasVisible;
      }
      for(const wet of mirrors){
        wet.texture.value=target.texture;
        wet.matrix.value.copy(plane.material.uniforms.textureMatrix.value).multiply(inverse);
      }
    }
  };
}
