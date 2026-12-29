import test from 'node:test';
import assert from 'node:assert/strict';
import {extractMp4Audio,isMovie} from '../src/mp4-audio.js';
import {audioOnly} from '../src/audio-import.js';
const atom=(type,...parts)=>{const a=Buffer.alloc(8+parts.reduce((s,p)=>s+p.length,0));a.writeUInt32BE(a.length);a.write(type,4);let off=8;for(const p of parts){Buffer.from(p).copy(a,off);off+=p.length;}return a;};
const nums=(...v)=>{const b=Buffer.alloc(v.length*4);v.forEach((n,i)=>b.writeUInt32BE(n,i*4));return b;};
test('video formats recognised even when iPhone reports no MIME type',()=>{assert.equal(isMovie({name:'IMG_1234.MOV',type:''}),true);assert.equal(isMovie({name:'music.mp3',type:'audio/mpeg'}),false);});
test('remux removes all non-audio data and preserves exact audio chunks',async()=>{
 const ftyp=atom('ftyp',Buffer.from('isom'),nums(0),Buffer.from('isom'));
 const payload=Buffer.from([100,101,1,2,3,200,201,4,5,6,7,250]);
 const mdat=atom('mdat',payload),start=ftyp.length+8;
 const stco=atom('stco',nums(0,2,start+2,start+7));
 const stsc=atom('stsc',nums(0,1,1,1,1));
 const stsz=atom('stsz',nums(0,0,2,3,4));
 const audio=atom('trak',atom('mdia',atom('hdlr',nums(0,0),Buffer.from('soun')),atom('minf',atom('stbl',stco,stsc,stsz))));
 const video=atom('trak',atom('mdia',atom('hdlr',nums(0,0),Buffer.from('vide'))));
 const file=new Blob([ftyp,mdat,atom('moov',atom('mvhd',nums(0)),audio,video)]);
 const converted=await audioOnly(file,'IMG_1111.MOV');assert.equal(converted.filename,'IMG_1111.m4a');assert.equal(converted.blob.type,'audio/mp4');assert.equal(converted.converted,true);
 const result=Buffer.from(await converted.blob.arrayBuffer());
 const moov=result.readUInt32BE(0);assert.equal(result.toString('ascii',moov+4,moov+8),'moov');const o=moov+result.readUInt32BE(moov);assert.equal(result.toString('ascii',o+4,o+8),'mdat');
 assert.deepEqual([...result.subarray(o+8,o+8+7)],[1,2,3,4,5,6,7]);assert.equal(result.indexOf(Buffer.from('vide')),-1);
 const table=result.indexOf(Buffer.from('stco'));assert.equal(result.readUInt32BE(table+12),o+8);assert.equal(result.readUInt32BE(table+16),o+11);
});
test('no audio track reports an actionable error',async()=>{const f=new Blob([atom('moov',atom('mvhd',nums(0)),atom('trak',atom('mdia',atom('hdlr',nums(0,0),Buffer.from('vide')))))]);await assert.rejects(extractMp4Audio(f),/Aucune piste audio/);});

test('audio import preserves existing audio, rejects unsupported video instead of storing images',async()=>{
 const b=new Blob(['audio'],{type:'audio/mpeg'});
 const r=await audioOnly(b,'test.mp3');assert.equal(r.blob,b);assert.equal(r.converted,false);
 await assert.rejects(audioOnly(new Blob(['video'],{type:'video/webm'}),'test.webm'),/Format vidéo/);
});
test('spatial/alternate soundtrack does not take priority over ordinary AAC',async()=>{
 const ftyp=atom('ftyp',Buffer.from('isom'),nums(0),Buffer.from('isom'));
 const mdat=atom('mdat',Buffer.from([1,2,3,4,5,6])),start=ftyp.length+8;
 const track=(codec,pos)=>atom('trak',atom('mdia',atom('hdlr',nums(0,0),Buffer.from('soun')),atom('minf',atom('stbl',
  atom('stco',nums(0,1,pos)),atom('stsc',nums(0,1,1,1,1)),atom('stsz',nums(0,3,1)),atom('stsd',nums(0,1),atom(codec))))));
 const file=new Blob([ftyp,mdat,atom('moov',atom('mvhd',nums(0)),track('apac',start),track('mp4a',start+3))]);
 const out=Buffer.from(await (await extractMp4Audio(file)).arrayBuffer());
 const o=out.readUInt32BE(0)+out.readUInt32BE(out.readUInt32BE(0));assert.deepEqual([...out.subarray(o+8)],[4,5,6]);assert.equal(out.indexOf(Buffer.from('apac')),-1);
});
