# Environment Probe — obsidian_fable

Probed: 2026-07-12
Machine: Windows 11 Home 10.0.26200 · AMD Ryzen AI 9 365 w/ Radeon 880M (10 cores / 20 threads) · 31.12 GB RAM
Project path: `C:\Users\ibrah\OneDrive\Documents\Cursor\obsidian_fable` (inside OneDrive sync tree, not a git repo yet)

## Tool inventory

| Tool | Version | Status | Notes |
|---|---|---|---|
| Node.js | v24.13.0 | OK | `C:\Program Files\nodejs\node.exe`, x64/win32 |
| npm | 11.6.2 | OK | |
| npx | 11.6.2 | OK | |
| pnpm | — | NOT INSTALLED | not on PATH; `npm i -g pnpm` would work (registry reachable) |
| yarn | — | NOT INSTALLED | same as above |
| bun | — | NOT INSTALLED | same as above |
| npm registry (registry.npmjs.org) | reachable | OK | `npm ping` → PONG 204ms; `npm view vite version` → 8.1.4. Package installs will work. |
| Rust — rustc | 1.94.1 | OK | `C:\Users\ibrah\.cargo\bin\rustc.exe` |
| Rust — cargo | 1.94.1 | OK | |
| rustup | 1.29.0 | OK | |
| MSVC Build Tools | VS Build Tools 2022, 17.14.37111.16 | OK | Confirmed via `vswhere -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64` — the C++ workload needed to link Rust binaries on `*-pc-windows-msvc` is installed. `cl.exe` not found on bare PATH, which is expected outside a "Developer Command Prompt" (cargo invokes the MSVC toolchain via its own VS-detection logic, not by requiring `cl`/`link` on PATH). |
| link.exe (PATH resolution) | — | CAVEAT | `Get-Command link` resolves to `C:\Program Files\Git\usr\bin\link.exe` (GNU coreutils hard-link utility), **not** the MSVC linker. This is a common Windows+Git+Rust PATH-shadowing gotcha. In practice rustc locates the real MSVC `link.exe` itself via VS installation detection (not blind PATH lookup), so `cargo build` should still work — but if a build ever fails with `LNK1181`/mysterious linker errors, check PATH ordering (Git's `usr\bin` ahead of the VS toolchain) first. |
| WebView2 Runtime | 150.0.4078.65 (Evergreen) | OK | Registry key `HKLM\...\EdgeUpdate\Clients\{F3017226-...}` present; folder `C:\Program Files (x86)\Microsoft\EdgeWebView\Application` present with two version folders (150.0.4078.48, 150.0.4078.65). Satisfies Tauri's runtime dependency. |
| git | 2.45.1.windows.1 | OK | |
| python | NOT INSTALLED | — | Neither `python` nor `python3` resolve. Only matters if some npm dependency needs `node-gyp` (native addon compilation) during install. |
| Disk space (C:) | 952.28 GB total, 94.9 GB free (~857 GB used) | ADEQUATE | ~10% free. Enough headroom for Node/Rust/Electron tooling, but not abundant — worth monitoring as Rust `target/` dirs and Electron caches accumulate. |
| CPU | AMD Ryzen AI 9 365, 10 cores / 20 threads | EXCELLENT | Comfortably handles parallel Rust compilation and/or Electron rebuilds. |
| RAM | 31.12 GB | EXCELLENT | No memory pressure expected from any candidate stack, including running Electron + Vite + editor + browser simultaneously. |
| tar | bsdtar 3.8.4 (libarchive) | OK | Resolves to Windows built-in `C:\WINDOWS\system32\tar.exe` (ships with Windows 10 1803+). |
| Compress-Archive | Microsoft.PowerShell.Archive 1.0.1.0 | OK | Built into PowerShell 5.1; zip packaging works. |
| OneDrive sync | project path is under OneDrive | CAVEAT | See below. `OneDrive.exe` was not detected as a running process at probe time (may start on login/relaunch). |

## Caveats

1. **Git's `link.exe` shadows the MSVC linker on PATH.** Not currently a proven blocker (rustc's own VS-installation detection typically finds the correct linker regardless of PATH order), but it's the first thing to check if `cargo build`/Tauri builds ever fail with linker errors. Fix if needed: ensure VS's `VC\Tools\MSVC\<ver>\bin\Hostx64\x64` precedes Git's `usr\bin` in PATH, or build from an "x64 Native Tools Command Prompt for VS 2022".

2. **OneDrive + `node_modules`/`target/`.** The project lives inside `OneDrive\Documents\...`. Both `node_modules` (tens of thousands of small files) and a Rust `target/` directory (also many small files, rewritten frequently during incremental builds) are exactly the pattern that causes OneDrive-sync pain: slower installs/builds while OneDrive hashes/uploads churn, occasional transient `EBUSY`/`EPERM` file-lock errors mid-install or mid-build, and wasted cloud storage syncing disposable build artifacts.
   - Recommendation: don't relocate the whole project pre-emptively — proceed as-is since OneDrive wasn't even actively running at probe time and this is a single-developer project on a fast NVMe/CPU. But add practical mitigations early: exclude `node_modules/`, `target/`, `dist/`, `.build/`, `out/` from OneDrive sync (OneDrive Settings → Sync and backup → Advanced → "Files On-Demand" exclusions, or simplest: right-click the folder once it exists → "Always keep on this device" is the wrong direction — instead use OneDrive's folder-exclusion list), or as a low-effort alternative, symlink `node_modules`/`target` to a non-synced path (e.g., `C:\dev-cache\...`) if install/build slowness or lock errors actually show up. Treat this as "watch and mitigate if it bites," not a blocker.

3. **No Python.** Irrelevant unless a chosen dependency needs `node-gyp` to compile a native addon during `npm install`. Rust-based native modules (e.g. via `napi-rs`, common in modern Tauri-adjacent tooling) don't need Python. Low risk; install Python only if a specific install error demands it.

4. **Only npm/npx present** among package managers. If the architecture wants pnpm (disk-dedup, faster installs — arguably attractive given the ~95GB free disk headroom) or another manager, it must be installed first via `npm i -g pnpm` — trivial since the registry is reachable, but don't assume it's already there.

## Implications for stack choice

- **Tauri: viable.** All three hard requirements are met: Rust/Cargo (1.94.1, current), MSVC Build Tools 2022 with the C++ desktop workload (confirmed via vswhere), and WebView2 Runtime (150.0.4078.65, both registry and folder present). The only wrinkle is the PATH-shadowed `link.exe`, which is a known Windows/Git/Rust footgun but usually doesn't actually block builds — treat it as a troubleshooting note, not a disqualifier. CPU/RAM headroom is excellent for Rust compile times.
- **Electron: viable, and the lowest-friction option.** Node v24/npm 11 are current and working, npm registry is reachable, and hardware (10c/20t, 31GB RAM) easily handles Electron + Chromium bundling/rebuilds. Electron needs no native toolchain at all, so it sidesteps caveats #1 and #3 entirely — the safer default if the architecture agent wants to minimize toolchain risk, at the cost of larger app bundles/memory footprint vs. Tauri.
- **Web-only static site (Vite/Next/etc., no desktop shell): always viable**, trivially — just Node/npm, which are confirmed working with a reachable registry.
- **Disk space (94.9 GB free) is adequate but not generous** — worth factoring into the choice if the architecture would run both a Tauri Rust build and an Electron build side by side during evaluation; picking one path rather than prototyping both in parallel will keep disk pressure and OneDrive sync churn lower.
