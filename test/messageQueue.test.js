import test from 'node:test';
import assert from 'node:assert/strict';
import MessageQueue from '../src/utils/messageQueue.js';
const msg = remoteJid => ({key:{remoteJid}});
test('busy chat does not block another chat; same chat stays ordered', async () => {
 const queue = new MessageQueue(2);
 let release;
 const gate = new Promise(resolve => {release=resolve;});
 const order=[];
 const first=queue.add(msg('a'),async()=>{await gate;order.push('a1');});
 const second=queue.add(msg('a'),()=>order.push('a2'));
 try {await queue.add(msg('b'),()=>order.push('b')); assert.deepEqual(order,['b']);}
 finally {release();}
 await Promise.all([first,second]);
 assert.deepEqual(order,['b','a1','a2']);
});
test('pause persists until resume',async()=>{
 const queue=new MessageQueue();
 queue.pause();
 let ran=false;
 const pending=queue.add(msg('a'),()=>{ran=true;});
 assert.equal(ran,false);
 queue.resume();
 await pending;
 assert.equal(ran,true);
});
