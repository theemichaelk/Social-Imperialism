/**
 * Social Imperialism — 2026 Viral Video Engineering, 7-Platform Originality Compliance
 * & Multi-Track NLE Architecture Engine (Proprietary Self-Contained Core Module)
 *
 * Implements:
 *  - 7-Platform 2026 Originality & Monetization Policy Matrix
 *  - Deterministic Originality Score (OS >= 80) & Universal Pass-Everywhere Score (>= 85)
 *  - 10-Genre Viral Telemetry Matrix & Genre-Capped Paid AI Rules
 *  - 8 Pass-Everywhere Format Blueprints & 16-Component Spec (C-01 to C-16)
 *  - Standardized V1-V5 Video + A1-A6 Audio NLE Architecture + Universal 9:16 Safe Zone
 *  - 5 Post-Publish Retention Curve Diagnostics & Paid Creative Kill Rules
 */

const UNIVERSAL_SAFE_ZONE_9_16 = {
  width: 1080,
  height: 1920,
  xMin: 120,
  xMax: 885,
  yMin: 288,
  yMax: 1248,
  margins: { topPct: 15, bottomPct: 35, leftPct: 12, rightPct: 12 },
  audioStandard: { lufs: -14, truePeakDbtp: -1, highPassHz: 80, compressionRatio: '3:1-4:1', musicDuckDb: '-12 to -18 dB' },
  exportSpec: 'MP4 (H.264), 1080x1920 (9:16), 30/60fps, 15-20 Mbps, AAC -14 LUFS, Watermark-Free',
};

const PLATFORM_POLICIES = [
  {
    id: 'youtube_long',
    name: 'YouTube Long-Form (YPP)',
    optimalRatio: '16:9',
    minDurationSec: 60,
    maxDurationSec: 43200,
    maxRawClipPct: 0.30,
    minHumanFacePct: 0.30,
    minVoiceoverPct: 0.80,
    maxUncutClipSec: 5,
    targetHookHoldPct: 0.72,
    allowsFullAiPayout: false,
    requiresAiDisclosure: true,
    primarySignal: 'Average View Duration + Post-Watch Satisfaction Survey',
    blockingRule: 'Raw<=30%, Uncut<=5s, VO>=80%, No Template, AI Disclosed',
    penalty: 'Channel-wide YPP demonetization (21-30d appeal / 90d reapply)',
  },
  {
    id: 'youtube_shorts',
    name: 'YouTube Shorts (YPP)',
    optimalRatio: '9:16',
    minDurationSec: 15,
    maxDurationSec: 180,
    maxRawClipPct: 0.25,
    minHumanFacePct: 0.40,
    minVoiceoverPct: 0.85,
    maxUncutClipSec: 3,
    targetHookHoldPct: 0.78,
    allowsFullAiPayout: false,
    requiresAiDisclosure: true,
    primarySignal: 'Viewed vs. Swiped Away % + APV (>70-100% looped)',
    blockingRule: 'Duration<=180s, 9:16 Ratio, Raw<=25%, Uncut<=3s, No Template, AI Label, Safe Zone',
    penalty: 'YPP suspension & exclusion from Shorts ad revenue pool',
  },
  {
    id: 'tiktok',
    name: 'TikTok Creator Rewards',
    optimalRatio: '9:16',
    minDurationSec: 60,
    maxDurationSec: 600,
    maxRawClipPct: 0.20,
    minHumanFacePct: 0.50,
    minVoiceoverPct: 0.90,
    maxUncutClipSec: 3,
    targetHookHoldPct: 0.80,
    allowsFullAiPayout: false,
    requiresAiDisclosure: true,
    primarySignal: '2-Second Hook Hold + Completion Rate + Replay (>1.2x)',
    blockingRule: 'Duration>=60s, No Watermark, Raw<=20%, VO>=60-90%, No Template/Duet/Stitch',
    penalty: 'Disqualified from FYP & Creator Rewards; repeat violations ban monetization',
  },
  {
    id: 'instagram_reels',
    name: 'Instagram Reels (Originality)',
    optimalRatio: '9:16',
    minDurationSec: 15,
    maxDurationSec: 180,
    maxRawClipPct: 0.25,
    minHumanFacePct: 0.45,
    minVoiceoverPct: 0.80,
    maxUncutClipSec: 3,
    targetHookHoldPct: 0.76,
    allowsFullAiPayout: false,
    requiresAiDisclosure: true,
    primarySignal: 'Skip Rate (<20-35%) + DM Sends per Reach + Save Rate',
    blockingRule: 'Duration<=180s, No Watermark, Raw<=25%, Uncut<=3-4s, Face>=25-45% if remix, AI Label',
    penalty: 'Original replaces copy; 10+ unoriginal posts/30d removes account from recommendations',
  },
  {
    id: 'facebook_reels',
    name: 'Facebook Reels (Monetization)',
    optimalRatio: '9:16',
    minDurationSec: 15,
    maxDurationSec: 180,
    maxRawClipPct: 0.25,
    minHumanFacePct: 0.40,
    minVoiceoverPct: 0.80,
    maxUncutClipSec: 4,
    targetHookHoldPct: 0.74,
    allowsFullAiPayout: false,
    requiresAiDisclosure: true,
    primarySignal: '3-Second Hold Rate + Watch Completion + Shares',
    blockingRule: 'Duration>=10s, No Watermark, Raw<=25%, Uncut<=4s, AI Label (Dec 2026 rule)',
    penalty: 'Account-wide reach reduction & removal from Meta Content Monetization',
  },
  {
    id: 'x',
    name: 'X (Original Content Rewards)',
    optimalRatio: '9:16',
    minDurationSec: 15,
    maxDurationSec: 1200,
    maxRawClipPct: 0.20,
    minHumanFacePct: 0.35,
    minVoiceoverPct: 0.85,
    maxUncutClipSec: 4,
    targetHookHoldPct: 0.75,
    allowsFullAiPayout: false,
    requiresAiDisclosure: true,
    primarySignal: 'Verified Home Timeline Engagement + Watch Time + Replies',
    blockingRule: 'No Watermark, Raw<=20%, VO>=50-85% or Face>=30%, No Bot Spam',
    penalty: 'Disqualification from Original Content Rewards Program payouts',
  },
  {
    id: 'snapchat_spotlight',
    name: 'Snapchat Spotlight (Unified)',
    optimalRatio: '9:16',
    minDurationSec: 30,
    maxDurationSec: 180,
    maxRawClipPct: 0.20,
    minHumanFacePct: 0.60,
    minVoiceoverPct: 0.90,
    maxUncutClipSec: 3,
    targetHookHoldPct: 0.78,
    allowsFullAiPayout: false,
    requiresAiDisclosure: true,
    primarySignal: 'Completion Rate + Rewatches + Shares',
    blockingRule: 'Duration>=30s, 9:16, No Watermark, Face>=40-60% on remix, No Wholly AI-Generated',
    penalty: 'Zero Spotlight/Story revenue share & removal from Spotlight recommendations',
  },
];

