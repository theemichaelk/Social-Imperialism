# 05 — Deterministic AI Scoring Formulas & Multi-Track Cue Sheet Schema

Social Imperialism enforces quantitative originality and retention gates before rendering or scheduling any video.

## 1. Universal Pass-Everywhere Score (0–100)
```text
Gate = 0 if (Foreign_Watermark == true OR Generic_Template == true) else 1

Universal_Score = Gate * ROUND(
  MIN(Face_Pct / 0.40, 1) * 20 +
  MIN(VO_Pct / 0.60, 1) * 25 +
  MIN((1 - Raw_Clip_Pct) / 0.80, 1) * 25 +
  MIN(Interrupts_Per_Min / 10, 1) * 15 +
  (AI_Disclosure_OK ? 10 : 0) +
  (Safe_Zone_OK && LUFS >= -16 && LUFS <= -12 ? 5 : 0)
)
```
- **Target**: `>= 85 / 100` to pass all 7 platforms cleanly.

## 2. 5-Factor Intelligent Originality Score (`OS`, 0–100)
Evaluated against the selected **Target Platform's** exact thresholds (`Min_Dur`, `Max_Raw_Pct`, `Min_Face_Pct`, `Min_VO_Pct`):
```text
Gate = 0 if (Foreign_Watermark == true OR Unmodified_AI_Only == true OR Duration_Sec < Platform_Min_Dur) else 1

Hp = MIN(25, (Actual_Face_Pct / MAX(0.01, Platform_Min_Face_Pct)) * 25)
Vo = MIN(25, (Actual_VO_Pct / MAX(0.01, Platform_Min_VO_Pct)) * 25)
Vt = MIN(25, ((1 - Actual_Raw_Clip_Pct) / MAX(0.01, 1 - Platform_Max_Raw_Pct)) * 25)
Ve = MIN(15, (Cuts_Per_Min / 18) * 15)
Cd = MIN(10, ((Script_Words / MAX(1, Duration_Sec / 60)) / 120) * 10)

OS = Gate * ROUND(Hp + Vo + Vt + Ve + Cd, 1)
```
- **Verdict**:
  - `Gate == 0` → `DISQUALIFIED (REUSED / INAUTHENTIC)`
  - `OS >= 80`, `Raw_Clip_Pct <= Platform_Max_Raw_Pct`, `VO_Pct >= Platform_Min_VO_Pct`, and `C-05` conditional face gate (`Face_Pct >= Platform_Min_Face_Pct` enforced whenever `Raw_Clip_Pct > 0.18` or `format == 'reaction'`) → `ORIGINAL & TRANSFORMATIVE (MONETIZABLE)`
  - Otherwise → `AT RISK — INCREASE TRANSFORMATION` (re-evaluated post-generation against actual generated `Script_Words`, asymmetrical multi-shot `Cuts_Per_Min`, and `ReadcheckQaCertificate`).

## 3. Required Production Blueprint & Cue Sheet JSON Schema
Every generated video blueprint returns:
```json
{
  "title": "High-CTR AEO/SEO title (<=70 chars)",
  "format": "Educational / Explainer",
  "genre": "Educational / Explainer",
  "aspectRatio": "9:16",
  "durationSec": 65,
  "thesis": "Unique POV + 3 concrete insights",
  "aeo_direct_answer": "45-word Google AI Overview direct-answer summary",
  "presenter_profile": { "speakerGender": "female | male", "castingNote": "Coherent presenter look & studio" },
  "diagram_nodes": ["Stage 1", "Stage 2", "Stage 3"],
  "kpi_metrics": [{ "value": "80%", "label": "Metric One" }, { "value": "20 hrs", "label": "Metric Two" }],
  "visualPlan": [{ "mode": "full_motion | pip_motion_over_video | split_video_and_motion | rapid_video_cuts | aroll_hero", "motionStyle": "animated_line_chart", "rationale": "string" }],
  "caption": "Publish-ready AEO/SEO social caption",
  "hashtags": "#relevant1 #relevant2 #relevant3 #relevant4",
  "aiDisclosureRequired": true,
  "safeZone": { "xMin": 120, "xMax": 885, "yMin": 288, "yMax": 1248, "canvas": "1080x1920" },
  "colorPalette": { "id": "electric_cyan", "name": "Electric Cyan", "primaryHex": "#06B6D4", "secondaryHex": "#38BDF8", "captionHighlightHex": "#A5F3FC", "nonRepeating": true },
  "audioSpec": { "lufs": -14.0, "truePeakDb": -1.0, "hpfHz": 80, "presenceHz": 3200, "musicDuckDb": -15, "hookMusicHoldSec": 2.2 },
  "cueSheet": [
    {
      "startSec": 0,
      "endSec": 4,
      "phase": "The Surprising Paradox",
      "track_role": "A_ROLL_AI_MANAGED",
      "speakerGender": "female",
      "v1_aroll": "Presenter outcome-first opener",
      "v2_broll": "Visual proof cutaway (<=3.5s)",
      "v3_captions": "3-WORD OPENER",
      "v4_graphics": "THE PARADOX",
      "v5_grade": "Studio Grade",
      "a1_voiceover": "Spoken hook <=12 words",
      "a3_foley": "Tactile snap",
      "a4_sfx": "Subtle impact",
      "a5_music_melody": "Hold 2.2s then duck -15dB",
      "transition_out": "Smooth Slide",
      "stock_query": "",
      "video_prompt": "Native aspect-ratio cinema prompt with full headroom and explicit speaker gender"
    }
  ]
}
```
