# Primary A-Roll Strict Rule

A-roll is studio-managed motion of the hero subject.

## Order
1. Pre-generated keyframes when supplied.
2. Primary studio video engine.
3. Backup studio video engine.
4. Local motion fallback from a still, using zoompan without -loop 1.

B-roll queries stay literal and filmable. Keys come only from environment or Settings. Missing keys fall through; they never hard-fail planning.
