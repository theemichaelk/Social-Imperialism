# 04 — 10-Genre Pacing Telemetry, 2026 Benchmarks & Retention Curve Triage

> **Strict Genre Graphic Isolation (Brainstorming & Planning Law):** Each of the 10 genres below owns its own **mutually exclusive graphic set** (`EXCLUSIVE_GENRE_BLOCKS` — 36 HTML motion blocks partitioned with 0 overlap across genres). Genres MUST NEVER share the same graphic library pieces, and consecutive videos within the same genre/format MUST rotate blocks, color palette, and `Frame.md` theme so every video looks clearly distinct from both references and prior videos.

## Part A: 10-Genre Telemetry Lookup Matrix

| Genre | Min ASL | Max ASL | Mid ASL | A-Roll % | B-Roll % | Max Hook | Target 3s Hold | Primary 2026 Signal | Optical & Lighting Guidance |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Cinema / Narrative** | `3.5s` | `6.0s` | `4.75s` | `80%` | `20%` | `5.0s` | `80%` | Emotional Tension & Visual Subtext | 24fps, 35–50mm f/1.4–2.0, 4:1–8:1 moody lighting, 35mm grain. |
| **Documentary / Essay** | `2.5s` | `4.5s` | `3.50s` | `30%` | `70%` | `3.0s` | `75%` | Curiosity Gaps & Narrative Escalation | 24fps A / 60fps B, 24mm + 85mm f/2.8, 3:1 softbox + negative fill. |
| **Breaking News** | `1.5s` | `3.0s` | `2.25s` | `50%` | `50%` | `3.0s` | `85%` | Urgency & Information Density | 30/60fps, 24–35mm f/4–5.6 deep focus, 1.5:1–2:1 flat broadcast. |
| **Product Reviews** | `2.0s` | `3.5s` | `2.75s` | `40%` | `60%` | `10.0s` | `74%` | Proof & Comparative Clarity | 30fps A / 120fps macro B, 50mm + 90mm macro, 5600K neutral. |
| **Educational / Explainer** | `2.0s` | `4.0s` | `3.00s` | `35%` | `65%` | `5.0s` | `72%` | Cognitive Simplification & Save Rate | 30fps locked + screen capture, clean high-contrast progressive UI. |
| **Vlog / Lifestyle** | `1.8s` | `3.2s` | `2.50s` | `65%` | `35%` | `3.0s` | `77%` | Parasocial Connection & DM Shares | 30fps handheld micro-jitter, 16–24mm wide f/2.8, ambient + mini-LED. |
| **How-To / Tutorial** | `2.5s` | `5.0s` | `3.75s` | `30%` | `70%` | `4.0s` | `70%` | Save Rate (`5.2%`) & Step Completion | 30fps screen / 60fps overhead hands, f/4–5.6 bright legibility. |
| **Affiliate / Direct-Response** | `1.8s` | `3.0s` | `2.40s` | `45%` | `55%` | `3.0s` | `80%` | Link CTR (`1.6–3.2%`) & Trust Velocity | 30fps native smartphone handheld, window key + bounce, authentic look. |
| **Marketing / Branded** | `2.0s` | `3.5s` | `2.75s` | `40%` | `60%` | `3.0s` | `76%` | DM Shares (Sends/Reach) & Recall | Native clean framing, 15–35s optimal for Shorts/Reels, sound-off ready. |
| **Advertising / Paid Social** | `1.5s` | `2.8s` | `2.15s` | `45%` | `55%` | `3.0s` | `78%` | 3s Hook Rate, Hold Rate & ROAS | Meta 28% / TikTok 33% / YT 22% median hook; kill Meta creative `<15%` hook. |

## Part B: 2026 Length-Banded Completion Targets
Video completion decays by **-4.71 percentage points** every time duration doubles:
- `<= 15s`: `60%` completion target (looped Shorts often exceed `100%` APV)
- `16–30s`: `50%` completion target
- `31–60s`: `40%` completion target
- `61–180s`: `30%` completion target
- `> 180s`: `24%` completion target
- **Paid Ads (Meta)**: `18%` completion target; **kill creative if 3s Hook Rate `< 15%`**; ship ~1 fresh creative per `$3K` spend.

## Part C: 5 Retention Curve Diagnostics & Remediation Protocols
1. **The Cliff Drop (`>35%` loss in `0:00–0:03`, Critical)**: Hook mismatch or static first 12 frames. *Fix*: Cut all throat-clearing; insert motion/interrupt within `0.25s`; add 4-word anchor caption (`+15% to +25%` 3s hold).
2. **The Context Slump (`0:03–0:15`, High)**: Premature backstory or `"Hey guys..."` before stakes. *Fix*: Apply *In Media Res* — move backstory to `2:00` and place highest-tension proof clip at `0:05`.
3. **The Sawtooth Bleed (Mid-Roll `15%–75%`, Moderate)**: Uniform mechanical cut timer lulls viewer into scrolling. *Fix*: Asymmetrical pacing — follow three `1.5s` rapid cuts with a `5s` wide shot + music drop.
4. **The Valley Dip + Spike (Any Mid-Roll, Positive Signal)**: Rewind cluster on a dense graphic or fast step. *Fix*: Isolate spike timestamp and spin off into a standalone short-form clip or add 150% zoom.
5. **The Terminal Plunge (Final `10%`, High)**: Verbal sign-off cues (`"In conclusion..."`, `"Thanks for watching"`). *Fix*: Delete outro completely; syntactically bridge the final spoken syllable into `0:00` for seamless looping.
