import test from 'node:test';
import assert from 'node:assert/strict';
import {extractSample,analysisPoint} from '../src/media-sample.js';
function wave(seconds,rate=8000){
 const n=seconds*rate*2,a=Buffer.alloc(44+n);a.write('RIFF',0);a.writeUInt32LE(36+n,4);a.write('WAVEfmt ',8);a.writeUInt32LE(16,16);a.writeUInt16LE(1,20);a.writeUInt16LE(1,22);a.writeUInt32LE(rate,24);a.writeUInt32LE(rate*2,28);a.writeUInt16LE(2,32);a.writeUInt16LE(16,34);a.write('data',36);a.writeUInt32LE(n,40);return new Blob([a],{type:'audio/wav'});
}
test('long WAV excerpt is capped and starts at requested time',async()=>{
 const input=wave(660);
 const clip=await extractSample(input,{name:'recording.wav',duration:660,at:330});
 assert.equal(clip.start,330);assert.equal(clip.duration,40);assert.equal(clip.blob.size,44+40*8000*2);
 const b=Buffer.from(await clip.blob.arrayBuffer());assert.equal(b.readUInt32LE(40),640000);assert.equal(b.readUInt32LE(4),b.length-8);
});
test('MP3 frame slicing limits analysis to forty seconds',async()=>{
 // MPEG-1 Layer III frame headers, 128kbps at 44.1kHz. This synthetic
 // byte fixture only tests parsing and slicing, not compressed audio decoding.
 const frame=Buffer.alloc(417);frame.set([0xff,0xfb,0x90,0x64]);
 const input=new Blob(Array.from({length:4000},()=>frame),{type:'audio/mpeg'});
 const clip=await extractSample(input,{name:'recording.mp3',duration:104.49,at:15});
 assert.ok(clip.start>=13&&clip.start<=16);assert.ok(clip.duration>=39&&clip.duration<=40.1);assert.ok(clip.blob.size<input.size);
});
test('short tracks start at zero and end-near positions remain bounded',()=>{
 assert.equal(analysisPoint(20,10),0);assert.equal(analysisPoint(720),15);assert.equal(analysisPoint(720,719),710);
});