const GENRE_SAMPLES = {
  cinema_narrative: {
    topic: 'The night the launch almost missed',
    hook: 'The door is already open. The offer is still in the bag.',
    physicalBrief: 'The viewer sees a dark studio door swing open and a gold card titled {topic} land under a single lamp, revealing the ask is still unspoken.',
    beats: [
      { kicker: '01 · IN THE DOORWAY', headline: 'The door is already open', withTopic: '{topic} starts in the doorway', callout: 'IN THE MIDDLE OF IT', narration: 'The host is already late. The offer is still in the bag.', metrics: [{ label: 'Door', value: 90, display: 'Open' }, { label: 'Offer', value: 70, display: 'Held' }, { label: 'Ask', value: 40, display: 'Unsaid' }] },
      { kicker: '02 · ONE LAMP', headline: 'One lamp on the proof', withTopic: 'One lamp on {topic}', callout: 'SHOW THE CARD', narration: 'A single card carries the proof the brief already wrote.', metrics: [{ label: 'Lamp', value: 80, display: 'One' }, { label: 'Proof card', value: 85, display: 'On desk' }, { label: 'Extra claims', value: 20, display: 'None' }] },
      { kicker: '03 · THE HOLD', headline: 'Hold the silence then speak', withTopic: 'Hold the silence in {topic}', callout: '{style}', narration: 'The pause is the tension. The next line is the ask.', metrics: [{ label: 'Silence', value: 75, display: 'Hold' }, { label: 'Next line', value: 80, display: 'The ask' }, { label: 'Style', value: 70, display: 'Noir' }] },
      { kicker: '04 · BACK TO THE DOOR', headline: 'Walk back through the door', withTopic: 'Loop {topic} back to the door', callout: 'THE SCENE CAN START AGAIN', narration: 'The last frame returns to the open door.', metrics: [{ label: 'Last frame', value: 90, display: 'Door' }, { label: 'Loop', value: 100, display: 'Return' }, { label: 'New facts', value: 10, display: 'None' }] },
    ],
  },
  documentary_essay: {
    topic: 'Why the quiet line wins',
    hook: 'The loud claim is easy. The quiet proof is what people save.',
    physicalBrief: 'The viewer sees a loud headline about {topic} tear away while a smaller proof card stays on the desk, revealing the line people actually save.',
    beats: [
      { kicker: '01 · THE LOUD CLAIM', headline: 'The loud claim is the easy one', withTopic: 'The loud claim about {topic}', callout: 'EASY TO SHOUT', narration: 'A big claim is easy. It is not the line people save.', metrics: [{ label: 'Volume', value: 90, display: 'Loud' }, { label: 'Proof', value: 20, display: 'Thin' }, { label: 'Saves', value: 30, display: 'Unlikely' }] },
      { kicker: '02 · THE QUIET CARD', headline: 'The quiet proof is what stays', withTopic: 'The quiet proof in {topic}', callout: 'THE CARD THAT STAYS', narration: 'The smaller card is the proof the brief can point to.', metrics: [{ label: 'Card', value: 80, display: 'Stays' }, { label: 'Source', value: 85, display: 'The brief' }, { label: 'Shout', value: 15, display: 'Gone' }] },
      { kicker: '03 · THE GAP', headline: 'The gap is why you stay', withTopic: 'The gap inside {topic}', callout: '{style}', narration: 'The question is why the quiet line beat the loud one.', metrics: [{ label: 'Question', value: 88, display: 'Open' }, { label: 'Answer', value: 60, display: 'Mid-roll' }, { label: 'Style', value: 70, display: 'Essay' }] },
      { kicker: '04 · SAVE THE LINE', headline: 'Save the line and keep watching', withTopic: 'Save the line in {topic}', callout: 'KEEP THE QUIET PROOF', narration: 'Save the proof. The next cut returns to the same question.', metrics: [{ label: 'Saved line', value: 90, display: 'Proof' }, { label: 'Next cut', value: 80, display: 'Same Q' }, { label: 'New claim', value: 10, display: 'None' }] },
    ],
  },
  breaking_news: {
    topic: 'What changed in the brief',
    hook: 'Lead with the change. Leave the backstory for later.',
    physicalBrief: 'The viewer sees a lower-third stamp the change in {topic} before any history card appears, revealing the first frames carry only the update you can point to.',
    beats: [
      { kicker: '01 · THE CHANGE', headline: 'Say the change in the brief', withTopic: 'Say what changed in {topic}', callout: 'FIRST SIX FRAMES', narration: 'The brief changed. Say that change before any history.', metrics: [{ label: 'First frames', value: 90, display: 'Change' }, { label: 'History', value: 10, display: 'Later' }, { label: 'Invented facts', value: 10, display: 'None' }] },
      { kicker: '02 · HISTORY WAITS', headline: 'Leave the history for later', withTopic: 'History of {topic} waits', callout: 'BACKSTORY IS NOT THE LEAD', narration: 'The old context can wait. The update is the open.', metrics: [{ label: 'Lead', value: 95, display: 'Update' }, { label: 'Context', value: 40, display: 'Later' }, { label: 'Padding', value: 10, display: 'Cut' }] },
      { kicker: '03 · NAME THE SOURCE', headline: 'Only name a change you can point to', withTopic: 'Point to the change in {topic}', callout: '{style}', narration: 'Do not invent a fact the brief does not contain.', metrics: [{ label: 'Source', value: 100, display: 'The brief' }, { label: 'Rumor', value: 10, display: 'Out' }, { label: 'Style', value: 70, display: 'Update' }] },
      { kicker: '04 · LOOP THE UPDATE', headline: 'Loop the update back to the top', withTopic: 'Loop {topic} back to the top', callout: 'THE CHANGE PLAYS AGAIN', narration: 'The last line is the same change. Then it starts again.', metrics: [{ label: 'Close', value: 90, display: 'Same line' }, { label: 'Loop', value: 100, display: 'Update' }, { label: 'Thanks-for-watching', value: 10, display: 'Cut' }] },
    ],
  },
  product_reviews: {
    topic: 'Northstar offer on the bench',
    hook: 'The verdict first. Then the stress test.',
    physicalBrief: 'The viewer sees {topic} set on a lit bench and a hand press the weak edge, revealing the verdict before the tour.',
    beats: [
      { kicker: '01 · VERDICT', headline: 'The verdict comes before the tour', withTopic: 'Verdict on {topic} comes first', callout: 'KEEP OR PASS', narration: 'Say keep or pass before you walk through the features.', metrics: [{ label: 'Verdict', value: 90, display: 'First' }, { label: 'Tour', value: 40, display: 'After' }, { label: 'Hype', value: 10, display: 'Out' }] },
      { kicker: '02 · STRESS TEST', headline: 'Press the weak edge on purpose', withTopic: 'Press the weak edge of {topic}', callout: 'THE EDGE THAT FAILS', narration: 'Show the edge that fails. That is the test.', metrics: [{ label: 'Weak edge', value: 80, display: 'Pressed' }, { label: 'Feature list', value: 30, display: 'Later' }, { label: 'Gloss', value: 15, display: 'Skip' }] },
      { kicker: '03 · PROOF YOU CAN SHOW', headline: 'Keep only the proof you can show', withTopic: 'Show the proof for {topic}', callout: '{style}', narration: 'Keep the proof you can point at. Drop the rest.', metrics: [{ label: 'Shown', value: 90, display: 'Kept' }, { label: 'Unshown', value: 20, display: 'Dropped' }, { label: 'Style', value: 70, display: 'Bench' }] },
      { kicker: '04 · PASS THE REST', headline: 'Pass what you cannot defend', withTopic: 'Pass what {topic} cannot defend', callout: 'PASS IS A CLEAN ANSWER', narration: 'Pass is a clean answer when the proof is not on the bench.', metrics: [{ label: 'Pass', value: 70, display: 'Clean' }, { label: 'Defend', value: 85, display: 'On bench' }, { label: 'Fake score', value: 10, display: 'None' }] },
    ],
  },
  educational_explainer: {
    topic: 'One brief. Every network.',
    hook: 'One sentence carries the offer, the proof, and the ask.',
    physicalBrief: 'The viewer sees a glass desk take the card "{topic}" while that same sentence locks onto every network frame, revealing that the library and Video Studio read the same words.',
    beats: [
      { kicker: '01 · ONE SENTENCE', headline: 'One sentence holds the whole brief', withTopic: 'Why {topic} needs one clear line', callout: 'OFFER THEN PROOF THEN ASK', narration: 'The line names the offer, then the proof, then the ask.', metrics: [{ label: 'Offer', value: 90, display: 'Named' }, { label: 'Proof', value: 80, display: 'Named' }, { label: 'Ask', value: 70, display: 'Named' }] },
      { kicker: '02 · SAME WORDS', headline: 'Video Studio reads the library', withTopic: 'How {topic} stays the same words', callout: 'CUT LINES STAY SILENT', narration: 'The export speaks the words you kept. Cut lines stay silent.', metrics: [{ label: 'Kept lines', value: 100, display: 'Spoken' }, { label: 'Cut lines', value: 100, display: 'Silent' }, { label: 'Same brief', value: 100, display: 'Locked' }] },
      { kicker: '03 · MOTION THEN WORDS', headline: 'The card moves before the caption', withTopic: '{topic} moves before the caption', callout: '{style}', narration: 'The picture moves first. The caption lands on the beat.', metrics: [{ label: 'Open', value: 90, display: 'Motion' }, { label: 'Caption', value: 80, display: 'On beat' }, { label: 'Style', value: 70, display: 'Lesson' }] },
      { kicker: '04 · NEXT CUT', headline: 'Open Video Studio and render', withTopic: 'Render {topic} as the next cut', callout: 'KEEP THE LINES YOU MEAN', narration: 'Render the cut. Then open the next one with the same brief.', metrics: [{ label: 'Next step', value: 100, display: 'Render' }, { label: 'Words', value: 100, display: 'Yours' }, { label: 'Brand', value: 90, display: 'Locked' }] },
    ],
  },
  vlog_lifestyle: {
    topic: 'Back at the campaign desk',
    hook: 'You already know this desk. Here is what changed.',
    physicalBrief: 'The viewer sees the same campaign desk from last time, then one new card for {topic} drop into the stack, revealing what changed for people who already watch.',
    beats: [
      { kicker: '01 · SAME DESK', headline: 'You already know this desk', withTopic: 'You already know {topic}', callout: 'NO HELLO FROM ZERO', narration: 'Skip the intro. They have been at this desk before.', metrics: [{ label: 'Intro', value: 10, display: 'Cut' }, { label: 'Desk', value: 90, display: 'Same' }, { label: 'New viewers', value: 40, display: 'Can catch up' }] },
      { kicker: '02 · ONE NEW CARD', headline: 'One new card on the stack', withTopic: 'One new card in {topic}', callout: 'ONLY WHAT CHANGED', narration: 'One new card. That is the reason to stay.', metrics: [{ label: 'New card', value: 85, display: 'One' }, { label: 'Recap', value: 20, display: 'Short' }, { label: 'Old stack', value: 70, display: 'Still here' }] },
      { kicker: '03 · COME BACK', headline: 'Talk like they came back', withTopic: 'Talk through {topic} like they came back', callout: '{style}', narration: 'Use the name of the desk. Do not restart the relationship.', metrics: [{ label: 'Tone', value: 80, display: 'Returning' }, { label: 'Restart', value: 10, display: 'No' }, { label: 'Style', value: 70, display: 'Desk' }] },
      { kicker: '04 · NEXT VISIT', headline: 'Leave the next visit open', withTopic: 'Leave the next visit of {topic} open', callout: 'THE DESK STAYS', narration: 'End on the next card, not a thank-you card.', metrics: [{ label: 'Close', value: 80, display: 'Next card' }, { label: 'Thanks card', value: 10, display: 'Cut' }, { label: 'Desk', value: 90, display: 'Stays' }] },
    ],
  },
  how_to_tutorial: {
    topic: 'Render the cut you wrote',
    hook: 'Here is the finished cut. Now the three steps.',
    physicalBrief: 'The viewer sees the finished cut of {topic} play first, then three numbered steps lock in under it, revealing how the lines were kept.',
    beats: [
      { kicker: '01 · FINISHED CUT', headline: 'Show the finished cut first', withTopic: 'Show the finished {topic} first', callout: 'OUTCOME BEFORE STEPS', narration: 'Play the finished cut. Then teach the steps.', metrics: [{ label: 'Finished cut', value: 95, display: 'First' }, { label: 'Steps', value: 50, display: 'After' }, { label: 'Preamble', value: 10, display: 'Cut' }] },
      { kicker: '02 · KEEP LINES', headline: 'Keep the lines you mean', withTopic: 'Keep the lines in {topic}', callout: 'STEP ONE', narration: 'Step one. Keep the lines you mean to say.', metrics: [{ label: 'Step', value: 33, display: '1' }, { label: 'Kept lines', value: 100, display: 'Spoken' }, { label: 'Guesses', value: 10, display: 'None' }] },
      { kicker: '03 · DROP CUTS', headline: 'Drop the lines you cut', withTopic: 'Drop the cut lines in {topic}', callout: '{style}', narration: 'Step two. A cut line does not get a voice.', metrics: [{ label: 'Step', value: 66, display: '2' }, { label: 'Cut lines', value: 100, display: 'Silent' }, { label: 'Style', value: 70, display: 'Steps' }] },
      { kicker: '04 · RENDER', headline: 'Render the cut you wrote', withTopic: 'Render {topic}', callout: 'STEP THREE', narration: 'Step three. Render the cut and open the next one.', metrics: [{ label: 'Step', value: 100, display: '3' }, { label: 'Render', value: 100, display: 'Now' }, { label: 'Next cut', value: 80, display: 'Open' }] },
    ],
  },
  affiliate_direct_response: {
    topic: 'The offer that earns the click',
    hook: 'The slow brief is the pain. The kept line is the proof.',
    physicalBrief: 'The viewer sees a stack of rewritten posts for {topic} collapse into one brief card, then that card tap the next step, revealing the proof is the line you kept.',
    beats: [
      { kicker: '01 · THE PAIN', headline: 'The slow rewrite is the pain', withTopic: 'The slow rewrite around {topic}', callout: 'NAME THE PAIN', narration: 'The pain is rewriting the same post for every network.', metrics: [{ label: 'Pain', value: 80, display: 'Rewrites' }, { label: 'Networks', value: 70, display: 'Many' }, { label: 'One brief', value: 20, display: 'Not yet' }] },
      { kicker: '02 · THE PROOF', headline: 'One kept line is the proof', withTopic: 'One kept line for {topic}', callout: 'THE LINE YOU KEPT', narration: 'The proof is one kept line. It is not a made-up time saving.', metrics: [{ label: 'Proof', value: 90, display: '1 line' }, { label: 'Made-up saving', value: 10, display: 'None' }, { label: 'Brief', value: 85, display: 'One' }] },
      { kicker: '03 · THE CLICK', headline: 'The click follows that proof', withTopic: 'The click follows {topic}', callout: '{style}', narration: 'Show the line. Then show the next step. Then stop.', metrics: [{ label: 'Line', value: 90, display: 'Shown' }, { label: 'Next step', value: 80, display: 'Shown' }, { label: 'Extra pitch', value: 15, display: 'Cut' }] },
      { kicker: '04 · THE NEXT CUT', headline: 'Open the next cut from here', withTopic: 'Open the next cut of {topic}', callout: 'ONE NEXT STEP', narration: 'One next step. Open Video Studio and keep that line.', metrics: [{ label: 'Next step', value: 100, display: 'One' }, { label: 'Line', value: 100, display: 'Kept' }, { label: 'New offer', value: 10, display: 'No' }] },
    ],
  },
  marketing_branded: {
    topic: 'The same line on every network',
    hook: 'The problem is a different sentence on every network.',
    physicalBrief: 'The viewer sees four mismatched sentences for {topic} snap into one brand line, revealing the library and the studio share the words.',
    beats: [
      { kicker: '01 · THE SPLIT', headline: 'Each network had a different line', withTopic: 'Each network said {topic} differently', callout: 'THE PROBLEM', narration: 'The problem is a different sentence on every network.', metrics: [{ label: 'Lines', value: 40, display: 'Split' }, { label: 'Networks', value: 80, display: 'Many' }, { label: 'Brand', value: 30, display: 'Blurred' }] },
      { kicker: '02 · ONE LINE', headline: 'One brand line replaces them', withTopic: 'One line replaces the split in {topic}', callout: 'BRAND PROOF', narration: 'One line from the brief replaces the split.', metrics: [{ label: 'Line', value: 95, display: 'One' }, { label: 'Split', value: 10, display: 'Gone' }, { label: 'Brief', value: 90, display: 'Source' }] },
      { kicker: '03 · THE LIBRARY', headline: 'The library holds that line', withTopic: 'The library holds {topic}', callout: '{style}', narration: 'Video Studio and the library read the same words.', metrics: [{ label: 'Library', value: 100, display: 'Same' }, { label: 'Studio', value: 100, display: 'Same' }, { label: 'Drift', value: 10, display: 'None' }] },
      { kicker: '04 · SAME ASK', headline: 'Send the same ask everywhere', withTopic: 'Send {topic} as the same ask', callout: 'ONE ASK', narration: 'Send that ask. Do not write a new one per network.', metrics: [{ label: 'Ask', value: 100, display: 'Same' }, { label: 'Rewrite', value: 10, display: 'No' }, { label: 'Next cut', value: 80, display: 'Open' }] },
    ],
  },
  advertising_paid_social: {
    topic: 'Thumbstop the offer in one line',
    hook: 'Stop the scroll with the offer. Then show the proof.',
    physicalBrief: 'The viewer sees the offer for {topic} slam into the first frame, the proof slide under it, and the ask lock at the bottom, revealing a thumbstop built from the brief.',
    beats: [
      { kicker: '01 · FRAME ONE', headline: 'The offer hits the first frame', withTopic: '{topic} hits the first frame', callout: 'THUMBSTOP', narration: 'Frame one is the offer. No logo sting before it.', metrics: [{ label: 'Frame one', value: 95, display: 'Offer' }, { label: 'Logo sting', value: 10, display: 'Cut' }, { label: 'Scroll', value: 80, display: 'Stop' }] },
      { kicker: '02 · THE PROOF', headline: 'The proof slides in next', withTopic: 'The proof of {topic} slides in next', callout: 'THEN THE PROOF', narration: 'The proof is the line the brief can show. Nothing invented.', metrics: [{ label: 'Proof', value: 90, display: 'Shown' }, { label: 'Invented result', value: 10, display: 'None' }, { label: 'Order', value: 85, display: 'Second' }] },
      { kicker: '03 · THE ASK', headline: 'The ask stays in the safe zone', withTopic: 'The ask for {topic} stays in the safe zone', callout: '{style}', narration: 'The ask sits where the platform button will not cover it.', metrics: [{ label: 'Ask', value: 90, display: 'Safe' }, { label: 'Button cover', value: 10, display: 'Avoided' }, { label: 'Style', value: 70, display: 'Hook' }] },
      { kicker: '04 · LOOP', headline: 'The loop returns to the offer', withTopic: 'The loop returns to {topic}', callout: 'BACK TO FRAME ONE', narration: 'The last frame is the offer again. No goodbye line.', metrics: [{ label: 'Loop', value: 100, display: 'Offer' }, { label: 'Goodbye', value: 10, display: 'Cut' }, { label: 'Next step', value: 80, display: 'One' }] },
    ],
  },
};

