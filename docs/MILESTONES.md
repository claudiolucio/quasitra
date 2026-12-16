# Milestones (December 2026)
Dates are targets, not guarantees. Submit by Dec 28; confirm official deadline/time zone and solo eligibility. Every gate requires commands, outputs, tests and limitations in STATUS.md.

| ID | Target | Deliverable / acceptance gate |
|---|---|---|
| M0 | 15 | Git repo, compatible Rust/CLI/Node, funded disposable testnet identity, RPC protocol checked; record exact versions and CI plan. |
| M1 | 15–16 | Tiny verifier contract: valid ML-DSA-65 signature accepted, tampered one rejected using actual testnet host; record contract ID, success hash, rejection diagnostics and resource estimates. Prove JS library interoperability. No frontend yet. |
| M2 | 17–18 | Custom account with real host auth payload, initialize signer keys and transfer actual test asset; prove valid and invalid auth, fee payer separation. |
| M3 | 19–20 | Implement monotonic migration; full authorization matrix including downgrade, wrong key, replay, expiration, changed args, mixed/nested calls, initialization and address/balance preservation. |
| M4 | 21–22 | Typed SDK and `make demo`: fresh disposable account, funding, transfers, migrations, rejected attacks, evidence summary. Run from clean checkout. |
| M5 | 23–24 | Web threat lab, onboarding/reset, real balances and mode, explicit signing, pending/error states, explorer links, no simulated outcome. Browser test or recorded reproducible walkthrough. |
| M6 | 25–26 | End-to-end testnet run, deployment, optional cost comparison (report actual RPC units/fees), record 90–120s English demo. Reserve holiday time as needed. |
| M7 | 27–28 | Public repo, license chosen by owner, README setup/env/one-command demo, IDs/hashes, live URL, video, pitch, disclosed limitations. Fresh clone verification, secret scan and final submission. |

Go/no-go: if M1 fails, investigate SDK/XDR/version mismatch before changing scope. If M2/M3 slips, cut dashboard and benchmarks first, preserve real demo and security tests. Do not ship a mocked success path.

The [official rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules) allow solo entrants subject to eligibility conditions, and list Dec 29, 2026, 20:00 UTC (17:00 UTC-3) as the deadline. Internal submission target remains Dec 28. Video is optional for eligibility; the owner's license choice and final DoraHacks submission remain separate decisions.

Optional S1 (Registry) and S2 (delegation) are defined in STRETCH_GOALS.md; neither is a dependency of M7. Prioritize S1, and only attempt S2 on a separate branch after core gates pass. Freeze features by Dec 26; leave Dec 27–28 for verification and submission.

M0 supplement: record CLI 30.0.1, Rust SDK 30.0.0, JS SDK 17.4.0 and Node >=22.12 (or document deviations), check live network limits, and configure Stellar Skills/Raven where supported. M3: add property tests for monotonic migration and adversarial authorization contexts. M7: document resource versions and reproducibility. Optional tooling failures must not block core gates.

M8 (approved submission polish): baseline inspection → product positioning → Guided Experience and Developer Mode → submission docs → clean build, live Testnet checks, responsive and deployment verification. No contract policy changes.
