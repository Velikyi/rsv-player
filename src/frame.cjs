// Electron can return a Retina bitmap even for a 1920×1080 offscreen window.
// Normalize physical pixel dimensions before passing fixed-size BGRA frames to SDI.
function bitmapForOutput(image, width, height, nativeImage) {
  const bitmap = image.toBitmap({ scaleFactor: 1 });
  if (bitmap.length === width * height * 4) return bitmap;
  const scale = Math.sqrt(bitmap.length / (width * height * 4));
  if (!Number.isInteger(width * scale) || !Number.isInteger(height * scale)) throw new Error('Unexpected renderer bitmap dimensions');
  return nativeImage.createFromBitmap(bitmap, { width: width * scale, height: height * scale, scaleFactor: 1 }).resize({ width, height, quality: 'better' }).toBitmap();
}
module.exports = { bitmapForOutput };
