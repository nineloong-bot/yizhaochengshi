# First-time visitor usability results

## Current result

**Release gate: NOT RUN / PENDING.** No visitor sessions, completion times, help observations, gesture-error counts, unread text findings or recalled cultural points were available during this implementation. Automated browser tests are not visitor usability evidence.

The acceptance threshold is at least 80% of 5–10 first-time visitors completing unaided in 2–3 minutes. Both conditions must be reported separately: unaided completion rate and completion-time distribution.

## Test protocol

1. Recruit 5–10 people who have not seen or used the project. Use participant codes only; do not collect names, phone numbers or other unnecessary personal data.
2. Give each participant only the deployed QR code. Do not explain the controls or cultural content before the attempt.
3. Start timing when the QR target begins loading and stop when the result page appears.
4. Observers must not intervene unless the participant explicitly requests help or cannot continue. Record the exact point and help given.
5. Count observable gesture errors (for example, carving outside the target, unintended camera motion, pinch counted as carving, or repeated attempts on an unclear control).
6. After completion, ask which text was hard to read and, without prompting, what they recall about 曲阳石雕, 汉白玉, 石狮 and the five-step experience.
7. Record environment/device details in `device-matrix.md` when a session also qualifies as a compatibility observation.

## Session record

Enter observed values only. Add or remove rows to match the final sample size (5–10).

| Participant code | Device/browser | Completed? | Time (mm:ss) | Staff help? Exact help | Gesture errors/count | Unread or unclear text | Unprompted cultural recall | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P01 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending |
| P02 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending |
| P03 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending |
| P04 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending |
| P05 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending |

## Final calculation and decision

- Sessions run: Pending (must be 5–10)
- Completed unaided: Pending
- Unaided completion rate: Pending (pass threshold: ≥80%)
- Completed in 2–3 minutes: Pending
- Blocking issues and remediation: Pending
- Retest cohort/date if needed: Pending
- Decision: **PENDING**

If the threshold fails or a participant encounters a blocking issue, document the observed cause, implement the smallest verified correction, rerun `npm run test:run && npm run build && npm run check:budgets && npm run test:e2e`, and test again with first-time visitors.
