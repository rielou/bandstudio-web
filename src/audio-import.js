import {isMovie,extractMp4Audio} from './mp4-audio.js';

// Detach audio data from the big input Blob; duplicate only small batches
// of extracted audio, not the video or uncompressed whole-track PCM.
export async function audioOnly(file,filename=file.name||'Enregistrement',onProgress=()=>{}){
 if(!isMovie({name:filename,type:file.type}))return {blob:file,filename,converted:false};
 const mp4=/\.(mp4|mov|m4v|3gp|3g2|qt)$/i.test(filename)||/^(video|audio)\/(mp4|quicktime|3gpp)/i.test(file.type||'');
 if(!mp4)throw Error('Format vidéo non pris en charge. Importe une vidéo MP4 ou MOV, ou son fichier audio.');
 const audio=await extractMp4Audio(file);
 const parts=[],batch=4*1024*1024;
 for(let p=0;p<audio.size;p+=batch){
  parts.push(await audio.slice(p,p+batch).arrayBuffer());
  onProgress(Math.min(1,(p+batch)/audio.size));
 }
 const blob=new Blob(parts,{type:'audio/mp4'});
 return {blob,filename:filename.replace(/\.[^.]+$/,'')+'.m4a',converted:true};
}
