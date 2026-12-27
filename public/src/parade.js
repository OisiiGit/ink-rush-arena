import * as T from '../vendor/three.module.js';
import { Toys } from './scenery.js';

// Poses stay independent. Equal geometry/material pairs share one instanced draw,
// even when a sleeve, a nozzle or a hat moves relative to its own parent.
export class CrowdDraw {
  constructor(scene,capacity){
    this.scene=scene;
    this.capacity=capacity;
    this.batches=new Map();
    this.view=new T.Vector3();
    this.shadows=shadowFigures(capacity);
    this.scene.add(this.shadows);
    this.addPiece=part=>{
      if(!part.isMesh)return;
      const key=part.geometry.id;
      let mesh=this.batches.get(key);
      if(!mesh){
        mesh=new T.InstancedMesh(part.geometry,part.material,this.capacity);
        mesh.name='Runner / '+part.parent.name;
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        mesh.count=0;
        mesh.userData.poseKeys=[];
        mesh.frustumCulled=false;
        mesh.receiveShadow=part.receiveShadow;
        this.batches.set(key,mesh);
        this.scene.add(mesh);
      }
      mesh.castShadow=(!this.useProxy&&part.castShadow)||(mesh.count!==0&&mesh.castShadow);
      mesh.userData.poseKeys[mesh.count]=part.id;
      mesh.setMatrixAt(mesh.count++,part.matrixWorld);
    };
  }
  begin(){
    for(const mesh of this.batches.values())mesh.count=0;
    this.shadows.count=0;
  }
  pose(actor,camera,budget){
    if(!actor.root.visible||!actor.puppet.visible)return;
    actor.root.updateWorldMatrix(true,true);
    const v=this.view.setFromMatrixPosition(actor.puppet.matrixWorld);
    v.y+=.85;v.applyMatrix4(camera.matrixWorldInverse);
    // Include the gun and jump pose near all four clip edges. Offscreen
    // silhouettes still cast into the play area, especially at sunset.
    const p=camera.projectionMatrix.elements;
    this.useProxy=budget&&actor.far;
    const margin=this.useProxy?1.95:4.2;
    const visible=v.z<margin&&Math.abs(v.x)<margin-v.z/p[0]&&Math.abs(v.y)<margin-v.z/p[5];
    if(visible)actor.puppet.traverseVisible(this.addPiece);
    if(this.useProxy||!visible)this.shadows.setMatrixAt(this.shadows.count++,actor.puppet.matrixWorld);
    actor.root.visible=false;
  }
  end(){
    for(const mesh of this.batches.values()){
      mesh.visible=mesh.count>0;
      if(mesh.visible)mesh.instanceMatrix.needsUpdate=true;
    }
    this.shadows.visible=this.shadows.count>0;
    if(this.shadows.visible)this.shadows.instanceMatrix.needsUpdate=true;
  }
  dispose(){
    for(const mesh of this.batches.values()){
      mesh.removeFromParent();mesh.dispose();
    }
    this.batches.clear();
    this.shadows.removeFromParent();this.shadows.dispose();
    this.shadows.material.dispose();this.shadows.geometry.dispose();
  }
}

// Shadow-casters only. Preserve the ears, tank and barrel at distances where
// the controller, buckles and individual foot treads are smaller than a texel.
function shadowFigures(capacity){
  const t=new Toys(),ink='#000000';
  t.add('nut',ink,0,1.478,0,1.51,1.175,1.22);
  for(const side of [-1,1]){
    t.add('cone',ink,.54*side,1.98,0,.47,.6,.36,0,0,-.17*side);
    t.add('box',ink,.234*side,.225,.054,.36,.43,.49);
  }
  t.add('nut',ink,0,.689,0,.95,.89,.795);
  t.add('rod',ink,0,.803,-.531,.54,.764,.54);
  t.add('bead',ink,.543,.658,.119,.36,.45,.34);
  t.add('rod',ink,-.61,.822,.58,.424,1.02,.424,Math.PI/2);
  const {geometry,material}=t.build(false,true);
  material.colorWrite=material.depthWrite=material.depthTest=false;
  const mesh=new T.InstancedMesh(geometry,material,capacity);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled=false;
  mesh.castShadow=true;
  mesh.count=0;mesh.visible=false;
  return mesh;
}
