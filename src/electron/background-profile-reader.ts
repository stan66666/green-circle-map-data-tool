import path from 'node:path';
import {createTaskProcess} from './task-process.js';
import type {TaskWorker} from '../modules/comparison/services/background-comparison-service.js';
import type {MapRecord} from '../modules/maps/types/map.js';
import type {TowerPlayerProfile,TowerPlayerProfileRequest} from '../modules/tower-player-profiles/types/tower-player-profile.js';

export class BackgroundProfileReader {
  private queue:Promise<unknown>=Promise.resolve();
  private pending=0;
  private disposed=false;
  private cancelActive:(()=>void)|undefined;
  constructor(private repository:{listMaps():MapRecord[]},private workerUrl:URL,private create=createTaskProcess){}
  get(input:TowerPlayerProfileRequest):Promise<TowerPlayerProfile|null>{
    if(this.disposed)return Promise.reject(new Error('资料读取已停止'));
    if(this.pending>=4)return Promise.reject(new Error('资料读取请求较多，请稍后重试'));
    const map=this.repository.listMaps().find(m=>m.deletedAt===null&&m.fileHash.toLowerCase()===input.mapHash.toLowerCase());
    if(!map)return Promise.resolve(null);
    const filePath=path.join(map.dataDirectory,'artifacts/player_profiles/player_profiles.json');
    this.pending++;
    const task=this.queue.then(()=>{if(this.disposed)throw new Error('资料读取已停止');return this.run(filePath,input);});
    this.queue=task.catch(()=>undefined);
    return task.finally(()=>{this.pending--;});
  }
  async dispose(){this.disposed=true;this.cancelActive?.();await this.queue;}
  private run(filePath:string,input:TowerPlayerProfileRequest):Promise<TowerPlayerProfile|null>{
    return new Promise((resolve,reject)=>{
      let child:TaskWorker;
      try{child=this.create(this.workerUrl,{filePath,input});}catch(error){reject(error);return;}
      let finished=false;
      const finish=(profile:TowerPlayerProfile|null,error?:Error)=>{
        if(finished)return;finished=true;clearTimeout(timer);this.cancelActive=undefined;
        void child.terminate().then(()=>{child.removeAllListeners();error?reject(error):resolve(profile);},reject);
      };
      const timer=setTimeout(()=>finish(null,new Error('资料读取超时，请重试')),120000);
      this.cancelActive=()=>finish(null,new Error('资料读取已停止'));
      child.on('message',(m:{ok:boolean;profile:TowerPlayerProfile|null;message?:string})=>{
        if(m?.ok===true&&(m.profile===null||m.profile&&typeof m.profile==='object'))finish(m.profile);
        else finish(null,new Error(m?.message??'资料读取结果无效'));
      });
      child.once('error',error=>finish(null,error));
      child.once('exit',()=>{if(!finished)finish(null,new Error('资料读取进程提前退出'));});
    });
  }
}
