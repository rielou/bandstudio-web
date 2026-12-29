import {analyze,transform} from './dsp.js';
self.onmessage=({data})=>{try{
 if(data.type==='analyze'){const result=analyze(data.track,data.sampleRate);self.postMessage({type:'result',result});}
 else if(data.type==='transform'){const result=transform(data.tracks,data.tempo,data.pitch,(fraction)=>self.postMessage({type:'progress',fraction}));const transfer=result.flatMap(t=>[t.left.buffer,t.right.buffer]);self.postMessage({type:'result',result},transfer);}
 }catch(e){self.postMessage({type:'error',message:e?.message||String(e)});}
};
