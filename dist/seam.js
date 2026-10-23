/** Both sides of the illusion use the same flush deck cross-section. */
export const DECK_PROFILE = Object.freeze({
  width: .86,
  skin: .055,
  body: .205,
  total: .26,
  trimWidth: .025,
});

/**
 * Move only the visible character toward the camera near the illusion seam.
 * The logical path stays on the bridge. With the fixed (1, 1, 1) camera axis,
 * this translation changes depth without moving any vertex on the screen.
 * At the seam the rendered position already equals the far logical position,
 * so the logical handoff can remove the offset without a visible jump.
 */
export function illusionOffset(position, near, far, connected = true) {
  let factor = 0;
  if (connected
      && Math.abs(position.x - near.x) < .06
      && Math.abs(position.y - near.y) < .08
      && position.z >= near.z) {
    const distance = position.z - near.z;
    const t = Math.min(1, Math.max(0, (1.65 - distance) / .5));
    factor = t * t * (3 - 2 * t);
  }
  return {
    x: (far.x - near.x) * factor,
    y: (far.y - near.y) * factor,
    z: (far.z - near.z) * factor,
    factor,
  };
}