const GENRE_TELEMETRY = [
  {
    id: 'cinema_narrative',
    name: 'Cinema / Narrative',
    minAsl: 3.5, maxAsl: 6.0, midAsl: 4.75,
    aRollRatio: 0.80, bRollRatio: 0.20,
    hookWindowSec: 5, target3sHoldPct: 0.80,
    kieAiCapPct: 0.20,
    preferredStockOrder: ['Pexels', 'Unsplash', 'Pixabay', 'Flickr'],
    sensorFps: '24 fps, 180 deg shutter (1/48s)',
    focalLength: '35mm-50mm prime; f/1.4-f/2.0',
    lightingRatio: '4:1 to 8:1 (High contrast moody)',
    colorProfile: 'Soft highlight roll-off, halation, 35mm grain',
    hookArchetype: 'In Media Res / Visual Tension',
    primarySignal: 'Re-watch Velocity & Shares',
    routingNote: 'Cinematic cutaways, atmospheric inserts, motivated transitions; Kie AI up to 20% of non-A-Roll.',
  },
  {
    id: 'documentary_essay',
    name: 'Documentary / Essay',
    minAsl: 2.5, maxAsl: 4.5, midAsl: 3.5,
    aRollRatio: 0.30, bRollRatio: 0.70,
    hookWindowSec: 3, target3sHoldPct: 0.75,
    kieAiCapPct: 0.15,
    preferredStockOrder: ['Unsplash', 'Flickr', 'Pexels', 'Pixabay'],
    sensorFps: '24 fps (A), 60 fps (slow-mo B)',
    focalLength: '24mm (context) & 85mm (interview); f/2.8',
    lightingRatio: '3:1 (Softbox key + negative fill)',
    colorProfile: 'Desaturated midtones, teal/amber, archival vignette',
    hookArchetype: 'Counter-Intuitive Curiosity Gap',
    primarySignal: 'Session Watch Time & Curiosity Escalation',
    routingNote: 'Archival/editorial stills (Unsplash/Flickr) + contextual B-roll (Pexels/Pixabay); Kie AI <=15% of non-A-Roll.',
  },
  {
    id: 'breaking_news',
    name: 'Breaking News',
    minAsl: 1.5, maxAsl: 3.0, midAsl: 2.25,
    aRollRatio: 0.50, bRollRatio: 0.50,
    hookWindowSec: 3, target3sHoldPct: 0.85,
    kieAiCapPct: 0.00,
    preferredStockOrder: ['Pexels', 'Flickr', 'Unsplash', 'Pixabay'],
    sensorFps: '30 fps or 60 fps (hyper-real)',
    focalLength: '24mm-35mm; f/4.0-f/5.6 (deep focus)',
    lightingRatio: '1.5:1 to 2:1 (Flat broadcast)',
    colorProfile: 'Neutral Rec.709, high micro-contrast, crisp',
    hookArchetype: 'Urgency & Scale (First 6 frames)',
    primarySignal: 'Comment Velocity & Shares',
    routingNote: 'Fast factual cutaways, location/topic stills, lower-thirds; 0% AI visual fabrication for non-A-Roll.',
  },
  {
    id: 'product_reviews',
    name: 'Product Reviews',
    minAsl: 2.0, maxAsl: 3.5, midAsl: 2.75,
    aRollRatio: 0.40, bRollRatio: 0.60,
    hookWindowSec: 10, target3sHoldPct: 0.74,
    kieAiCapPct: 0.10,
    preferredStockOrder: ['Pexels', 'Unsplash', 'Pixabay', 'Flickr'],
    sensorFps: '30 fps (A), 120 fps (macro sweeps)',
    focalLength: '50mm (host) & 90mm Macro; f/2.8-f/4.0',
    lightingRatio: '2:1 (Overhead diffused + rim light)',
    colorProfile: 'Accurate skin tones, 5600K neutral, edge speculars',
    hookArchetype: 'The Verdict / Stress-Test',
    primarySignal: 'Search Intent & Watch Duration',
    routingNote: 'Close-up/detail cutaways, use-case context B-roll, comparison cards; Kie AI <=10% for custom callouts.',
  },
  {
    id: 'educational_explainer',
    name: 'Educational / Explainer',
    minAsl: 2.0, maxAsl: 4.0, midAsl: 3.0,
    aRollRatio: 0.35, bRollRatio: 0.65,
    hookWindowSec: 5, target3sHoldPct: 0.72,
    kieAiCapPct: 0.10,
    preferredStockOrder: ['Pixabay', 'Pexels', 'Unsplash', 'Flickr'],
    sensorFps: '30 fps locked tripod + screen capture',
    focalLength: '35mm-50mm; f/2.8-f/4.0',
    lightingRatio: '2:1 to 3:1 (Clean studio key)',
    colorProfile: 'Clean high-contrast UI graphics, subtle vignette',
    hookArchetype: 'Cognitive Simplification Paradox',
    primarySignal: 'Saves (>3%) & APV (55-70%)',
    routingNote: 'Concept diagrams/vectors (Pixabay) + real-world B-roll examples; Kie AI <=10% for hard-to-illustrate concepts.',
  },
  {
    id: 'vlog_lifestyle',
    name: 'Vlog / Lifestyle',
    minAsl: 1.8, maxAsl: 3.2, midAsl: 2.5,
    aRollRatio: 0.65, bRollRatio: 0.35,
    hookWindowSec: 3, target3sHoldPct: 0.77,
    kieAiCapPct: 0.00,
    preferredStockOrder: ['Pexels', 'Unsplash', 'Pixabay', 'Flickr'],
    sensorFps: '30 fps handheld micro-jitter',
    focalLength: '16mm-24mm wide-angle; f/2.8',
    lightingRatio: 'Ambient / Run-and-Gun + mini-LED',
    colorProfile: 'Punchy contrast, vibrant saturation, visible mic',
    hookArchetype: 'Parasocial Pattern Interrupt',
    primarySignal: 'Returning Viewer Rate & DM Sends',
    routingNote: 'Natural, unpolished B-roll & lifestyle cutaways; 0% paid AI needed for standard scenes.',
  },
  {
    id: 'how_to_tutorial',
    name: 'How-To / Tutorial',
    minAsl: 2.5, maxAsl: 5.0, midAsl: 3.75,
    aRollRatio: 0.30, bRollRatio: 0.70,
    hookWindowSec: 4, target3sHoldPct: 0.70,
    kieAiCapPct: 0.00,
    preferredStockOrder: ['Pexels', 'Pixabay', 'Unsplash', 'Flickr'],
    sensorFps: '30 fps (A/screen), 60 fps (hands)',
    focalLength: '24mm-35mm + 50mm-85mm overhead; f/4-f/5.6',
    lightingRatio: 'Overhead diffused panel + kicker',
    colorProfile: 'Bright high-legibility exposure, accurate color',
    hookArchetype: 'Outcome-First Finished Proof (0-4s)',
    primarySignal: 'Save Rate (5.2%+) & Rewind Spikes',
    routingNote: 'Clear step-by-step visual cues, action B-roll, carousel/card markers; 0% paid AI for standard steps.',
  },
  {
    id: 'affiliate_direct_response',
    name: 'Affiliate / Direct-Response',
    minAsl: 1.8, maxAsl: 3.0, midAsl: 2.4,
    aRollRatio: 0.45, bRollRatio: 0.55,
    hookWindowSec: 3, target3sHoldPct: 0.80,
    kieAiCapPct: 0.25,
    preferredStockOrder: ['Pexels', 'Unsplash', 'Pixabay', 'Flickr'],
    sensorFps: '30 fps native phone/mirrorless handheld',
    focalLength: '24mm-28mm POV/selfie; f/2.0-f/2.8',
    lightingRatio: 'Window key light + bounce card',
    colorProfile: 'True-to-life smartphone profile, unpolished authentic',
    hookArchetype: 'Pain-State Agitation -> 3-Second Proof Cycle',
    primarySignal: 'Link CTR (1.6-3.2%) & Native UGC Trust Velocity (-37-47% CPA)',
    routingNote: 'Pain-point/outcome B-roll, proof/benefit cutaways, CTA visual slots; Kie AI <=25% for high-leverage inserts.',
  },
  {
    id: 'marketing_branded',
    name: 'Marketing / Branded',
    minAsl: 2.0, maxAsl: 3.5, midAsl: 2.75,
    aRollRatio: 0.40, bRollRatio: 0.60,
    hookWindowSec: 3, target3sHoldPct: 0.76,
    kieAiCapPct: 0.20,
    preferredStockOrder: ['Unsplash', 'Pexels', 'Pixabay', 'Flickr'],
    sensorFps: '30 fps native NLE clean export',
    focalLength: '35mm-50mm brand framing; f/2.0-f/2.8',
    lightingRatio: '2:1 clean editorial key',
    colorProfile: 'Brand DNA palette-harmonized grade, muted-viewing captions',
    hookArchetype: 'Story-Led Problem & Brand Proof',
    primarySignal: 'DM Sends per Reach & Brand Recall (+86% LP lift)',
    routingNote: 'Brand-aligned editorial imagery & smooth transitions; Kie AI <=20% of non-A-Roll slots.',
  },
  {
    id: 'advertising_paid_social',
    name: 'Advertising / Paid Social',
    minAsl: 1.5, maxAsl: 2.8, midAsl: 2.15,
    aRollRatio: 0.45, bRollRatio: 0.55,
    hookWindowSec: 2, target3sHoldPct: 0.78,
    kieAiCapPct: 0.30,
    preferredStockOrder: ['Pexels', 'Pixabay', 'Unsplash', 'Flickr'],
    sensorFps: '30/60 fps UGC-native + extra 5-10% ad safe-zone margin',
    focalLength: '24mm-35mm handheld UGC',
    lightingRatio: 'High-clarity key + clean product separation',
    colorProfile: 'High thumbstop contrast, extra bottom padding for CTA button',
    hookArchetype: '3-Variant Thumbstop Hook (Visual / Contrarian / Silent Open +18% CTR)',
    primarySignal: '3s Hook Rate (Meta 28%+, TT 33%+, Kill <15%) + Hold + ROAS',
    routingNote: 'Scroll-stopping cutaway/hook visuals, rapid pacing cues, text-safe framing; Kie AI <=30% across variants.',
  },
];

