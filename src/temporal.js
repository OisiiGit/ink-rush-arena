import * as T from '../vendor/three.module.js';

// Rigid motion is captured in the opaque draw itself. There is one prior
// transform per joint or instance, never a second render of the players.
// The unbatched and batched variants can share one Blender geometry.
const attached=new WeakMap();

function poseStream(mesh,count) {
  const geometry=mesh.geometry;
  const name=mesh.isInstancedMesh?'priorInstance':'priorObject';
  let stream=geometry.getAttribute(name);
  if(!stream||stream.count<count){
    const slots=mesh.isInstancedMesh?Math.max(12,count):1;
    stream=new T.InstancedBufferAttribute(new Float32Array(16*slots),16);
    stream.setUsage(T.DynamicDrawUsage);
    geometry.setAttribute(name,stream);
  }
  return stream;
}

// Include each joint's identity, since visible instances are compacted on
// every frame. Changing hat, LOD or leaving the frustum breaks continuity.
export class PoseHistory {
  constructor(){
    this.records=new WeakMap();
    this.world=new T.Matrix4();
    this.serial=0;
    this.capture=object=>{
      if(!object.isMesh)return;
      const material=object.material;
      if(!material.colorWrite||material.transparent||
        !(material.isMeshStandardMaterial||material.isMeshBasicMaterial))return;
      const capacity=object.isInstancedMesh?object.instanceMatrix.count:1;
      const count=object.isInstancedMesh?object.count:1;
      if(!count)return;
      let record=this.records.get(object);
      if(!record || record.geometry!==object.geometry){
        const stream=poseStream(object,capacity);
        record={geometry:object.geometry,stream,previous:new Float32Array(capacity*16),staging:new Float32Array(capacity*16),
          ids:new Map(),next:new Map(),count:0,last:-1};
        this.records.set(object,record);
      }
      const {stream,previous,staging,ids,next}=record;
      // Multiple unbatched draws of one shared mesh (e.g. two podium
      // winners in matching outfits) must never inherit each other's pose.
      const conflict=attached.get(stream)===this.frame;
      attached.set(stream,this.frame);
      const active=!conflict&&this.valid&&record.last===this.serial-1;
      const keys=object.userData.poseKeys;
      const dest=stream.array;
      next.clear();
      for(let i=0;i<count;i++){
        const offset=i*16;
        if(object.isInstancedMesh){
          object.getMatrixAt(i,this.world);
          this.world.premultiply(object.matrixWorld);
        }else this.world.copy(object.matrixWorld);
        this.world.toArray(staging,offset);
        const key=keys?keys[i]:i;
        const source=keys?ids.get(key):i;
        const k=source*16;
        const v=this.world.elements;
        // Reject respawns and recycled particles rather than streaking
        // across the whole screen. w=0 marks missing history on the GPU.
        if(active && source<record.count &&
           (v[12]-previous[k+12])**2+(v[13]-previous[k+13])**2+(v[14]-previous[k+14])**2<6.25){
          for(let j=0;j<16;j++)dest[offset+j]=previous[k+j];
        }else dest.fill(0,offset,offset+16);
        if(keys)next.set(key,i);
      }
      record.previous=staging;record.staging=previous;
      record.ids=next;record.next=ids;
      record.last=this.serial;
      record.count=count;
      stream.clearUpdateRanges();
      stream.addUpdateRange(0,16*count);
      stream.needsUpdate=true;
    };
  }
  begin(scene,valid){
    this.valid=valid;
    this.serial++;
    this.frame={};
    scene.updateMatrixWorld();
    scene.traverseVisible(this.capture);
  }
}

export function sampleOffset(index,base){
  let offset=0,place=1;
  for(let n=index;n>0;n=Math.floor(n/base)){
    place/=base;
    offset+=place*(n%base);
  }
  return offset-.5;
}

// History is in the coordinate system of the last *presented* frame.
// Camera jumps, tab suspends, pressure-driven size changes and ADS are cuts.
export class CameraHistory {
  constructor(){
    this.position=new T.Vector3();
    this.rotation=new T.Quaternion();
    this.projection=new T.Matrix4();
    this.clip=new T.Matrix4();
    this.jitter=new T.Vector2();
    this.reset();
  }
  reset(){this.scene=null;this.sequence=0;}
  accepts(scene,camera,w,h,dt){
    if(this.scene!==scene||dt<=0||dt>.155||this.width!==w||this.height!==h||
       this.light!==scene.userData.timeOfDay||this.cut!==scene.userData.cut||
       this.position.distanceToSquared(camera.position)>4||
       Math.abs(this.rotation.dot(camera.quaternion))<.968)return false;
    const a=this.projection.elements,b=camera.projectionMatrix.elements;
    return Math.abs(a[5]/b[5]-1)<.085&&Math.abs(a[0]/b[0]-1)<.085&&
      Math.abs(a[8]-b[8])<.028&&Math.abs(a[9]-b[9])<.028;
  }
  save(scene,camera,w,h,original,offset){
    this.scene=scene;
    this.light=scene.userData.timeOfDay;
    this.cut=scene.userData.cut;
    this.width=w;this.height=h;
    this.position.copy(camera.position);
    this.rotation.copy(camera.quaternion);
    this.projection.copy(original);
    this.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    this.jitter.copy(offset);
    this.sequence++;
  }
}
