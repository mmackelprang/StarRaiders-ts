/**
 * Gamepad input — maps standard gamepad to joystick/trigger/commands.
 */

import { InputState } from './InputState';

export class GamepadInput {
  poll(input: InputState): void {
    const gamepads = navigator.getGamepads();
    const gp = gamepads[0];
    if (!gp) return;

    // Left stick or D-pad for joystick
    const deadzone = 0.3;
    const axisX = gp.axes[0] ?? 0;
    const axisY = gp.axes[1] ?? 0;

    if (Math.abs(axisX) > deadzone) {
      input.joystickX = axisX > 0 ? 1 : -1;
    }
    if (Math.abs(axisY) > deadzone) {
      input.joystickY = axisY > 0 ? 1 : -1; // Stick down is positive, as in InputState
    }

    // D-pad buttons (12=up, 13=down, 14=left, 15=right)
    if (gp.buttons[14]?.pressed) input.joystickX = -1;
    if (gp.buttons[15]?.pressed) input.joystickX = 1;
    if (gp.buttons[12]?.pressed) input.joystickY = -1;
    if (gp.buttons[13]?.pressed) input.joystickY = 1;

    // A/B buttons for trigger
    if (gp.buttons[0]?.pressed || gp.buttons[1]?.pressed) {
      input.trigger = true;
    }
  }
}