for (const genreRow of GENRE_TELEMETRY) {
  if (GENRE_SAMPLES[genreRow.id]) genreRow.sample = GENRE_SAMPLES[genreRow.id];
}

const NLE_TRACK_STANDARD = {
  video: [
    { track: 'V5', role: 'Adjustment & LUT Layer', rule: 'Global color grade, 35mm grain, vignette cohesion' },
    { track: 'V4', role: 'Motion Graphics & UI', rule: 'Progressive-disclosure charts, step trackers, pitfall boxes, CTA arrows inside safe zone' },
    { track: 'V3', role: 'Kinetic Typography', rule: '1-3 words/cluster power-word captions inside x:120-885, y:288-1248' },
    { track: 'V2', role: 'B-Roll & Pattern Cuts', rule: 'Tier-1 Free Stock / Gated Non-A-Roll proof; <=3s uncut 3rd-party clips; 150-200% tutorial zoom' },
    { track: 'V1', role: 'Primary A-Roll Spine', rule: 'AI_MANAGED_EXCLUDED_FROM_STOCK_ROUTING — host/avatar/dialogue anchor; prune dead air >150ms' },
  ],
  audio: [
    { track: 'A1', role: 'Dialogue / Primary VO', rule: 'Mono, 80Hz HPF, +2-5kHz presence, 3:1-4:1 comp, -14 LUFS integrated, -1 dBTP' },
    { track: 'A2', role: 'Secondary / Guest Audio', rule: 'Matched LUFS to A1; 0.5-1.5s J/L-cut bridges' },
    { track: 'A3', role: 'Diegetic / ASMR Foley', rule: 'Product clicks, snaps, pours boosted +3 to +6 dB in Affiliate/Reviews/How-To' },
    { track: 'A4', role: 'Transition SFX', rule: 'Risers, whooshes, impact hits synced to V2/V4 cuts at -18 to -24 dB' },
    { track: 'A5', role: 'Music Stem: Melody', rule: 'Cleared instrumental stem sidechain-ducked -12 to -18 dB under A1' },
    { track: 'A6', role: 'Music Stem: Percussion', rule: 'Muted during dense exposition; unmuted on B-roll montages' },
  ],
};

