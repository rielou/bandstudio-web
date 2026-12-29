import test from 'node:test';
import assert from 'node:assert/strict';
import {decode,captureTrack,SR} from '../src/audio.js';

const samples=new Float32Array(SR).fill(.25);
const decoded={duration:1,sampleRate:SR,numberOfChannels:1,getChannelData:()=>samples};
test('null from Safari OfflineAudioContext is recovered using live decoder',async()=>{
 globalThis.window={OfflineAudioContext:class{decodeAudioData(){return Promise.reject(null);}},AudioContext:class{decodeAudioData(){return Promise.resolve(decoded);}}};
 const track=await decode(new ArrayBuffer(16));assert.equal(track.left.length,SR);assert.equal(track.right[100],.25);
});
test('native decoding failure has an actionable message, never null',async()=>{
 // Live context from the previous test is deliberately reused to mirror the app.
 globalThis.window.OfflineAudioContext=class{decodeAudioData(){return Promise.reject(null);}};
 // Close-by-state is avoided by returning an intentionally invalid data error
 // from the active decoder in a fresh module instance.
 const {decode:failDecode}=await import('../src/audio.js?fail');
 globalThis.window.AudioContext=class{decodeAudioData(){return Promise.reject(null);}};
 await assert.rejects(failDecode(new ArrayBuffer(16)),/Safari n’a pas décodé/);
});
test('native playback fallback captures PCM, starts playback and context on the tap, and closes them',async()=>{
 let processor,media,closed=false,resumed=false,played=false;
 const connection=()=>({connect(){},disconnect(){}});
 class C {
  sampleRate=SR;destination={};
  createMediaElementSource(){return connection();}
  createScriptProcessor(){processor=connection();return processor;}
  createGain(){return {...connection(),gain:{value:1}};}
  resume(){resumed=true;return Promise.resolve();}
  close(){closed=true;return Promise.resolve();}
 }
 globalThis.window={AudioContext:C};
 globalThis.document={createElement(){media={duration:660,readyState:4,paused:true,seeking:false,currentTime:0,load(){},removeAttribute(){},pause(){this.paused=true;},play(){played=true;this.paused=false;queueMicrotask(()=>{this.onloadedmetadata();const sample=new Float32Array(4096).fill(.2);for(let i=0;i<35;i++)processor.onaudioprocess({inputBuffer:{numberOfChannels:1,getChannelData:()=>sample}});});return Promise.resolve();}};return media;}};
 const pending=captureTrack(new Blob(['test']),330,3);
 assert.ok(resumed&&played);
 const out=await pending;assert.equal(out.left.length,SR*3);assert.ok(Math.abs(out.right[100]-.2)<1e-6);assert.ok(closed&&media.paused);assert.equal(media.currentTime,330);
});
