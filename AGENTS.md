# Chamber OS

Keep the control law, scheduler and latched safety decisions in firmware. Hardware drivers and the native pipe implement the same HAL. Do not bypass the native process in simulator or UI tests. Keep units and wire changes synchronized with shared/PROTOCOL.md. Run npm run qa after npm ci. Never flash a connected device as part of automated tests.