const SIXTEEN_COMPONENTS = [
  { id: 'C-01', layer: 'Narrative', name: '0-3s Visual & Verbal Hook', tier: 'Mandatory', threshold: 'Motion <=0.25s + curiosity gap <=12 words', track: 'V1/V3/A1' },
  { id: 'C-02', layer: 'Narrative', name: 'Original Thesis & Angle', tier: 'Mandatory', threshold: 'Unique POV + 3 original insights per upload', track: 'Script' },
  { id: 'C-03', layer: 'Narrative', name: 'Original Scripted Voiceover', tier: 'Mandatory', threshold: '>=60% runtime original human/authorized VO', track: 'A1' },
  { id: 'C-04', layer: 'Narrative', name: 'Open-Loop Retention Arc', tier: 'Recommended', threshold: '15-30s micro-loops + syntactic loop ending', track: 'V1/A1' },
  { id: 'C-05', layer: 'Visual', name: 'Human Presence / A-Roll', tier: 'Conditional', threshold: '>=25-40% on-screen face for remixes/reactions', track: 'V1' },
  { id: 'C-06', layer: 'Visual', name: 'Transformative B-Roll', tier: 'Mandatory', threshold: '>=75-80% original/edited; max <=3s uncut 3rd-party', track: 'V2' },
  { id: 'C-07', layer: 'Visual', name: 'PiP / Reaction Framing', tier: 'Conditional', threshold: 'Creator occupies >=30-50% frame & pauses clip', track: 'V1+V2' },
  { id: 'C-08', layer: 'Visual', name: 'Kinetic Captions & Scaffolds', tier: 'Mandatory', threshold: '1-3 words/cluster inside 9:16 safe zone', track: 'V3' },
  { id: 'C-09', layer: 'Visual', name: 'Information-Driven Interrupts', tier: 'Mandatory', threshold: '10-15 visual/context shifts per minute', track: 'V2-V4' },
  { id: 'C-10', layer: 'Audio', name: 'Vocal Chain & -14 LUFS', tier: 'Mandatory', threshold: '-14 LUFS, -1 dBTP, 80Hz HPF, 3:1 compression', track: 'A1' },
  { id: 'C-11', layer: 'Audio', name: 'Foley & Transition SFX', tier: 'Recommended', threshold: 'Tactile foley +3-6dB; SFX -18 to -24 dB', track: 'A3/A4' },
  { id: 'C-12', layer: 'Audio', name: 'Sidechain-Ducked Music', tier: 'Recommended', threshold: 'Cleared stems ducked -12 to -18 dB under VO', track: 'A5/A6' },
  { id: 'C-13', layer: 'Technical', name: 'Universal Master File Spec', tier: 'Mandatory', threshold: 'MP4 H.264 1080x1920 30/60fps 15-20 Mbps', track: 'Export' },
  { id: 'C-14', layer: 'Technical', name: 'Universal 9:16 Safe Zone', tier: 'Mandatory', threshold: 'x:120-885, y:288-1248 (15% T, 35% B, 12% S)', track: 'V3' },
  { id: 'C-15', layer: 'Technical', name: 'Watermark-Free Export', tier: 'Mandatory', threshold: 'Zero TikTok, Reels, CapCut, or external logos', track: 'Export' },
  { id: 'C-16', layer: 'Provenance', name: 'AI Disclosure & Project Logs', tier: 'Mandatory', threshold: 'Platform AI label ON for realistic AI + raw logs', track: 'Metadata' },
];

