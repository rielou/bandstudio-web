import {mkdir,cp,rm,readdir,writeFile,access,copyFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {build} from 'esbuild';
const root=resolve(import.meta.dirname,'..');process.chdir(root);
const dist='dist';
await rm(dist,{recursive:true,force:true});await mkdir(dist,{recursive:true});
await cp('public',dist,{recursive:true});await cp('src',join(dist,'src'),{recursive:true});await cp('src',join(dist,'src-v02'),{recursive:true});await cp('index.html',join(dist,'index.html'));
await writeFile(join(dist,'.nojekyll'),'');
const ff=join(dist,'vendor','ffmpeg');await mkdir(ff,{recursive:true});
for(const f of await readdir('node_modules/@ffmpeg/ffmpeg/dist/umd'))if(f.endsWith('.js'))await copyFile(join('node_modules/@ffmpeg/ffmpeg/dist/umd',f),join(ff,f));
for(const f of ['ffmpeg-core.js','ffmpeg-core.wasm'])await copyFile(join('node_modules/@ffmpeg/core/dist/umd',f),join(ff,f));
const onnx=join(dist,'vendor','onnx');await mkdir(onnx,{recursive:true});
for(const f of ['ort.wasm.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm','ort.webgpu.min.mjs','ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm'])await copyFile(join('node_modules/onnxruntime-web/dist',f),join(onnx,f));
await build({stdin:{contents:"export {DemucsProcessor} from 'demucs-web';",resolveDir:root,sourcefile:'processor.js'},bundle:true,format:'esm',platform:'browser',outfile:join(onnx,'processor.js'),minify:true,legalComments:'inline'});
const demucs=process.env.DEMUCS_WASM_DIR;
if(demucs){await mkdir(join(dist,'vendor','demucs'),{recursive:true});for(const f of ['demucs_wasm.js','demucs_wasm_bg.wasm'])await copyFile(join(demucs,f),join(dist,'vendor','demucs',f));}
else console.warn('Demucs WebGPU non compilé : seule la compatibilité CPU est disponible dans ce build local.');
const license=join(dist,'licenses');await mkdir(license,{recursive:true});await cp('THIRD_PARTY.md',join(license,'THIRD_PARTY.md'));for(const [pkg,name] of [['demucs-web','demucs-web'],['onnxruntime-web','onnxruntime-web'],['@ffmpeg/ffmpeg','ffmpeg-wrapper']]){try{await cp(join('node_modules',pkg,'LICENSE'),join(license,name+'.txt'));}catch{}}
if(process.env.DEMUCS_LICENSE)await cp(process.env.DEMUCS_LICENSE,join(license,'demucs-rs.txt'));
const files=await readdir(dist);console.log('Build prêt · '+files.join(', '));
