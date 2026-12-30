# Primary A-Roll Strict Rule

A-roll is real generated video of the hero subject.

## Order
1. Pre-generated keyframes when supplied.
2. Primary studio video engine (text-to-video).
3. Backup studio video engine (text-to-video, polled until done).
4. Image-to-video from a generated still.
5. Relevant stock video or a reused generated clip when generation fails or the budget is spent.
6. Local motion fallback from a still, using zoompan without -loop 1.

Each scene prompt combines the topic, the scene sentence and the genre style, asks for one continuous shot with no text in frame, and leaves room for captions. Clips are generated in parallel within a limit, cached by prompt, and trimmed, scaled and fps-normalized to the timeline. Real video gets only light camera motion.

Generation is capped per video and by a monthly budget. Every fallback is logged with its reason, and the render reports the provider and relevance score for each scene.

B-roll queries stay literal and filmable. Keys come only from environment or Settings. Missing keys fall through to the next engine; they never hard-fail planning.