/**
 * Length-banded completion targets. Strictest retained values: the engine bands
 * (65 / 52 / 42 / 34 / 26) are higher than the v2 sheet bands (60 / 50 / 40 / 30 / 24).
 * Meta Paid Ads uses its own 18% band.
 */
const COMPLETION_BANDS = Object.freeze([
  { id: 'meta_paid_ads', maxDurationSec: null, targetPct: 18 },
  { id: 'lte_15', maxDurationSec: 15, targetPct: 65 },
  { id: 'lte_30', maxDurationSec: 30, targetPct: 52 },
  { id: 'lte_60', maxDurationSec: 60, targetPct: 42 },
  { id: 'lte_180', maxDurationSec: 180, targetPct: 34 },
  { id: 'gt_180', maxDurationSec: null, targetPct: 26 },
]);

function completionTargetPct(durationSec, platform) {
  const p = String(platform || '').toLowerCase();
  if (/meta/.test(p) && /(paid|ads?)/.test(p)) return 18;
  const d = Math.max(0, Number(durationSec) || 0);
  if (d <= 15) return 65;
  if (d <= 30) return 52;
  if (d <= 60) return 42;
  if (d <= 180) return 34;
  return 26;
}

function findGenre(genreIdOrName) {
  const q = String(genreIdOrName || '').toLowerCase().trim();
  return (
    GENRE_TELEMETRY.find((g) => g.id === q || g.name.toLowerCase() === q) ||
    GENRE_TELEMETRY.find((g) => g.name.toLowerCase().includes(q) || g.id.includes(q.replace(/[^a-z0-9]+/g, '_'))) ||
    GENRE_TELEMETRY[4] // Educational / Explainer default
  );
}

