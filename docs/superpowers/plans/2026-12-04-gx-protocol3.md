# GX Protocol 3.0 Implementation Plan

**Goal:** Implement the user-approved 3.0 wire, two-level capability masks, honest simulated commands and explicitly queried status.
**Spec:** docs/protocol/hid-protocol-v3.md and docs/protocol/mouse-usb-loopback-contract.md (frozen with the firmware chat). No 2.0 compatibility, commits, pushes, flashing or physical HID actions.
**Architecture:** Keep HID, codec, model/adapter/runtime and Vue boundaries. Modules have separate file ownership. No new dependencies.

## 后续文档修订（2026-12-04）

用户确认复用06预留电量NOTIFY：flags04、seq0、payload target+percent+charge，无error／ACK；Battery bit2当前仍0。用户随后确认所有SET仅RAM预览、独立10 SYNC_FLASH保存；10和扩展SET真实RAM应用尚未实现。以下实施与测试记录对应原REQ／RESP基线，SDK通知接收和固件发送未实现；不恢复80/81/82、配置或目标通知。当前规范见正式3.0文档。

## Shared interfaces

- GxCapabilities discriminant `feature` is 0..7; each has `subMask:number`. Fields: 0 Battery none; 1 Rate `rates:number[]`; 2 CPI `values:number[]`; 3 Profile `maxProfiles,maxNameBytes`; 4 Buttons `controlCount,actionMask`; 5 Macro existing maxCount/maxActions/totalBytes/repeatMask/maxDelayMs/opcodeMask; 6 Lighting existing zones/effectMask/speedMin/speedMax; 7 Sensor lodValues/debounceMin/debounceMax/debounceStep.
- DeviceInfo removes previewSupported. DeviceState is `{activeProfile:number}`. Commands remove all source fields, CPI_STAGE, retired Power/Sync/keyboard and notifications; flags REQ/RESP only. GET_CPI_STATE returns `{active:number}`; SET args `{profile,active}`.
- SET_LIGHTING args `{profile,zone,writeMask,lighting}`; SET_SENSOR args `{profile,writeMask,sensor}`; Sensor has lodUm/flags/debounceMs with no reserved bytes. Shared codec validates shape/basic bits and zero fields; adapter validates against advertised subMask.
- MouseCapabilities adds optional `access:{battery:number,rate:number,cpi:number,profiles:number,buttons:number,macros:number,lighting:number,sensor:number}`. V3 adapter always populates all groups, 0 means absent; generic reference definitions without access retain their prior behavior. UI reads this field to hide/disable subitems. CPI presets come directly from CAPS feature2.
- Delete GX notification subscription and automatic target rediscovery branches. Physical HID connect/disconnect lifecycle remains. Explicit refresh/discovery performs read-only queries; battery is independently read status, never inferred charging.

## Tasks

- [x] Codec/client/frame and protocol tests: 3.0 shapes, masks, size/unknown/error boundaries, no notifications/preview/compatibility.
- [x] Device adapter/model/runtime/simulator and tests: all combinations including missing/read-only/write-only capability groups, delta write masks, no unsupported GET at init, no synthetic device claims, explicit refresh, failure requires reload, target isolation.
- [x] Vue/app-driver and tests: capability-driven modules/subcontrols, no unsupported operations, explicit status/target refresh, fixed CPI list, honest stub input/readback.
- [x] Formal protocol/vectors/common contract and native C/TS/browser integration tests, updated independent-consumer checks.
- [x] Full build/type/lint/format/boundaries/package consumption/unit/Chrome/native verification, independent review, no physical operations, retain uncommitted state.

## Review focus

- Group exists with query bit clear; never query it during startup or falsely present local defaults as reported values.
- Partial Lighting/Sensor updates include nonzero mask, zero every unselected field, enforce supported bits, and preserve other test input without replay.
- CAPS sizes Rate26/CPI13/LOD23; macro54B chunks; unsupported cap IDs return4; old opcodes generic BAD_COMMAND.
- No asynchronous A5 callbacks or stale notification compatibility; physical lifecycle/cancellation preserved.
- Preserve all pre-existing uncommitted work; baseline backup /tmp/gx-before-protocol3.tar.gz.

## Verification / rulings — 2026-12-04

- 126 SDK tests including 7 actual C/TS native cases passed; Vue23 and production Chrome13 passed.
- Build/type/lint/format/boundaries and 12 SDK packages independently consumed outside the workspace passed.
- Independent review P2 fixes were RED→GREEN: scoped Profile RESET uses26 instead of replaying SET; identical command input generates no I/O, revision or new ACK. Reviewer rechecked both.
- Final Chrome exposed a startup unplug/plug race; a queueMicrotask test reproduced stale opening reuse. HID event enumeration is now serialized; no delays or protocol retries. Original failing case and final whole Chrome suite pass; reviewer rechecked disposal/error behavior.
- Ruling: retain generic runtime/reference persistence hooks; remove all GX 2.0 wire/notification compatibility. Legacy reference models without access masks remain independent of GX.
- Nonblocking review note: caller-provided app-driver onError must not throw; current App callback complies. No speculative error-callback refactor in this scope.
- Final C native SHA256 e8a602244170df17a937c219d730fa262109ad39a154afdc8145e6ff411229e9. No commit/push/flash/physical-HID action. Existing lazy Three.js chunk warning remains (~640kB, gzip162kB).
