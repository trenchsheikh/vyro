// MediaPipe Selfie Segmenter, Apache 2.0. Downloaded from
// https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite
import {ImageSegmenter} from '@mediapipe/tasks-vision'
import wasmLoaderPath from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import wasmBinaryPath from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'

export async function createMatte(){
 const segmenter=await ImageSegmenter.createFromOptions({wasmLoaderPath,wasmBinaryPath},{
  baseOptions:{modelAssetPath:'/selfie_segmenter.tflite'},
  runningMode:'VIDEO',outputConfidenceMasks:true,outputCategoryMask:false
 })
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=256
 const ctx=canvas.getContext('2d'),alpha=ctx.createImageData(256,256)
 let last=-100
 return {
  close:()=>segmenter.close(),
  paint(video,now){
   if(now-last>=80){
    last=now
    ctx.drawImage(video,0,0,256,256)
    segmenter.segmentForVideo(canvas,Math.round(now),result=>{
     const data=result.confidenceMasks[0].getAsFloat32Array()
     if(data.length!==65536)throw Error('Unsupported mask size')
     for(let i=0;i<data.length;i++)alpha.data[i*4+3]=(data[i]-.3)*600
     ctx.putImageData(alpha,0,0)
    })
   }
   return canvas
  }
 }
}