function findPlatform(platformIdOrName) {
  const q = String(platformIdOrName || '').toLowerCase().trim();
  return (
    PLATFORM_POLICIES.find((p) => p.id === q || p.name.toLowerCase().includes(q)) ||
    PLATFORM_POLICIES[1] // YouTube Shorts default
  );
}

/**
 * Deterministic 7-Platform Originality & Universal Pass-Everywhere Evaluator.
 */
function evaluateVideoOriginality(input = {}) {
  const genre = findGenre(input.genre || input.format || 'educational_explainer');
  const primaryPlatform = findPlatform(input.targetPlatform || 'youtube_shorts');

  const durationSec = Math.max(5, Number(input.durationSec ?? 65));
  const aspectRatio = String(input.aspectRatio || '9:16');
  const rawClipPct = Math.min(1, Math.max(0, Number(input.rawClipPct ?? 0.15)));
  const humanFacePct = Math.min(1, Math.max(0, Number(input.humanFacePct ?? 0.45)));
  const voiceoverPct = Math.min(1, Math.max(0, Number(input.voiceoverPct ?? 0.85)));
  const maxUncutClipSec = Math.max(0, Number(input.maxUncutClipSec ?? 3));
  const cutsPerMin = Math.max(1, Number(input.cutsPerMin ?? Math.round(60 / genre.midAsl)));
  const wordsPerMin = Math.max(0, Number(input.wordsPerMin ?? 145));
  const hasForeignWatermark = Boolean(input.hasForeignWatermark);
  const isUnmodifiedAiOnly = Boolean(input.isUnmodifiedAiOnly);
  const isGenericTemplate = Boolean(input.isGenericTemplate);
  const usesRealisticAi = input.usesRealisticAi !== undefined ? Boolean(input.usesRealisticAi) : true;
  const aiDisclosed = input.aiDisclosed !== undefined ? Boolean(input.aiDisclosed) : true;
  const safeZoneCompliant = input.safeZoneCompliant !== undefined ? Boolean(input.safeZoneCompliant) : true;
  const audioLufs = Number(input.audioLufs ?? -14);

  // 1. Primary Platform Originality Score (OS, 0-100, target >= 80)
  const hardGate = (hasForeignWatermark || isUnmodifiedAiOnly || isGenericTemplate || durationSec < primaryPlatform.minDurationSec) ? 0 : 1;
  const hp = Math.min(25, (humanFacePct / Math.max(0.05, primaryPlatform.minHumanFacePct)) * 25);
  const vo = Math.min(25, (voiceoverPct / Math.max(0.05, primaryPlatform.minVoiceoverPct)) * 25);
  const vt = Math.min(25, ((1 - rawClipPct) / Math.max(0.05, 1 - primaryPlatform.maxRawClipPct)) * 25);
  const ve = Math.min(15, (cutsPerMin / 18) * 15);
  const cd = Math.min(10, (wordsPerMin / 120) * 10);
  const originalityScore = Math.round(hardGate * (hp + vo + vt + ve + cd));

  // 2. Universal Pass-Everywhere Score (0-100, target >= 85)
  const universalGate = (hasForeignWatermark || isGenericTemplate) ? 0 : 1;
  const aiLabelOk = (!usesRealisticAi || aiDisclosed) ? 1 : 0;
  const techSpecOk = (safeZoneCompliant && audioLufs >= -16 && audioLufs <= -12) ? 1 : 0;
  const universalScore = Math.round(
    universalGate * (
      Math.min(humanFacePct / 0.40, 1) * 20 +
      Math.min(voiceoverPct / 0.60, 1) * 25 +
      Math.min((1 - rawClipPct) / 0.80, 1) * 25 +
      Math.min(cutsPerMin / 10, 1) * 15 +
      aiLabelOk * 10 +
      techSpecOk * 5
    ),
  );

  // 3. Per-Platform Pass/Fail Breakdown across all 7 platforms
  const platformChecks = PLATFORM_POLICIES.map((p) => {
    const fixes = [];
    if (hasForeignWatermark) fixes.push('Remove foreign TikTok/Reels/CapCut watermark and export clean from NLE.');
    if (isGenericTemplate || isUnmodifiedAiOnly) fixes.push('Add human editorial scripting, original commentary, and bespoke pacing.');
    if (durationSec < p.minDurationSec) fixes.push(`Extend duration from ${durationSec}s to >=${p.minDurationSec}s.`);
    if (durationSec > p.maxDurationSec) fixes.push(`Trim duration from ${durationSec}s to <=${p.maxDurationSec}s.`);
    if (p.id !== 'youtube_long' && p.id !== 'x' && aspectRatio !== '9:16') fixes.push('Export in 9:16 vertical (1080x1920).');
    if (rawClipPct > p.maxRawClipPct) fixes.push(`Reduce raw 3rd-party clips from ${Math.round(rawClipPct * 100)}% to <=${Math.round(p.maxRawClipPct * 100)}%.`);
    if (rawClipPct > 0 && maxUncutClipSec > p.maxUncutClipSec) fixes.push(`Cut continuous 3rd-party clips from ${maxUncutClipSec}s down to <=${p.maxUncutClipSec}s.`);
    if (voiceoverPct < Math.min(0.60, p.minVoiceoverPct)) fixes.push(`Increase original scripted VO to >=${Math.round(p.minVoiceoverPct * 100)}%.`);
    if (rawClipPct > 0.05 && humanFacePct < Math.min(0.30, p.minHumanFacePct)) fixes.push(`Increase creator on-screen presence to >=${Math.round(p.minHumanFacePct * 100)}% when remixing clips.`);
    if (usesRealisticAi && !aiDisclosed) fixes.push('Enable native platform AI disclosure label before publishing.');
    if (p.id === 'snapchat_spotlight' && isUnmodifiedAiOnly) fixes.push('Snapchat Spotlight excludes wholly AI-generated videos from payouts; include human-filmed/voiced footage.');
    if (!safeZoneCompliant && p.optimalRatio === '9:16') fixes.push('Keep captions & focal subjects inside Universal 9:16 Safe Zone (x:120-885, y:288-1248).');

    return {
      platformId: p.id,
      platform: p.name,
      pass: fixes.length === 0,
      blockingRule: p.blockingRule,
      requiredFixes: fixes,
      primarySignal: p.primarySignal,
    };
  });

  const platformsPassed = platformChecks.filter((c) => c.pass).length;
  const estTotalCuts = Math.max(4, Math.round(durationSec / genre.midAsl));
  const aRollSec = Number((durationSec * genre.aRollRatio).toFixed(1));
  const bRollSec = Number((durationSec * genre.bRollRatio).toFixed(1));

  // Length-banded completion target (-4.71pp per 2x length)
  const expectedCompletionPct = completionTargetPct(durationSec, input.completionPlatform || input.platform);

  let verdict = 'NEEDS_REVISION';
  if (hardGate === 0) verdict = 'FAIL_HARD_COMPLIANCE_GATE';
  else if (originalityScore >= 80 && universalScore >= 85 && platformsPassed >= 6) verdict = 'ORIGINAL_TRANSFORMATIVE_PASS_EVERYWHERE';
  else if (originalityScore >= 80) verdict = 'ORIGINAL_TRANSFORMATIVE_MONETIZABLE';

  return {
    verdict,
    originalityScore,
    universalScore,
    platformsPassed,
    totalPlatforms: PLATFORM_POLICIES.length,
    hardGatePass: hardGate === 1,
    breakdown: {
      humanPresencePts: Number(hp.toFixed(1)),
      voiceoverPts: Number(vo.toFixed(1)),
      visualTransformationPts: Number(vt.toFixed(1)),
      visualEntropyPts: Number(ve.toFixed(1)),
      commentaryDensityPts: Number(cd.toFixed(1)),
    },
    pacingPlan: {
      genre: genre.name,
      genreId: genre.id,
      durationSec,
      estTotalCuts,
      aRollSec,
      bRollSec,
      targetAslSec: genre.midAsl,
      maxHookWindowSec: genre.hookWindowSec,
      target3sHoldPct: Math.round(genre.target3sHoldPct * 100),
      expectedCompletionPct,
      kieAiMaxNonARollPct: Math.round(genre.kieAiCapPct * 100),
    },
    platformChecks,
    universalSafeZone: UNIVERSAL_SAFE_ZONE_9_16,
    nleTrackStandard: NLE_TRACK_STANDARD,
  };
}

