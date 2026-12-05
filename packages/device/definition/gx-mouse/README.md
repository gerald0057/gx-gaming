# GX mouse definition

`discoverGxMouseDefinitions(client, identity, controls)` performs read-only protocol/version discovery and creates independent mouse definitions. USB receivers enumerate associated mouse UIDs through LIST_TARGETS. Pass the same GX client for all targets sharing a physical connection.

The latest wire contract requires RAM-only SETs and separate command10 SYNC_FLASH, but that persistence path and real RAM application of extended SETs are not implemented. Current Protocol 3.0 definitions declare `configurationPersistence: 'none'`. Use `configuration.read()` and `apply(value, { base? })`, or a device session. `read('flash')`, `commit` and preview are unsupported. Profiles, rate and fixed CPI selection use RAM state; buttons/macros/lighting/sensor send print-only commands and GET returns fixed fixtures. Pass the previous local input as `base` so later gestures do not replay earlier commands. A session retains local inputs separately from `deviceConfiguration`, does not assert stub readback equality, and discards inputs on reload/reconnect. After a failed command it blocks further/queued edits until explicit reload; no automatic write retry. IDs are canonical profile-N and macro-N.

Battery is queried through `readStatus` on connection and explicit refresh. Command06 battery notifications (flag04, seq0, target+percent+charge) are reserved in the wire document. The original TS fixture advertises03. The latest firmware/native advertises05 but still sends no notification; this capability mismatch is recorded in the joint contract. The SDK receive path is not implemented. Configuration/target notifications are not defined. Only advertised percent/charge fields are queried; unsupported or unknown values remain unknown. Unknown is `percent: null`, `charge: 'unknown'`. No Power configuration or BLE connection is exposed.

## Connection presets

Defaults come from gx83xx_sdk:

- `apps/mouse_demo/config/sdk_config.h`: VID A700, PID1002.
- `platform/soc/gx831x/drivers/src/usbd/class/hid_vendor.c`: usagePage00FF, usage1, 64B Input/Output, no ReportID.
- `platform/boards/gx8315b2_mouse_lp/board_config.h`: GPIO Left/Right/Middle/Back/Forward = 0/1/2/3/4; legacy KEYSCAN = 0/1/3/5/2.
- GX8313A3 uses 0/1/4/2/3. Board variants are separate presets. The web dialog allows overriding all IDs.

These values identify the endpoint and controls; they do not establish that an older firmware implements A5. The read-only version handshake must succeed before enabling configuration.

## Simulator

Import `createGxSimulator` or `createSimulatedGxMice` from `@gx-gaming/gx-mouse/simulator`. The simulator processes real binary reports and maintains independent receiver/target identities, RAM Profile/rate/CPI state and bounded macro staging only. GET fixtures are fixed; successful test SET does not mutate them. `powerCycle()` disconnects and resets session state. `setBattery(target, value)` updates telemetry for the next explicit query; its default is FF/00. There are no Flash snapshots or persistence hooks.

The optional simulator entry point has no browser/Vue dependency. Physical and simulated devices use the same client and device definition.

`capabilities.access` exposes every group’s secondary mask (zero means absent). Query bit0 indicates readback for Rate/CPI/Profile/Buttons/Macro/Lighting/Sensor; Battery bits0/1 indicate percent/charge. A group without query support receives no GET; values in its configuration are local input defaults, never device reports. Render those as unreported inputs. Absent CPI/rate/buttons are empty/zero. Fixed CPI values come exclusively from CAPS2.

Lighting and Sensor commands send a delta mask relative to the preceding acknowledged local input. Unselected fields are zero, unavailable writes fail before any mutation is sent, and previous print-only inputs are not replayed. The simulator accepts `createGxSimulator({access: { lighting: 17, ... }})` for partial/missing/read-only/write-only capability tests.

`configuration.reset({ scope: 'profile-N' })` resets one RAM Profile through command26; omitting scope resets all session Profiles. It does not reconstruct defaults through unrelated SET commands. Identical nonpersistent input is a no-op and does not create a new ACK.
