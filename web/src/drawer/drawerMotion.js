/**
 * The drawer's movement: one number, the open height in pixels.
 *
 * The bar, ring and rope are a single block sitting under the panel, so setting
 * that height moves them together. Nothing else animates the drawer. It runs
 * outside React because it changes on every frame.
 */

// A spring with slightly less friction than it needs, so the bar arrives with
// some speed. It then meets a stop at the panel's full height and settles back
// a few pixels, like a weighted curtain. It can never travel past the stop, so
// there is never a gap to see.
const STIFFNESS = 130;
const FRICTION = 17;
const BOUNCE = 0.3;

const STEP_SECONDS = 1 / 240;
const MAX_FRAME_SECONDS = 1 / 20; // don't race to catch up after a pause
const REST_DISTANCE = 0.4;
const REST_SPEED = 12;

// How far to pull before letting go changes the drawer from open to closed or
// back: part of its height, but never a long way on a tall panel.
const PULL_FRACTION = 0.4;
const MAX_PULL_NEEDED = 48;
const FLICK_SPEED = 450; // px per second. Faster than this needs less distance.
const MAX_SPEED = 3000;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/**
 * @param {HTMLElement} reveal - the clipped area whose height is animated
 * @param {(distance: number) => void} onMove - gets each movement in pixels,
 *   down being positive
 */
export function createDrawerMotion(reveal, onMove) {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let height = 0;
  let fullHeight = 0;
  let speed = 0;
  let isOpen = false;
  let drag = null; // { startHeight, wasOpen, lastTime } while pulling
  let frame = 0;
  let lastTime = null;

  const setHeight = (next) => {
    const distance = next - height;
    if (distance === 0) return;
    height = next;
    reveal.style.height = `${height}px`;
    onMove(distance);
  };

  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = null;
  };

  const getTarget = () => (isOpen ? fullHeight : 0);

  const tick = (time) => {
    const target = getTarget();
    let left = Math.min(
      lastTime === null ? 1 / 60 : (time - lastTime) / 1000,
      MAX_FRAME_SECONDS
    );
    lastTime = time;
    let next = height;
    for (; left > 0; left -= STEP_SECONDS) {
      const seconds = Math.min(left, STEP_SECONDS);
      speed += (STIFFNESS * (target - next) - FRICTION * speed) * seconds;
      next += speed * seconds;
      if (next > fullHeight) {
        next = fullHeight;
        speed *= -BOUNCE;
      } else if (next < 0) {
        next = 0;
        speed = 0;
      }
    }
    const isResting =
      Math.abs(target - next) < REST_DISTANCE && Math.abs(speed) < REST_SPEED;
    if (isResting) {
      speed = 0;
      stop();
      setHeight(target);
    } else {
      setHeight(next);
      frame = requestAnimationFrame(tick);
    }
  };

  const settle = () => {
    if (reducedMotion.matches) {
      stop();
      speed = 0;
      setHeight(getTarget());
    } else if (!frame) {
      frame = requestAnimationFrame(tick);
    }
  };

  return {
    setOpen(next) {
      if (next === isOpen) return;
      isOpen = next;
      if (!drag) settle();
    },

    /** The panel grew or shrank. An open drawer follows it straight away. */
    setFullHeight(next) {
      const wasFullyOpen = isOpen && !frame && !drag;
      fullHeight = next;
      setHeight(wasFullyOpen ? fullHeight : Math.min(height, fullHeight));
    },

    startDrag(time) {
      stop();
      speed = 0;
      drag = { startHeight: height, wasOpen: isOpen, lastTime: time };
    },

    moveDrag(distance, time) {
      setHeight(clamp(height + distance, 0, fullHeight));
      // A quick flick can report several moves at the same moment.
      const seconds = Math.max(time - drag.lastTime, 4) / 1000;
      drag.lastTime = time;
      const latest = clamp(distance / seconds, -MAX_SPEED, MAX_SPEED);
      speed = speed * 0.4 + latest * 0.6;
    },

    /** Lets go, and returns whether the drawer is now open. */
    endDrag(time) {
      const { startHeight, wasOpen, lastTime: lastMove } = drag;
      drag = null;
      if (time - lastMove > 80) speed = 0; // held still before letting go
      const pulled = height - startHeight;
      const needed = Math.min(fullHeight * PULL_FRACTION, MAX_PULL_NEEDED);
      if (Math.abs(speed) > FLICK_SPEED) isOpen = speed > 0;
      else if (Math.abs(pulled) >= needed) isOpen = pulled > 0;
      else isOpen = wasOpen;
      settle();
      return isOpen;
    },

    destroy: stop,
  };
}
