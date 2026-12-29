// Extract a regular MP4/MOV audio track without loading, decoding or copying the video.
// ISO BMFF chunk tables determine the exact byte ranges occupied by audio samples.
const U32=0xffffffff;
const text=(b,p)=>String.fromCharCode(...b.subarray(p,p+4));
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
function size64(v,p){const hi=v.getUint32(p),lo=v.getUint32(p+4);const n=hi*2**32+lo;if(!Number.isSafeInteger(n))throw Error('Fichier trop grand');return n;}
function boxes(b,start=0,end=b.length){const out=[],v=view(b);for(let p=start;p+8<=end;){let size=v.getUint32(p),head=8;const type=text(b,p+4);if(size===1){if(p+16>end)throw Error('Atome incomplet');size=size64(v,p+8);head=16;}else if(size===0)size=end-p;if(size<head||p+size>end)throw Error('Structure MP4 invalide');out.push({type,start:p,end:p+size,payload:p+head,head});p+=size;}return out;}
function nested(b,box,type){return boxes(b,box.payload,box.end).find(x=>x.type===type);}
function atom(type,parts){const n=8+parts.reduce((s,p)=>s+p.length,0);if(n>U32)throw Error('Atome trop grand');const a=new Uint8Array(n),v=view(a);v.setUint32(0,n);for(let i=0;i<4;i++)a[4+i]=type.charCodeAt(i);let offset=8;for(const p of parts){a.set(p,offset);offset+=p.length;}return a;}
function original(b,box){return b.slice(box.start,box.end);}
function brand(){return atom('ftyp',[Uint8Array.from([77,52,65,32,0,0,0,0,77,52,65,32,105,115,111,109,109,112,52,50])]);}
async function topLevel(file){const list=[];for(let p=0;p+8<=file.size;){const b=new Uint8Array(await file.slice(p,Math.min(file.size,p+16)).arrayBuffer()),v=view(b);let n=v.getUint32(0),head=8;if(n===1){if(b.length<16)throw Error('Atome incomplet');n=size64(v,8);head=16;}else if(n===0)n=file.size-p;if(n<head||p+n>file.size)throw Error('Fichier MP4 incomplet');list.push({type:text(b,4),start:p,end:p+n,payload:p+head});p+=n;}return list;}
export function isMovie(file){return /^video\//i.test(file.type||'')||/\.(mp4|mov|m4v|3gp|3g2|qt)$/i.test(file.name||'')||(!/^audio\//i.test(file.type||'')&&/\.(webm|mkv|avi|mpeg|mpg|wmv|mts|m2ts)$/i.test(file.name||''));}
// iPhone spatial video recordings can have several soundtrack tracks.
// Prefer ordinary AAC (mp4a), then other conventional audio codecs.
function audioTrack(b,tracks){
 const candidates=tracks.filter(t=>{const md=nested(b,t,'mdia'),h=md&&nested(b,md,'hdlr');return h&&h.payload+12<=h.end&&text(b,h.payload+8)==='soun';});
 const rank=t=>{const md=nested(b,t,'mdia'),mi=md&&nested(b,md,'minf'),st=mi&&nested(b,mi,'stbl'),sd=st&&nested(b,st,'stsd'),codec=sd&&sd.payload+16<=sd.end?text(b,sd.payload+12):'';return codec==='mp4a'?0:['alac','lpcm','sowt','twos','ac-3','ec-3'].includes(codec)?1:2;};
 return candidates.sort((a,c)=>rank(a)-rank(c))[0];
}

export async function extractMp4Audio(file){
 const top=await topLevel(file);if(top.some(x=>x.type==='moof'))throw Error('MP4 fragmenté : conversion nécessaire');
 const m=top.find(x=>x.type==='moov');if(!m||m.end-m.start>32*1024*1024)throw Error('Index vidéo inaccessible');
 const b=new Uint8Array(await file.slice(m.start,m.end).arrayBuffer()),moov=boxes(b)[0],v=view(b);
 const children=boxes(b,moov.payload,moov.end),tracks=children.filter(x=>x.type==='trak');
 const tr=audioTrack(b,tracks);
 if(!tr)throw Error('Aucune piste audio dans cette vidéo');
 const mdia=nested(b,tr,'mdia'), minf=nested(b,mdia,'minf'), stbl=nested(b,minf,'stbl'), stsc=nested(b,stbl,'stsc'), stsz=nested(b,stbl,'stsz'), offsets=nested(b,stbl,'stco')||nested(b,stbl,'co64');
 if(!stsc||!stsz||!offsets)throw Error('Table audio incompatible : conversion nécessaire');
 const chunkCount=v.getUint32(offsets.payload+4),step=offsets.type==='co64'?8:4,entryCount=v.getUint32(stsc.payload+4),fixed=v.getUint32(stsz.payload+4),samples=v.getUint32(stsz.payload+8);
 if(!chunkCount||!entryCount||chunkCount>1e6||samples>1e7||offsets.payload+8+chunkCount*step>offsets.end||stsc.payload+8+entryCount*12>stsc.end||(!fixed&&stsz.payload+12+samples*4>stsz.end))throw Error('Tables audio invalides');
 const entries=[];for(let i=0;i<entryCount;i++){const p=stsc.payload+8+i*12;entries.push([v.getUint32(p),v.getUint32(p+4)]);}
 if(entries[0][0]!==1||entries.some((x,i)=>!x[1]||(i&&x[0]<=entries[i-1][0])))throw Error('Chunks audio invalides');
 const chunks=[],relative=[];let sample=0,j=0,total=0;
 const mdats=top.filter(x=>x.type==='mdat');
 for(let i=0;i<chunkCount;i++){while(j+1<entries.length&&entries[j+1][0]<=i+1)j++;const count=entries[j][1];if(sample+count>samples)throw Error('Nombre d’échantillons invalide');let length=0;if(fixed)length=fixed*count;else for(let k=0;k<count;k++)length+=v.getUint32(stsz.payload+12+(sample+k)*4);sample+=count;const p=offsets.payload+8+i*step,start=step===8?size64(v,p):v.getUint32(p);if(!length||!mdats.some(m=>start>=m.payload&&start+length<=m.end))throw Error('Plage audio invalide');relative.push(total);total+=length;chunks.push(file.slice(start,start+length));}
 if(sample!==samples||total+8>U32)throw Error('Taille audio invalide');
 // Put the index first for Safari. Keep the original audio timing and codec,
 // and match the movie duration to the selected audio track when available.
 const ftyp=brand(),mdat=new Uint8Array(8),mdatv=view(mdat);mdatv.setUint32(0,total+8);mdat.set([109,100,97,116],4);
 const mvhd=children.find(x=>x.type==='mvhd');if(!mvhd)throw Error('En-tête vidéo absent');
 const tkhd=nested(b,tr,'tkhd');
 let movieHeader=original(b,mvhd);
 if(tkhd){const version=b[tkhd.payload],p=tkhd.payload+(version===1?28:20);if(p+(version===1?8:4)<=tkhd.end){const duration=version===1?size64(v,p):v.getUint32(p);if(duration>0&&mvhd.end-mvhd.payload>=32)movieHeader=setDuration(b,mvhd,'mvhd',duration);}}
 const moovLength=8+movieHeader.length+(tr.end-tr.start);
 for(let i=0;i<chunkCount;i++){const newOffset=ftyp.length+moovLength+8+relative[i],p=offsets.payload+8+i*step;if(step===8){v.setUint32(p,Math.floor(newOffset/2**32));v.setUint32(p+4,newOffset>>>0);}else{if(newOffset>U32)throw Error('Offset audio trop grand');v.setUint32(p,newOffset);}}
 const outMoov=atom('moov',[movieHeader,original(b,tr)]);
 return new Blob([ftyp,outMoov,mdat,...chunks],{type:'audio/mp4'});
}

// A bounded, independently playable M4A excerpt from a long MP4/MOV. No video
// bytes are read. Only complete audio chunks around the requested time are used.
const n32=(...values)=>{const a=new Uint8Array(values.length*4),v=view(a);values.forEach((n,i)=>v.setUint32(i*4,n));return a;};
function setDuration(b,box,kind,duration){
 const a=original(b,box),v=view(a),p=box.head,version=a[p];
 let off;
 if(kind==='tkhd')off=p+(version===1?28:20);
 else off=p+(version===1?24:16);
 if(version===1){v.setUint32(off,Math.floor(duration/2**32));v.setUint32(off+4,duration>>>0);}else v.setUint32(off,Math.min(U32,duration));
 return a;
}
function timescale(b,box){const v=view(b);return v.getUint32(box.payload+(b[box.payload]===1?20:12));}
function replaceChildren(b,box,replacements,omit=new Set()){return atom(box.type,boxes(b,box.payload,box.end).filter(c=>!omit.has(c.type)).map(c=>replacements.get(c.type)||original(b,c)));}
export async function extractMp4Excerpt(file,startSeconds=0,maxSeconds=40){
 const top=await topLevel(file);
 if(top.some(x=>x.type==='moof'))throw Error('Vidéo MP4 fragmentée non prise en charge pour l’analyse automatique.');
 const m=top.find(x=>x.type==='moov');if(!m||m.end-m.start>32*1024*1024)throw Error('Index MP4 indisponible.');
 const b=new Uint8Array(await file.slice(m.start,m.end).arrayBuffer()),moov=boxes(b)[0],v=view(b);
 const movie=boxes(b,moov.payload,moov.end),mvhd=movie.find(x=>x.type==='mvhd');
 const tr=audioTrack(b,movie.filter(x=>x.type==='trak'));
 if(!tr)throw Error('Aucune piste audio dans ce fichier.');
 const mdia=nested(b,tr,'mdia'),mdhd=nested(b,mdia,'mdhd'),tkhd=nested(b,tr,'tkhd'),minf=nested(b,mdia,'minf'),stbl=nested(b,minf,'stbl'),stsc=nested(b,stbl,'stsc'),stsz=nested(b,stbl,'stsz'),stts=nested(b,stbl,'stts'),stsd=nested(b,stbl,'stsd'),offsets=nested(b,stbl,'stco')||nested(b,stbl,'co64');
 if(!mvhd||!mdhd||!tkhd||!stsc||!stsz||!stts||!stsd||!offsets)throw Error('Index audio MP4 non compatible.');
 const scale=timescale(b,mdhd),movieScale=timescale(b,mvhd);if(!scale||!movieScale)throw Error('Horloge audio invalide.');
 const chunkCount=v.getUint32(offsets.payload+4),step=offsets.type==='co64'?8:4,entryCount=v.getUint32(stsc.payload+4),fixed=v.getUint32(stsz.payload+4),sampleCount=v.getUint32(stsz.payload+8),timingCount=v.getUint32(stts.payload+4);
 if(!chunkCount||!entryCount||!timingCount||chunkCount>2e6||sampleCount>1e8||offsets.payload+8+chunkCount*step>offsets.end||stsc.payload+8+entryCount*12>stsc.end||stts.payload+8+timingCount*8>stts.end||(!fixed&&stsz.payload+12+sampleCount*4>stsz.end))throw Error('Index audio trop grand ou invalide.');
 const entries=[];for(let i=0;i<entryCount;i++){let p=stsc.payload+8+i*12;entries.push([v.getUint32(p),v.getUint32(p+4),v.getUint32(p+8)]);}
 const timing=[];let totalTime=0;for(let i=0;i<timingCount;i++){let p=stts.payload+8+i*8,c=v.getUint32(p),d=v.getUint32(p+4);if(!c||!d)throw Error('Horloge audio invalide.');timing.push([c,d]);totalTime+=c*d;}
 if(entries[0][0]!==1||entries.some((x,i)=>!x[1]||(i&&x[0]<=entries[i-1][0])))throw Error('Chunks audio invalides.');
 const targetStart=Math.max(0,Math.min(startSeconds*scale,Math.max(0,totalTime-6*scale))),targetEnd=Math.min(totalTime,targetStart+maxSeconds*scale);
 const chunks=[],relative=[],sizes=[],chunkMap=[],clipTimes=[];const mdats=top.filter(x=>x.type==='mdat');
 let sample=0,j=0,ti=0,tUsed=0,clock=0,clipDuration=0,byteTotal=0,actualStart=null;
 function appendTime(c,d){const last=clipTimes.at(-1);if(last&&last[1]===d)last[0]+=c;else clipTimes.push([c,d]);}
 for(let i=0;i<chunkCount&&clock<targetEnd;i++){
  while(j+1<entries.length&&entries[j+1][0]<=i+1)j++;
  const count=entries[j][1];if(sample+count>sampleCount)throw Error('Nombre d’échantillons invalide.');
  let remain=count,chunkTime=0,runs=[];
  while(remain>0){const t=timing[ti];if(!t)throw Error('Table de temps invalide.');const n=Math.min(remain,t[0]-tUsed);runs.push([n,t[1]]);chunkTime+=n*t[1];remain-=n;tUsed+=n;if(tUsed===t[0]){ti++;tUsed=0;}}
  if(clock+chunkTime>targetStart&&clock<targetEnd){
   // Select sample ranges within each chunk to keep analysis bounded even for files
   // which interleave all audio in very large chunks.
   let skip=0,take=0,local=clock,selectedRuns=[];
   for(const [n,d] of runs){const before=Math.max(0,Math.min(n,Math.floor((targetStart-local)/d))),after=Math.max(0,Math.min(n,Math.ceil((targetEnd-local)/d)));if(after>before){if(!take)skip+=before;take+=after-before;selectedRuns.push([after-before,d]);if(actualStart===null)actualStart=local+before*d;}else if(!take)skip+=n;local+=n*d;}
   if(take){
    let skipped=0,length=0;if(fixed){skipped=skip*fixed;length=take*fixed;}else{for(let k=0;k<skip;k++)skipped+=v.getUint32(stsz.payload+12+(sample+k)*4);for(let k=0;k<take;k++){let size=v.getUint32(stsz.payload+12+(sample+skip+k)*4);sizes.push(size);length+=size;}}
    const p=offsets.payload+8+i*step,base=step===8?size64(v,p):v.getUint32(p),start=base+skipped;
    if(!length||!mdats.some(m=>start>=m.payload&&start+length<=m.end))throw Error('Données audio MP4 invalides.');
    if(byteTotal+length>24*1024*1024)throw Error('Extrait audio trop volumineux pour l’analyse.');
    const currentChunk=chunks.length+1,desc=entries[j][2],last=chunkMap.at(-1);if(!last||last[1]!==take||last[2]!==desc)chunkMap.push([currentChunk,take,desc]);
    relative.push(byteTotal);chunks.push(file.slice(start,start+length));byteTotal+=length;
    for(const [n,d] of selectedRuns){appendTime(n,d);clipDuration+=n*d;}
   }
  }
  sample+=count;clock+=chunkTime;
 }
 if(!chunks.length||!clipDuration)throw Error('Aucun extrait audio à analyser.');
 const ftyp=brand(),mdat=new Uint8Array(8),mdatv=view(mdat);mdatv.setUint32(0,byteTotal+8);mdat.set([109,100,97,116],4);
 const clipCount=clipTimes.reduce((s,x)=>s+x[0],0);
 const movieDuration=Math.round(clipDuration*movieScale/scale);
 const makeMoov=offset=>{
  const table=atom('stbl',[original(b,stsd),atom('stts',[n32(0,clipTimes.length,...clipTimes.flat())]),atom('stsc',[n32(0,chunkMap.length,...chunkMap.flat())]),atom('stsz',[n32(0,fixed,clipCount,...sizes)]),atom('stco',[n32(0,relative.length,...relative.map(x=>offset+x))])]);
  const clipMinf=replaceChildren(b,minf,new Map([['stbl',table]]));
  const clipMdia=replaceChildren(b,mdia,new Map([['minf',clipMinf],['mdhd',setDuration(b,mdhd,'mdhd',clipDuration)]]));
  const clipTrak=replaceChildren(b,tr,new Map([['mdia',clipMdia],['tkhd',setDuration(b,tkhd,'tkhd',movieDuration)]]),new Set(['edts','udta','meta']));
  return atom('moov',[setDuration(b,mvhd,'mvhd',movieDuration),clipTrak]);
 };
 const provisional=makeMoov(0),clipMoov=makeMoov(ftyp.length+provisional.length+8);
 return {blob:new Blob([ftyp,clipMoov,mdat,...chunks],{type:'audio/mp4'}),start:(actualStart||0)/scale,duration:clipDuration/scale};
}
