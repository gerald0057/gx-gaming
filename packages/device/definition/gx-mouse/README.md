# GX mouse definition

`discoverGxMouseDefinitions(client, identity, controls)` performs read-only protocol/version discovery and creates independent mouse definitions. USB receivers enumerate associated mouse UIDs through LIST_TARGETS. Pass the same GX client for all targets sharing a physical connection.

Use `configuration.read('ram' | 'flash')`, `apply(value, { preview, base? })`, `commit(value)` and `reset({ preview })`, or create device sessions. Config IDs are canonical `profile-N` (1..65535) and `macro-N` (0..max_count-1). All requested changes are checked before writes. A supplied base detects stale UI snapshots. Each mutation batch is canceled by target disconnect. The current mouse UI maps five chosen controls and lighting zone0; extra product-specific controls/zones can use the typed protocol API or a custom model.

## Connection presets

Defaults come from gx83xx_sdk:

- `apps/mouse_demo/config/sdk_config.h`: VID A700, PID1002.
- `platform/soc/gx831x/drivers/src/usbd/class/hid_vendor.c`: usagePage00FF, usage1, 64B Input/Output, no ReportID.
- `platform/boards/gx8315b2_mouse_lp/board_config.h`: GPIO Left/Right/Middle/Back/Forward = 0/1/2/3/4; legacy KEYSCAN = 0/1/3/5/2.
- GX8313A3 uses 0/1/4/2/3. Board variants are separate presets. The web dialog allows overriding all IDs.

These values identify the endpoint and controls; they do not establish that an older firmware implements A5. The read-only version handshake must succeed before enabling configuration.

## Simulator

Import `createGxSimulator` or `createSimulatedGxMice` from `@gx-gaming/gx-mouse/simulator`. The simulator owns receiver and mouse RAM/Flash state and processes binary HID reports. Preview does not save Flash; SYNC_FLASH persists the entire target state. Closing USB does not reset RAM; `powerCycle()` disconnects the link and reloads Flash. Optional `persist` injection models storage failures.

This optional entry point contains no browser/Vue dependency. Physical and simulated devices use the same protocol client and device definition. Power idle/sleep/LED-off fields use 0xFFFFFFFF for never, matching SDK APP_PM_TMO_NEVER.
