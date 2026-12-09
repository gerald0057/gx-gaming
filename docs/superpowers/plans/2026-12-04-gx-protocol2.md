# GX protocol 2.0 Implementation Plan

> 历史记录，保留当时方案和验证事实；不作为当前开发规范。现行协议见[GX HID 3.0](../../protocol/hid-protocol-v3.md)，保存／预览、通知及能力定义以现行文档为准。

> **For agentic workers:** Use superpowers:executing-plans to implement task by task. Preserve the pre-existing work; no commit, push, flash, or physical HID access in this run.

**Goal:** Deliver the user-approved protocol 2.0, battery status, fixed CPI presets and honest command-test UI without simulated Flash.
**Architecture:** Keep transport/codec/features/model/runtime/UI boundaries. The GX adapter declares nonpersistent command behavior; runtime reads one device view and keeps local test inputs separate from reported data. Battery is independent telemetry, never configuration.
**Tech Stack:** TypeScript, Vue, Vitest, Playwright, firmware-native C bridge.
**Spec:** User-approved proposal in this chat (2026-12-04); frozen wire details in docs/protocol/mouse-usb-loopback-contract.md.

## Global Constraints
- A5 64B frame unchanged; protocol 2.0; USB or dongle-routed targets, no BLE.
- GET_BATTERY=06: target -> error, percent (0..100/FF), charge (0..3); feature bit7. Bit6 and caps07 retired. No Flash source, preview, SYNC_FLASH, editable CPI or Power commands.
- Profile catalog/selection remains RAM-only. Buttons/macros/lighting/sensor SET prints/ACKs, GET fixed fixtures. ACK does not prove application.
- Unknown real battery is FF/00; fixed native/mock percentage is explicitly a test fixture.
- No new dependencies; preserve prior uncommitted files, no firmware edits from this chat.

## Review Focus
- Old 1.0 firmware is rejected before configuration requests.
- Battery notifications are isolated by target/UID and never dirty configuration.
- Repeated stub edits send only the changed command, never replay earlier drafts.
- Disconnect/timeout abort queued operations and macro transfer without retrying writes.
- Reload/reconnect reads reported values and never auto-replays local test input.

### Task 1: Protocol and model
**Files:** packages/protocol/business/gx/src/commands.ts and tests; mouse model types/validation; protocol document/vectors.
**Interfaces:** Produce GET_BATTERY typed codec; fixed-presets capability; status separated from configuration.
- [x] Test unknown/valid/invalid battery responses and notifications; protocol version rejection.
- [x] Implement minimal codecs, retire deprecated command support, update deliverable docs.
- [x] Run codec/model tests and build packages.

### Task 2: Adapter, runtime, simulator
**Files:** device/contracts, device/runtime, device/definition/gx-mouse and their tests.
**Interfaces:** Nonpersistent command session reads once; readStatus/onStatusChanged battery callbacks; apply receives previous local draft for a delta.
- [x] Test no source1/SYNC/PREVIEW, preset-only selection, fixed stub GET after SET, battery target isolation, draft reload and no replay.
- [x] Implement adapter/runtime behavior and simulator with bounded profile and macro transfer metadata only.
- [x] Run package tests and native C/TS joint cases with the rebuilt firmware tool.

### Task 3: UI and delivery checks
**Files:** App, QuickSettings, mouse panels, Vue/E2E tests, connection and loopback docs.
**Interfaces:** Show command receipt honestly; hide persistence and CPI editors for protocol2; display battery status.
- [x] Add tests for battery unknown, fixed presets, absence of Power/save/preview controls, stub ACK and reload.
- [x] Implement UI and update joint contract/README.
- [x] Run unit/build/type/lint/format/boundaries/independent-consumer checks, production Chrome tests and rendered browser smoke.
- [x] Review final diff and leave changes uncommitted with exact evidence and limitations.

## Final verification — 2026-12-04

- 102 SDK tests passed, including 6 real C/TypeScript native cases; 18 Vue tests passed.
- 13 production Chrome E2E cases passed, including the browser-to-C handler path and desktop/mobile layouts.
- Build/typecheck, lint, format, boundaries and 12 SDK packages consumed outside the workspace passed.
- Three independent-review findings were reproduced before fixing: newer battery events vs older queries; editing revision vs actual ACK; rejected SET followed by queued/identical input. Each now has a passing regression, and the reviewer independently rechecked the fixes.
- Production code remains uncommitted; pre-existing work was preserved. No physical HID, flash, push or deployment was performed.
- Build retains the existing lazy Three.js scene chunk warning (~640 kB, gzip ~162 kB).
