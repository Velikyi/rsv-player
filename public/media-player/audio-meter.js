// Read-only sample peak metering of the output mix, before listening volume.
class PlayoutMeter extends AudioWorkletProcessor{
 constructor(){super();this.frames=0;this.peaks=[0,0];}
 process(inputs){
  const left=inputs[0]?.[0];if(!left)return true;const right=inputs[0][1]||left;
  for(let i=0;i<left.length;i++){this.peaks[0]=Math.max(this.peaks[0],Math.abs(left[i]));this.peaks[1]=Math.max(this.peaks[1],Math.abs(right[i]));}
  this.frames+=left.length;if(this.frames>=sampleRate/20){this.port.postMessage({peak:this.peaks});this.frames=0;this.peaks=[0,0];}
  // Outputs remain silent. Audio takes its existing direct monitoring / SDI branches.
  return true;
 }
}
registerProcessor('playout-meter',PlayoutMeter);
