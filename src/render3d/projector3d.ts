import * as THREE from 'three';
import type { Camera, Viewport } from '../render/camera';
import type { Projector } from '../render/projector';
import { airBodyTop } from './air3d';
import { cameraPose, FAR, FOV, NEAR, PX_PER_UNIT, VIEW_MARGIN } from './camera3d';

/**
 * The projection seam (R3D-5) for the 3D view at camera state `cam` in viewport `vp`. Pure: builds its own camera, so
 * projecting never moves the one being rendered. `inView` tells a point on or near the screen from one the camera
 * cannot see (CTL-23): behind it, where a perspective projection mirrors the point back onto the screen, or just in
 * front of it but far below the screen, where its projected size grows without bound.
 */
export function poseProjector(cam: Camera, vp: Viewport): Projector {
  const camera = new THREE.PerspectiveCamera(FOV, vp.width / Math.max(1, vp.height), NEAR, FAR);
  const pose = cameraPose(cam);
  camera.position.set(...pose.position);
  camera.lookAt(...pose.target);
  camera.updateMatrixWorld();
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  const v = new THREE.Vector3();
  return {
    toScreen: (tx, ty, liftPx = 0) => {
      v.set(tx, liftPx / PX_PER_UNIT, ty).project(camera);
      return { x: ((v.x + 1) / 2) * vp.width, y: ((1 - v.y) / 2) * vp.height };
    },
    toGround: (sx, sy) => {
      ray.setFromCamera(new THREE.Vector2((sx / vp.width) * 2 - 1, 1 - (sy / vp.height) * 2), camera);
      return ray.ray.intersectPlane(plane, hit) ? { x: hit.x, y: hit.z } : { x: 0, y: 0 };
    },
    bodyLift: (kind) => airBodyTop(kind),
    inView: (tx, ty, liftPx = 0) => {
      v.set(tx, liftPx / PX_PER_UNIT, ty).project(camera);
      const m = 1 + VIEW_MARGIN;
      return v.z >= -1 && v.z <= 1 && Math.abs(v.x) <= m && Math.abs(v.y) <= m;
    },
  };
}