/**
 * 5 Post-Publish Retention Curve Diagnostics + 2026 Paid Social Kill Rules.
 */
function diagnoseRetentionCurve(metrics = {}) {
  const diagnostics = [];
  const hold3s = Number(metrics.hold3sPct ?? 75);
  const drop15s = Number(metrics.drop0to15sPct ?? 20);
  const midRollBleed = Boolean(metrics.sawtoothMidRoll);
  const rewindSpikeSec = metrics.rewindSpikeSec != null ? Number(metrics.rewindSpikeSec) : null;
  const final10Drop = Number(metrics.final10sDropPct ?? 10);
  const isPaidAd = Boolean(metrics.isPaidAd);
  const platform = String(metrics.platform || 'meta').toLowerCase();

  if (hold3s < 65) {
    diagnostics.push({
      anomaly: 'The Cliff Drop (>35% loss in 0:00-0:03)',
      severity: 'Critical',
      cause: 'Hook mismatch with title/thumbnail or static first 12 frames.',
      fix: 'Cut all throat-clearing; insert motion/pattern interrupt within 0.25s + <=4-word visual anchor.',
      targetLift: '+15% to +25% 3-Sec Hold Rate',
    });
  }
  if (drop15s > 28) {
    diagnostics.push({
      anomaly: 'The Context Slump (0:03-0:15)',
      severity: 'High',
      cause: 'Premature backstory or channel intro ("Hey guys...") before showing stakes.',
      fix: 'Apply In Media Res: move backstory to mid-roll and place highest-stakes visual proof at 0:05.',
      targetLift: 'Flattens early abandonment curve',
    });
  }
  if (midRollBleed) {
    diagnostics.push({
      anomaly: 'The Sawtooth Bleed (Mid-Roll 15%-75%)',
      severity: 'Moderate',
      cause: 'Uniform Average Shot Length (ASL) lulls viewers into scrolling.',
      fix: 'Use asymmetrical pacing: follow three 1.5s rapid proof cuts with a 5s anchor + music drop and nested 20s But/Therefore micro-loop.',
      targetLift: 'Stabilizes mid-roll APV plateau',
    });
  }
  if (rewindSpikeSec !== null && !Number.isNaN(rewindSpikeSec)) {
    diagnostics.push({
      anomaly: `The Valley Dip + Spike (Rewind Cluster @ ${rewindSpikeSec}s)`,
      severity: 'Positive Signal',
      cause: 'Viewers re-watched a dense graphic, chart, or fast step.',
      fix: `Isolate ${Math.max(0, rewindSpikeSec - 4)}s-${rewindSpikeSec + 12}s into a standalone 9:16 Short/Reel or add 150% cursor/UI zoom.`,
      targetLift: 'Pushes total watch time >100% APV',
    });
  }
  if (final10Drop > 20) {
    diagnostics.push({
      anomaly: 'The Terminal Plunge (Final 10%)',
      severity: 'High',
      cause: 'Verbal sign-off cues ("In conclusion...", "Thanks for watching") trigger instant swipe-away.',
      fix: 'Delete outro completely; bridge final spoken syllable directly back to 0:00 opening word for a seamless loop.',
      targetLift: 'Eliminates end-screen drop penalty',
    });
  }
  if (isPaidAd && platform.includes('meta') && hold3s < 15) {
    diagnostics.push({
      anomaly: '2026 Paid Social Kill Threshold Triggered (Meta <15% Hook)',
      severity: 'Critical',
      cause: 'Paid Meta creative below 15% 3-second Hook Rate rarely recovers via minor edits.',
      fix: 'KILL creative rather than recutting; ship 3 fresh 2-second thumbstop hooks (including 1 silent-opening visual hook for +18% CTR / -8% CPM).',
      targetLift: 'Targets 28% median / 45% top-10% Meta Hook Rate',
    });
  }

  return {
    ok: true,
    healthy: diagnostics.filter((d) => d.severity !== 'Positive Signal').length === 0,
    diagnostics,
  };
}

module.exports = {
  UNIVERSAL_SAFE_ZONE_9_16,
  PLATFORM_POLICIES,
  GENRE_TELEMETRY,
  GENRE_SAMPLES,
  NLE_TRACK_STANDARD,
  SIXTEEN_COMPONENTS,
  findGenre,
  findPlatform,
  evaluateVideoOriginality,
  diagnoseRetentionCurve,
  COMPLETION_BANDS,
  completionTargetPct,
};
