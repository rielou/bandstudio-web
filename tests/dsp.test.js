import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze,transform,transposedKey} from '../src/dsp.js';
const SR=44100;
function tone(freq,n=SR*2){const left=Float32Array.from({length:n},(_,i)=>.3*Math.sin(2*Math.PI*freq*i/SR)); return {name:'original',left,right:left.slice()};}
function frequency(a){let cross=0;const start=5000,end=a.length-5000;for(let i=start+1;i<end;i++)if(a[i-1]<0&&a[i]>=0)cross++;return cross*SR/(end-start);}
test('key names transpose chromatically',()=>{assert.equal(transposedKey('C',2),'D');assert.equal(transposedKey('C',-1),'B');assert.equal(transposedKey('B',1),'C')});
test('tempo modified independently of pitch',()=>{const t=transform([tone(440)],.75,0)[0];assert.equal(t.left.length,Math.round(SR*2/.75));assert.ok(Math.abs(frequency(t.left)-440)<20)});
test('pitch shifts while duration is preserved',()=>{const t=transform([tone(440)],1,3)[0];assert.equal(t.left.length,SR*2);assert.ok(Math.abs(frequency(t.left)-440*2**(.25))<30)});
test('same timeline applied to all tracks',()=>{const t=tone(440),second={name:'bass',left:t.left.map(x=>x*.5),right:t.right.map(x=>x*.5)};const [a,b]=transform([t,second],1.2,-2);assert.equal(a.left.length,b.left.length);for(let i=0;i<a.left.length;i+=113)assert.ok(Math.abs(a.left[i]*.5-b.left[i])<1e-6);});
test('silence does not invent a key or BPM',()=>{const s=new Float32Array(SR);const result=analyze({left:s,right:s},SR);assert.equal(result.key,null);assert.equal(result.bpm,null)});
test('synthetic beat train yields approximate BPM',()=>{const n=SR*12,a=new Float32Array(n);for(let i=0;i<n;i++){const local=i%(SR/2);if(local<900)a[i]=Math.exp(-local/200)*Math.sin(2*Math.PI*90*local/SR);}const x=analyze({left:a,right:a},SR);assert.ok(x.bpm>=116&&x.bpm<=124,'BPM='+x.bpm)});
