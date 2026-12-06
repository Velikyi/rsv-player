const test=require('node:test');
const assert=require('node:assert/strict');
const {bitmapForOutput}=require('../src/frame.cjs');
test('output requests a 1x bitmap and avoids rebuilding correctly sized frames',()=>{
 const bytes=Buffer.alloc(16);let options;
 const image={toBitmap(value){options=value;return bytes;}};
 assert.equal(bitmapForOutput(image,2,2,{createFromBitmap(){throw Error('unnecessary copy');}}),bytes);
 assert.deepEqual(options,{scaleFactor:1});
});
test('Retina fallback normalizes physical dimensions before native delivery',()=>{
 let source,resize;
 const result=Buffer.alloc(16);
 assert.equal(bitmapForOutput({toBitmap(){return Buffer.alloc(64);}},2,2,{createFromBitmap(_bytes,options){source=options;return{resize(options){resize=options;return{toBitmap(){return result;}};}};}}),result);
 assert.deepEqual(source,{width:4,height:4,scaleFactor:1});assert.equal(resize.width,2);assert.equal(resize.height,2);
});
