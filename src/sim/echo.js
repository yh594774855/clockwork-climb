export const ECHO_FADE = 2.4;
const ECHO_FIELDS = 5;

export function createEcho(capacity) {
  return {
    samples: new Float64Array(capacity * ECHO_FIELDS),
    capacity,
    count: 0,
    playback: -1,
    active: false,
    fade: 0,
    alpha: 0,
    x: 0, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0,
    facing: 0,
    grounded: false,
  };
}

export function beginEchoRecording(echo) {
  echo.count = 0;
  echo.playback = -1;
  echo.active = false;
  echo.fade = 0;
  echo.alpha = 0;
  echo.grounded = false;
}

// Rewind visits snapshots from newest to oldest. Playback starts at the final
// recorded sample and walks this buffer backwards to reproduce forward time.
export function recordEchoPose(echo, player) {
  if (echo.count >= echo.capacity) return;
  const i = echo.count * ECHO_FIELDS;
  echo.samples[i] = player.x;
  echo.samples[i + 1] = player.y;
  echo.samples[i + 2] = player.z;
  echo.samples[i + 3] = player.facing;
  echo.samples[i + 4] = player.grounded ? 1 : 0;
  echo.count++;
}

export function finishEchoRecording(echo) {
  if (echo.count === 0) return false;
  const i = (echo.count - 1) * ECHO_FIELDS;
  echo.x = echo.samples[i];
  echo.y = echo.samples[i + 1];
  echo.z = echo.samples[i + 2];
  echo.facing = echo.samples[i + 3];
  echo.grounded = echo.samples[i + 4] === 1;
  echo.vx = echo.vy = echo.vz = 0;
  echo.playback = echo.count - 2;
  echo.active = true;
  echo.fade = 0;
  echo.alpha = 1;
  return true;
}

export function stepEcho(echo, dt) {
  if (!echo.active) return;
  if (echo.playback >= 0) {
    const i = echo.playback * ECHO_FIELDS;
    const oldX = echo.x, oldY = echo.y, oldZ = echo.z;
    echo.x = echo.samples[i];
    echo.y = echo.samples[i + 1];
    echo.z = echo.samples[i + 2];
    echo.facing = echo.samples[i + 3];
    echo.grounded = echo.samples[i + 4] === 1;
    echo.vx = (echo.x - oldX) / dt;
    echo.vy = (echo.y - oldY) / dt;
    echo.vz = (echo.z - oldZ) / dt;
    echo.playback--;
    return;
  }

  echo.fade += dt;
  echo.alpha = Math.max(0, 1 - echo.fade / ECHO_FADE);
  if (echo.fade + 1e-9 >= ECHO_FADE) {
    echo.active = false;
    echo.alpha = 0;
    echo.grounded = false;
    echo.vx = echo.vy = echo.vz = 0;
  }
}

export function clearEcho(echo) {
  beginEchoRecording(echo);
  echo.vx = echo.vy = echo.vz = 0;
}
