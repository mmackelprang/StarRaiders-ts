/**
 * Gamepad input — maps the standard gamepad to joystick and trigger, as listed in KeyBindings.ts.
 */

import { InputState } from './InputState';
import { GAMEPAD_BINDINGS } from './KeyBindings';

export class GamepadInput {
  poll(input: InputState): void {
    const gamepads = navigator.getGamepads();
    const gp = gamepads[0];
    if (!gp) return;

    // Left stick for joystick
    const deadzone = 0.3;
    const axisX = gp.axes[0] ?? 0;
    const axisY = gp.axes[1] ?? 0;

    if (Math.abs(axisX) > deadzone) {
      input.joystickX = axisX > 0 ? 1 : -1;
    }
    if (Math.abs(axisY) > deadzone) {
      input.joystickY = axisY > 0 ? 1 : -1; // Stick down is positive, as in InputState
    }

    for (const { buttons, command } of GAMEPAD_BINDINGS) {
      if (!buttons.some(b => gp.buttons[b]?.pressed)) continue;
      if (command === 'left') input.joystickX = -1;
      if (command === 'right') input.joystickX = 1;
      if (command === 'up') input.joystickY = -1;
      if (command === 'down') input.joystickY = 1;
      if (command === 'fire') input.trigger = true;
    }
  }
}
