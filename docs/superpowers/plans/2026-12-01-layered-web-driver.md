# GX-Gaming Layered Refactor Implementation Plan

> 历史记录，保留当时方案和验证事实；不作为当前开发规范。现行协议见[GX HID 3.0](../../protocol/hid-protocol-v3.md)，保存／预览、通知及能力定义以现行文档为准。

> **For agentic workers:** Use superpowers:executing-plans in this chat. The user authorized a new `codex/` branch in the current checkout, permits replacing internal APIs, and requires stopping for unresolved product or firmware decisions.

**Goal:** Move the existing configurator onto independently consumable TypeScript modules with explicit dependencies, generic device sessions, and a thin Vue binding.

**Architecture:** L1 owns HID reports and connection arbitration. Parallel L2 business and maintenance contracts support L3 configuration and maintenance features. L4 owns device definitions, model validation and per-device state. Only L5 imports Vue. Source groups use `packages/{transport,protocol,feature,device}/`.

**Tech Stack:** Existing Node >=22.12, npm, TypeScript strict, Vue 3, Vite, Vitest and Playwright. No new runtime framework.

**Spec:** `docs/architecture/layered-architecture-proposal.html` and the current conversation, including the parallel maintenance/business protocol correction and hierarchical-directory requirement.

## Global Constraints

- Work in `codex/layered-web-driver` in the current directory; no separate worktree.
- No legacy internal API compatibility requirement. Keep a usable development configurator throughout the migration.
- Every package declares direct dependencies and public exports. Imports of private files in another package are forbidden.
- Lower modules do not import Vue or UI state; protocol contracts do not import feature or device types.
- Maintenance does not depend on business configuration. OTA and RF are independent consumers of maintenance.
- Model-specific configuration types and validation are injected into generic configuration/session APIs.
- Actual firmware framing, ReportID allocation, maintenance command numbers, image format and RF parameters remain unconfirmed. Do not invent or advertise a real-device codec; stop for these decisions after independent structural work.
- Tests must prove isolation, failure handling and asynchronous state behavior. Do not add tests for documentation or trivial forwarding.

## Review Focus

- A save finishing after a newer edit must preserve the newer draft and its dirty state.
- Two devices must not share mutable drafts, pending writes or maintenance ownership.
- Disconnect and failed writes must leave recoverable state and must not silently mark data saved.
- Defaults, reset and imported configuration must respect the selected model's capabilities.
- A browser HID handle must never escape the transport adapter; higher packages must build without Vue.

## Task 1: Establish workspace and baseline

**Files:** root `package.json`, root `package-lock.json`, shared TypeScript/test/lint configuration, CI workflows, `tools/doctor`.

- [x] Install the existing locked web dependencies; run baseline unit tests, typecheck and build.
- [x] Add npm workspaces using hierarchical package directories; preserve locked dependency versions.
- [x] Add public export/build contracts for the packages introduced by subsequent tasks.
- [x] Run the same baseline through root commands before moving implementation code.

## Task 2: Extract models and configuration service

**Files:** `packages/device/contracts/`, `packages/device/model/mouse/`, `packages/protocol/business/contracts/`, `packages/feature/config/`; `web/src/app/models.ts`.

**Interfaces:** `BusinessConfigurationPort<T>` provides `read(): Promise<T>`, `apply(value: T): Promise<void>` and `commit(value: T): Promise<T>`. This is a software port, not a frozen wire format. `ConfigurationService<T>` validates/clones values through injected model functions before passing them to that port.

- [x] Write behavior tests for rejected out-of-capability values, isolated clones and four-stage device defaults; observe failures.
- [x] Move pure mouse types/helpers into the model package. Move navigation/catalog-only types into the UI.
- [x] Define generic device identity/snapshot/session contracts without importing a concrete mouse model.
- [x] Implement model-aware defaults and validation, and the framework-independent configuration service.
- [x] Run focused tests, package builds and the existing suite.

