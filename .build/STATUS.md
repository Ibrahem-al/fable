# Fleet status (orchestrator-maintained)

| Wave | Scope | Status |
|---|---|---|
| W1 | Spec digests ×3 + environment probe | DONE |
| W2 | Architecture + verified scaffold (Tauri 2 / React 19 / CM6 / Vite 7) | DONE |
| W3 | vault-core · editor (Live Preview) · workspace-shell — 3 Opus builders, parallel | IN PROGRESS |
| W4 | Core integration checkpoint | pending W3 |
| W5 | search · graph · panes · canvas · settings/theming · palette/hotkeys · extras | pending W4 |
| W6 | Integration + QA loop | pending W5 |
| W7 | Desktop packaging → website/downloads/ | pending W6 |
| W8 | Website: W8a design system + landing (IN PROGRESS, parallel) · W8b docs · W8c downloads wiring | W8a started |
| W9 | Final adversarial review | pending |

Notes:
- W8a runs parallel to W3 safely (website/ vs app/ — disjoint trees).
- Web demo idea (approved direction): app's memory-adapter build embedded at website/demo/ ("Try Fable in your browser") — wired in W9.
- Real app screenshots get swapped into the site during W9; W8a uses crafted CSS/SVG mockups meanwhile.
