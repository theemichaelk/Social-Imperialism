# SOP: Triage a Retention Curve

1. Collect 3s hold, drop by 15s, mid-roll shape, rewind spikes and the final 10% drop.
2. Run `si video triage --hold3s <pct> --drop15 <pct> [--sawtooth] [--rewind <sec>] [--final-drop <pct>] [--paid]`.
3. Apply the listed fix in a recut draft. A paid Meta creative under 15% hook rate is replaced, not recut.
4. Benchmarks guide diagnosis only; nothing is deleted automatically.
5. Approve the recut in the Approval Queue.
