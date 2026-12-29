import {mkdir,cp,rm,readdir,writeFile,copyFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {build} from 'esbuild';
const root=resolve(import.meta.dirname,'..');process.chdir(root);
const dist='dist';
await rm(dist,{recursive:true,force:true});await mkdir(dist,{recursive:true});
await cp('public',dist,{recursive:true});await mkdir(join(dist,'src-v04'),{recursive:true});for(const f of ['app.js','style.css','audio.js','dsp.js','dsp-worker.js','db.js','mp4-audio.js','media-sample.js','audio-import.js'])await copyFile(join('src',f),join(dist,'src-v04',f));await cp('index.html',join(dist,'index.html'));
await writeFile(join(dist,'.nojekyll'),'');
const dir=join(dist,'vendor','soundtouch');await mkdir(dir,{recursive:true});
await build({stdin:{contents:"export {SoundTouchNode} from '@soundtouchjs/audio-worklet';",resolveDir:root,sourcefile:'soundtouch-node.js'},bundle:true,format:'esm',platform:'browser',outfile:join(dir,'node.js'),minify:true,legalComments:'inline'});
await copyFile('node_modules/@soundtouchjs/audio-worklet/.dist/soundtouch-processor.js',join(dir,'soundtouch-processor.js'));
const license=join(dist,'licenses');await mkdir(license,{recursive:true});await cp('THIRD_PARTY.md',join(license,'THIRD_PARTY.md'));
for(const pkg of ['audio-worklet','core','worklet-base','interpolation-strategy-lanczos']){try{await cp(join('node_modules','@soundtouchjs',pkg,'LICENSE'),join(license,'soundtouch-'+pkg+'.txt'));}catch{}}
console.log('Build léger prêt · '+(await readdir(dist)).join(', '));
