import {EventEmitter} from 'node:events';
vi.mock('../task-process.js',()=>({createTaskProcess:vi.fn()}));
import {BackgroundProfileReader} from '../background-profile-reader.js';
import type {TaskWorker} from '../../modules/comparison/services/background-comparison-service.js';
import type {MapRecord} from '../../modules/maps/types/map.js';
import type {TowerPlayerProfile} from '../../modules/tower-player-profiles/types/tower-player-profile.js';
const input={mapHash:'a'.repeat(64),category:'hero' as const,towerId:'h001'};
function setup(){
 const children:TaskWorker[]=[];
 const create=vi.fn((_url:URL,_request:unknown)=>{const child=Object.assign(new EventEmitter(),{terminate:vi.fn(async()=>0)});children.push(child);return child;});
 const reader=new BackgroundProfileReader({listMaps:()=>[{fileHash:input.mapHash,deletedAt:null,dataDirectory:'source-map'} as MapRecord]},new URL('file:///profile.js'),create);
 return {reader,children,create};
}
afterEach(()=>vi.useRealTimers());
it('queues reads, preserves complete profiles and retires each owned process',async()=>{
 const {reader,children,create}=setup(),a=reader.get(input),b=reader.get(input),profile={towerName:'塔',skills:[{sourceProof:{retained:true}}]} as unknown as TowerPlayerProfile;
 await vi.waitFor(()=>expect(children).toHaveLength(1));expect(create.mock.calls[0][1]).toMatchObject({input});children[0].emit('message',{ok:true,profile});await expect(a).resolves.toBe(profile);
 await vi.waitFor(()=>expect(children).toHaveLength(2));children[1].emit('message',{ok:true,profile:null});await expect(b).resolves.toBeNull();expect(children[0].terminate).toHaveBeenCalledTimes(1);
});
it('exit cancels active and queued reads, with no process left waiting on shutdown',async()=>{
 const {reader,children}=setup(),a=reader.get(input),b=reader.get(input);const rejected=Promise.all([expect(a).rejects.toThrow('停止'),expect(b).rejects.toThrow('停止')]);
 await vi.waitFor(()=>expect(children).toHaveLength(1));await reader.dispose();await rejected;expect(children).toHaveLength(1);expect(children[0].terminate).toHaveBeenCalledTimes(1);await expect(reader.get(input)).rejects.toThrow('停止');
});
it.each(['invalid','error','exit'])('recovers after %s and ignores late previous responses',async kind=>{
 const {reader,children}=setup(),a=reader.get(input),rejected=expect(a).rejects.toThrow();await vi.waitFor(()=>expect(children).toHaveLength(1));
 if(kind==='error')children[0].emit('error',new Error('failed'));else if(kind==='exit')children[0].emit('exit',1);else children[0].emit('message',{ok:true});await rejected;
 const retry=reader.get(input);await vi.waitFor(()=>expect(children).toHaveLength(2));children[0].emit('message',{ok:true,profile:{old:true}});children[1].emit('message',{ok:true,profile:null});await expect(retry).resolves.toBeNull();
});
it('times out a stuck reader and permits retry',async()=>{
 vi.useFakeTimers();const {reader,children}=setup(),task=reader.get(input),rejected=expect(task).rejects.toThrow('超时');await vi.advanceTimersByTimeAsync(120001);await rejected;expect(children[0].terminate).toHaveBeenCalledTimes(1);
});
