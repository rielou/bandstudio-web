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
export function isMovie(file){return /^(video\/)/i.test(file.type||'')||/\.(mp4|mov|m4v|3gp|3g2|qt)$/i.test(file.name||'');}
export async function extractMp4Audio(file){
 const top=await topLevel(file);if(top.some(x=>x.type==='moof'))throw Error('MP4 fragmenté : conversion nécessaire');
 const m=top.find(x=>x.type==='moov');if(!m||m.end-m.start>32*1024*1024)throw Error('Index vidéo inaccessible');
 const b=new Uint8Array(await file.slice(m.start,m.end).arrayBuffer()),moov=boxes(b)[0],v=view(b);
 const children=boxes(b,moov.payload,moov.end),tracks=children.filter(x=>x.type==='trak');
 const tr=tracks.find(t=>{const md=nested(b,t,'mdia'),h=md&&nested(b,md,'hdlr');return h&&h.payload+12<=h.end&&text(b,h.payload+8)==='soun';});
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
 // Rebuild moov with only the original audio trak, keeping its timing and codec configuration.
 // Keep moov after mdat; the offset of every audio chunk is independent of moov size.
 const ftyp=brand(),mdat=new Uint8Array(8),mdatv=view(mdat);mdatv.setUint32(0,total+8);mdat.set([109,100,97,116],4);
 for(let i=0;i<chunkCount;i++){const newOffset=ftyp.length+8+relative[i],p=offsets.payload+8+i*step;if(step===8){v.setUint32(p,Math.floor(newOffset/2**32));v.setUint32(p+4,newOffset>>>0);}else{if(newOffset>U32)throw Error('Offset audio trop grand');v.setUint32(p,newOffset);}}
 const mvhd=children.find(x=>x.type==='mvhd');if(!mvhd)throw Error('En-tête vidéo absent');
 const outMoov=atom('moov',[original(b,mvhd),original(b,tr)]);
 return new Blob([ftyp,mdat,...chunks,outMoov],{type:'audio/mp4'});
}
