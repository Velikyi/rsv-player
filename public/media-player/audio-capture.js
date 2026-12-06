// Capture on Chromium's audio rendering thread, independently of graphics/layout.
class PlayoutCapture extends AudioWorkletProcessor {
 constructor(){super();this.pcm=new Int16Array(2048);this.frames=0;}
 process(inputs){
  const channels=inputs[0],left=channels?.[0];if(!left)return true;const right=channels[1]||left;
  for(let i=0;i<left.length;i++){
   this.pcm[this.frames*2]=Math.round(Math.max(-1,Math.min(1,left[i]))*32767);
   this.pcm[this.frames*2+1]=Math.round(Math.max(-1,Math.min(1,right[i]))*32767);
   if(++this.frames===1024){this.port.postMessage(this.pcm.buffer,[this.pcm.buffer]);this.pcm=new Int16Array(2048);this.frames=0;}
  }
  return true;
 }
}
registerProcessor('playout-capture',PlayoutCapture);
