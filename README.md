# Alias

Alias is a Chrome workspace for independent workplace investigators who need help drafting a brief without sharing every identifier in the case. The on-device model scans and checks the case. You correct what it missed and review what would go to the cloud. Alias restores names in the answer on-device.

[Try Alias](https://alias-hybrid.web.app/) · [Detection benchmark](https://alias-hybrid.web.app/gate.html) · [Blind brief comparison](https://alias-hybrid.web.app/compare.html)

## Try the three fictional cases

| Case | What to check |
| --- | --- |
| Fraud report | Scan, then let the readable-name check circle the names the scan missed in the outgoing copy. Sending stays blocked until you hide them. Approve the masked cloud brief and check that names return in the answer. |
| Witness statement | Review the role, location, and shift clues that can identify someone even after names are hidden. The standard policy keeps high-risk cases with unresolved clues on-device. |
| Health note | Detected health information routes the brief on-device under the standard policy. |

Model results vary. Review the scenario and route before running a task.

## Run locally

Install Node.js 22.12 or later and use desktop Chrome with its on-device model enabled for the full flow.

```sh
npm ci
npm run dev
npm test
npm run build
```

Open the Vite URL and select **Open workspace**. When Chrome offers the model download, start it and wait for **On-device model ready**. For local cloud calls against the configured Firebase project, register an App Check debug token for the web app in the Firebase console, copy `.env.example` to `.env.local`, and fill in `VITE_APPCHECK_DEBUG_TOKEN`. Restart Vite after editing the file. Keep the token out of Git and use the hosted demo if you lack access to the Firebase project.

## How a request runs

```text
Case → on-device detection → editable mask + context review
                                  ├─ on-device task → result
                                  └─ approval → identifier check → cloud task
                                                        → on-device restoration
```

| Firebase AI Logic mode | Role |
| --- | --- |
| `ONLY_ON_DEVICE` | Identifier detection, context review, and local tasks |
| `ONLY_IN_CLOUD` | Cloud tasks using the reviewed text after the outgoing identifier check |
| `PREFER_ON_DEVICE` | Reserved for low-stakes helpers that receive already-masked text |

Remote Config supplies the routing policy. The release bar shows the route, the winning rule and its reason, and holds the button that runs the task. A case can run locally because it is locked, because the policy blocks an entity type, or because context still identifies someone. The request history records metadata in this browser, including route, rule, latency, and estimated input tokens.

## Evaluation

The detection benchmark uses 40 deterministic synthetic documents held out from prompt tuning. It compares pattern scanning, model-assisted detection, and a second pass over masked text. Recall requires every occurrence of a gold identifier to be covered. Precision measures exact text and type matches. Timing includes detector and masking work on the short documents, including per-call overhead.

Mean of five runs on 2026-11-19 with Chrome 158.0.8127.36 (headless) on Ubuntu 24.04, on a laptop with an AMD Ryzen 7 260 CPU, an NVIDIA GeForce RTX 5060 Laptop GPU (8 GB) and 32 GB of RAM. The model's output varies from run to run, so brackets give the lowest and highest run. [Every run, with per-type results](docs/benchmark.json)

| Detector | Direct-identifier recall | Documents with any identifier left | Seconds per 1,000 words |
| --- | ---: | ---: | ---: |
| Regex only | 29.4% | 40/40 | <0.01 |
| Regex + model | 84.1% (83.5–85.3) | 27.8/40 (25–30) | 30.7 |
| Regex + model + double check | 95.1% (93.5–96.5) | 12.8/40 (11–15) | 52.2 |

The second pass cut the documents with a readable name from 13.2 to 0.4 on average (from 11–15 to 0–1), but health-detail recall averaged only 64% (60–70%). Review remains part of the workflow. The benchmark measures the second pass as an experimental setting.

The blind comparison page shows two briefs for the same synthetic investigation in randomized order. Score both against its fixed checklist before revealing the inference source. In one blind run, the on-device brief and the masked-cloud brief each scored **4/5**. Both lost the evidence-quality point for adding a detail the case notes did not support. This result covers one synthetic case. Separate manual and assisted redaction timers measure reviewer time.

## Limits

Masking reduces exposure. Read the preview for missed identifiers and for details that still point to someone. Pattern-only mode can recognise formats such as email addresses and phone numbers. Names, health details, and identifying context require manual review in that mode. Keep a case on-device when it needs to stay local. The free-tier cloud model is sometimes busy and can stop mid-answer. Alias then discards the partial answer and retries the same approved text up to three times; if all three fail, press the button again a minute later. A browser without the model cannot run a local brief.

License: [Apache-2.0](LICENSE)
