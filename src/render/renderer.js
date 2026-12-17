// The one WebGL renderer. Draws passes back to front, each { scene, camera }, clearing depth between them,
// so the stage and the highway have their own scenes, cameras and lights.
import * as THREE from 'three';

export function createRenderer(canvas) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  gl.autoClear = false;
  gl.setClearColor(0x05050a);
  const resizers = [];
  const size = { w: 1, h: 1 };
  function resize() {
    size.w = innerWidth; size.h = innerHeight;
    gl.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    gl.setSize(size.w, size.h, false);
    resizers.forEach((fn) => fn(size.w, size.h));
  }
  addEventListener('resize', resize);
  resize();

  return {
    gl, // for compile(), initTexture(), capabilities. Leave its global state (clear colour, tone mapping, shadows) alone outside setup.
    onResize(fn) { resizers.push(fn); fn(size.w, size.h); }, // fn(cssWidth, cssHeight), also called straight away
    render(passes) {
      gl.clear();
      passes.forEach(({ scene, camera }, i) => { if (i) gl.clearDepth(); gl.render(scene, camera); });
    },
  };
}
