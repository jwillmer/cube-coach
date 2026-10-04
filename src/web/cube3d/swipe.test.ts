import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { swipeToMove, type Vec2, type Vec3 } from './swipe';

// Looking straight at F (camera on +z): screen x = world x, screen y (down) = -world y.
const front = (p: Vec3): Vec2 => [p[0], -p[1]];
// Looking down at U with F at the bottom of the screen: screen x = x, screen y = z.
const top = (p: Vec3): Vec2 => [p[0], p[2]];
const F: Vec3 = [0, 0, 1];
const U: Vec3 = [0, 1, 0];
const R: Vec3 = [1, 0, 0];
const up: Vec2 = [0, -30];
const down: Vec2 = [0, 30];
const left: Vec2 = [-30, 0];
const right: Vec2 = [30, 0];

describe('swipeToMove', () => {
  it('F face, right column', () => {
    expect(swipeToMove([1, 0, 1], F, up, front)).toBe('R');
    expect(swipeToMove([1, -1, 1], F, down, front)).toBe("R'");
  });
  it('F face, left column and middle column', () => {
    expect(swipeToMove([-1, 1, 1], F, down, front)).toBe('L');
    expect(swipeToMove([-1, 0, 1], F, up, front)).toBe("L'");
    expect(swipeToMove([0, 0, 1], F, up, front)).toBe("M'");
    expect(swipeToMove([0, 1, 1], F, down, front)).toBe('M');
  });
  it('F face, rows', () => {
    expect(swipeToMove([0, 1, 1], F, left, front)).toBe('U');
    expect(swipeToMove([1, 1, 1], F, right, front)).toBe("U'");
    expect(swipeToMove([0, 0, 1], F, right, front)).toBe('E');
    expect(swipeToMove([-1, -1, 1], F, right, front)).toBe('D');
  });
  it('slightly diagonal drags pick the closer axis', () => {
    expect(swipeToMove([1, 0, 1], F, [8, -30], front)).toBe('R');
    expect(swipeToMove([1, 0, 1], F, [-30, 8], front)).toBe('E\'');
  });
  it('U face', () => {
    expect(swipeToMove([1, 1, 0], U, up, top)).toBe('R');
    expect(swipeToMove([1, 1, 0], U, down, top)).toBe("R'");
    expect(swipeToMove([0, 1, 1], U, right, top)).toBe('F');
    expect(swipeToMove([0, 1, 0], U, right, top)).toBe('S');
    expect(swipeToMove([0, 1, -1], U, right, top)).toBe("B'");
  });
  it('works through a real perspective camera (3/4 view)', () => {
    const cam = new PerspectiveCamera(35, 1, 0.1, 100);
    cam.position.set(5, 4.5, 7);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const project = (p: Vec3): Vec2 => {
      const v = new Vector3(...p).project(cam);
      return [v.x * 400, -v.y * 400];
    };
    // Drag "up" on the F face's right column → R; screen-up on R face's front column → F'.
    expect(swipeToMove([1, 0, 1], F, up, project)).toBe('R');
    expect(swipeToMove([1, 0, 1], R, up, project)).toBe("F'");
    expect(swipeToMove([1, 0, -1], R, down, project)).toBe("B'");
  });
  it('returns null for a zero drag', () => {
    expect(swipeToMove([1, 0, 1], F, [0, 0], front)).toBeNull();
  });
});