## Task 3: Extract device definitions and session runtime

**Files:** `packages/device/definition/reference-mouse/`, `packages/device/runtime/`; `web/src/bindings/vue/`.

**Interfaces:** `createDeviceSession<TConfig, TCapabilities>(definition)` creates an observable plain-TypeScript session. A definition supplies identity, capabilities, a configuration service, model equality and a default configuration factory. Configurations must support `structuredClone`. `createDeviceManager(sessions)` manages registered sessions by stable UID; the Vue binding mirrors published snapshots.

- [x] Write tests for two-device isolation, writes failing without clearing dirty state, edits during save, stale completions after disconnect and maintenance-mode exclusion; observe failures.
- [x] Move reference devices out of transport. Maintain separate temporary and persisted reference-device configuration.
- [x] Implement per-device state, revision-aware saves, ordered writes, disconnect invalidation and an exclusive operation gate.
- [x] Bind snapshots to Vue and rewire the existing UI through public package imports; remove the old mixed registry/transport/model modules.
- [x] Run focused and existing tests plus a production build.

## Task 4: Establish generic HID and maintenance contracts

**Files:** `packages/transport/hid/`, `packages/protocol/maintenance/`, `packages/feature/maintenance/{ota,rf-test}/`.

**Interfaces:** `HidReport` carries a report type, ID and bytes. `ReportChannel` exposes report I/O, disconnect observation and lifecycle. A browser adapter privately owns its HID handle and exposes only the channel contract. An exclusive operation gate scopes ownership to a physical link. Maintenance/OTA/RF ports describe software capabilities without assigning firmware command IDs.

- [x] Write browser-adapter tests with only the browser boundary replaced: report framing, feature reads, ordered sends, disconnect and exclusive ownership; observe failures.
- [x] Implement the transport adapter and explicit resource gate without business or maintenance commands.
- [x] Define separate maintenance and feature ports. Document actual codecs and device operations as awaiting firmware decisions, not implemented support.
- [x] Verify no UI-facing snapshot or public channel exposes a HID handle.

## Task 5: Enforce boundaries and finish the structural migration

**Files:** `tools/check-boundaries.mjs`, package tests/configuration, README and architecture/roadmap documents.

- [x] Exercise dependency checking against fixtures containing an upward import, undeclared dependency and cycle; observe failures before implementation.
- [x] Implement layer/dependency/public-entry checks, including type imports; build every lower package independently.
- [x] Update developer/CI commands and documentation to reflect the actual implementation and remaining protocol boundary.
- [x] Run formatting, lint, boundary checks, package typechecks/builds, full unit suite and the existing browser flows where available.
- [x] Request one independent correctness/dependency review; fix material findings with regression tests.
- [x] Report verified structural changes and stop to request concrete firmware protocol information before implementing hardware codecs or OTA/RF commands.

## Execution Record

- 2026-12-01: User explicitly authorized direct refactoring without historical API compatibility, using a new branch in the current directory. This supersedes the worktree proposal. Branch: `codex/layered-web-driver`.
- Initial dependency installation failed with sandbox DNS `EAI_AGAIN`; the existing lockfile installation then succeeded with approved network access.
- Initial execution left a reviewable working diff. The user subsequently requested a local commit with identifier `refactor`; no remote writes are requested.
- Structural implementation and independent review completed. Review regressions cover reconnect/close ordering, maintenance ownership, reentrant/throwing observers, model-provided equality, shared native handle ownership, close recovery, macro category changes, linked-only CPI, UID addressing and peer-dependency cycles. All 31 SDK/tool tests and 5 Vue tests pass.
- Formatting, lint, dependency boundaries, package builds, Vue typechecking and production build pass. All 6 existing Chrome browser flows pass. All 10 SDK packages pack/install offline in an external consumer, pass ES2022-only declaration checking without Vue/DOM, and execute the configuration workflow.
