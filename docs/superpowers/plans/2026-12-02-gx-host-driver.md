# GX Host Driver Implementation Plan

> 历史方案。当前执行范围以[GX HID 3.0](../../protocol/hid-protocol-v3.md)为准；下文保存／预览及完整电源配置不属于当前接入。

> **For agentic workers:** Use superpowers:executing-plans in this session. Track progress below and in the plan's local ledger. The user approved the protocol and authorized development; continue in the current codex branch as previously requested.

**Goal:** Implement the confirmed A5 protocol on the host, exercise it through simulated HID firmware, and connect mouse configuration and explicit WebHID pairing to the existing UI.

**Architecture:** Keep HID generic. Add `protocol/business/gx` for frame/command codecs and one ordered request queue per physical channel; add `device/definition/gx-mouse` for capability-driven mouse mapping and a simulated firmware entry point. Vue talks only to device sessions and an application connection service.

**Tech Stack:** TypeScript, existing npm workspaces, Vue 3, Vitest, Playwright; no new external dependencies.

**Historical spec:** V1.0-draft.5 (已停用)；现行协议见 `docs/protocol/hid-protocol-v3.md`。

## Global Constraints

- ReportID 0, fixed 64B report, A5 magic, 4B header and 60B payload; no CRC, header version or header length.
- Independent u8 sequence; REQ/RESP/NOTIFY masks 01/02/04, PREVIEW 08.
- Configuration request/notification target and response error_code live in payload; default writes persist, preview writes update RAM, SYNC_FLASH persists current RAM.
- Independent per-device state; one complete request queue for shared physical HID. No automatic write retries after timeout.
- Pure SDK packages have explicit downward dependencies and no Vue/native browser handles.
- Existing OTA/RF wire formats remain unchanged. Do not invent missing RF SDK or production hardware identifiers.
- Keep existing uncommitted documentation. Work in current `codex/layered-web-driver`; no push, merge or automatic commit requested.

## Review Focus

- Same receiver, different targets: out-of-order callbacks must never resolve another target's request.
- Timeout, disconnect, stale response: reject pending/queued requests and require a fresh connection; never replay writes.
- Partial or failed Flash writes: UI must retain unsaved/error state; RAM application does not establish persistence.
- Unknown/unsupported capabilities, bindings and non-ASCII names: reject unsupported conversions before emitting writes, and preserve valid wire values.
- Device switching and concurrent edits: later edits survive an earlier save; capability-pruned controls never issue unsupported commands.

## Task 1: Protocol SDK

Files: create `packages/protocol/business/gx/{src,tests,package.json,tsconfig.json}`; update root workspaces, lockfile and TypeScript references.

Interfaces: `encodeFrame`/`decodeFrame`, `Command`, `Flag`, typed command request/response map, `createGxClient(channel, options)`, `client.target(id).request(command,args,{preview?})`, subscriptions and lifecycle cleanup.

- [x] Write failing tests against the independent 30 protocol vectors; reject invalid flags, padding, counts, oversized fields and UTF-8 names.
- [x] Run tests and observe missing implementation failures.
- [x] Implement frame and complete command codecs, fixed payload parsing and error-code handling.
- [x] Test shared channel scheduling, immediate input responses, sequence wrap, notifications, disconnect, wrong sequence and timeout poisoning.
- [x] Implement bounded request lifecycle with no automatic retries; run protocol tests green.

## Task 2: Mouse definition and simulated HID firmware

Files: create `packages/device/definition/gx-mouse/{src,tests,package.json,tsconfig.json}`; extend mouse model only for values required by the confirmed protocol.

Interfaces: `discoverGxMouseDefinitions(client, identity, layout)`, `createSimulatedGxMice()` and model-owned capability/configuration conversions. Reuse `ReportChannel` and the same GX client for simulated and physical devices.

- [x] Test handshake/version, routed discovery, configuration readback, profiles, macros, lighting, sensor and per-device isolation against binary HID reports.
- [x] Implement capability-driven conversion, validated IDs/bindings and macro chunking; reject lossy/unsupported values before writes.
- [x] Test preview keeps Flash unchanged, default writes persist, SYNC_FLASH persists previews, and failed persistence never reports saved.
- [x] Implement simulated firmware RAM/Flash states and target routing, then mouse configuration port and configuration diff writes.
- [x] Run package tests green. Hardware IDs/layout remain supplied explicitly; no inference from old REA or fixture identities.

## Task 3: Sessions, connection service and UI

Files: update `packages/{device/contracts,device/runtime,feature/config,protocol/business/contracts}` as necessary; add `web/src/app/driver.ts` and pairing UI; update mouse workspace and Vue binding tests.

Interfaces: session write behavior (`immediate` default or `preview`), saved/active configuration tracking, dynamic add/remove and reconnect; application-owned pairing service with explicit filters and protocol handshake.

- [x] Test immediate/preview writes and failure handling with real sessions; keep revision-aware saves and independent device queues.
- [x] Implement runtime control, capability gating, accurate preview/save copy and device-scoped notifications.
- [x] Replace direct Mock startup with protocol-backed simulated HID devices; expose separate, explicitly identified demo and physical connection paths.
- [x] Pair only from a user gesture, explicit filters and supported Vendor HID endpoint; perform read-only protocol/version discovery before enabling writes.
- [x] Add UI tests for switching targets, preview/save, default persistence, pairing errors and unsupported features; run green.

## Task 4: Validation and delivery

- [x] Update SDK consumption verification and documentation to match actual behavior and remaining hardware requirements.
- [x] Run formatting, lint, dependency checks, typecheck, SDK/UI tests, package consumption and production build.
- [x] Run browser E2E through the existing Playwright setup (Browser plugin absent); capture desktop/mobile evidence outside the repo and check console/overlays.
- [x] Use one fresh code reviewer as required by executing-plans; fix important findings with regression tests and rerun affected checks.
- [x] Report completed behavior, verification and genuine firmware/hardware limitations. Leave changes reviewable in the current branch.
