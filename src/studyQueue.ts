import type { StudyEvent } from './studyMath';
type Snapshot = {events:StudyEvent[];pending:string[]};
type Storage = {getItem:(key:string)=>Promise<string|null>;setItem:(key:string,value:string)=>Promise<void>};
// Disk mutations serialize; network requests never block new local checkpoints.
export class StudyQueue {
  private data:Snapshot={events:[],pending:[]};
  private queue:Promise<unknown>=Promise.resolve();
  private syncing:Promise<void>|null=null;
  private initialized=false;
  private key:string;
  private storage:Storage;
  private notify:(events:StudyEvent[])=>void;
  constructor(key:string,storage:Storage,notify:(events:StudyEvent[])=>void){this.key=key;this.storage=storage;this.notify=notify;}
  private serialize<T>(work:()=>Promise<T>):Promise<T>{const result=this.queue.catch(()=>{}).then(work);this.queue=result;return result;}
  private async persist(){await this.storage.setItem(this.key,JSON.stringify(this.data));this.notify([...this.data.events]);}
  async init(){await this.serialize(async()=>{if(this.initialized)return;const raw=await this.storage.getItem(this.key);if(raw){const parsed=JSON.parse(raw);if(!Array.isArray(parsed.events)||!Array.isArray(parsed.pending))throw new Error('Çalışma kaydı okunamadı.');this.data=parsed;}this.initialized=true;this.notify([...this.data.events]);});}
  async append(event:StudyEvent){await this.serialize(async()=>{if(!this.initialized)throw new Error('Kayıt hazır değil.');if(!this.data.events.some(e=>e.id===event.id)){this.data.events.push(event);this.data.pending.push(event.id);}await this.persist();});}
  async hasPending(){await this.init();return this.serialize(async()=>this.data.pending.length>0);}
  sync(upload:(events:StudyEvent[])=>Promise<string[]>,download:()=>Promise<StudyEvent[]>):Promise<void>{
    if(this.syncing)return this.syncing;
    this.syncing=this.runSync(upload,download).finally(()=>{this.syncing=null;});return this.syncing;
  }
  private async runSync(upload:(events:StudyEvent[])=>Promise<string[]>,download:()=>Promise<StudyEvent[]>){
    await this.init();
    for(let batch=0;batch<20;batch++){
      const snapshot=await this.serialize(async()=>{const ids=new Set(this.data.pending.slice(0,200));return this.data.events.filter(e=>ids.has(e.id));});
      if(!snapshot.length)break;
      const accepted=new Set(await upload(snapshot));if(!accepted.size)throw new Error('Kayıtlar doğrulanamadı.');
      await this.serialize(async()=>{this.data.pending=this.data.pending.filter(id=>!accepted.has(id));await this.persist();});
    }
    const remote=await download();
    await this.serialize(async()=>{this.data.events=Array.from(new Map([...this.data.events,...remote].map(e=>[e.id,e])).values());await this.persist();});
  }
}
