# How XPNS features fit together

Every bill change goes through **one pipeline**, so a new feature hears about every change and
never has to be wired up screen by screen. Read this before adding a feature.

```
employee uploads a bill
  └─ receipts: file saved, fingerprint (sha256), fake-bill metadata read  (services/authenticity.js)
employee creates / submits / edits / deletes; founder approves / sends back / rejects / reopens / pays
  └─ routes/expenses.js  →  tell(kind, ids, actor)  →  services/changes.js  publishChange()
        1. live sync       every open screen allowed to see the bill reloads it    (services/live.js)
        2. notifications   the person who must act is told, kept for the bell      (notifications table)
        3. push            the same note on their phone/desktop while XPNS is closed (services/push.js)
```

## Who is told what

| Change | Live reload | Notification (bell + push) |
| --- | --- | --- |
| Bill submitted / sent again | owner + every founder | every founder: who, shop, amount, bill check, fake-bill risk, duplicate |
| Approved | owner + founders | owner: "Bill approved" |
| Sent back / rejected | owner + founders | owner, with the founder's reason |
| Approved bill reopened | owner + founders | owner, with the reason |
| Paid | owner + founders | owner: "Bill paid" |
| Draft created / edited / deleted | owner only | nobody |

Nobody is notified about their own action.

## What every bill carries (`services/expense-view.js` → `toOut`)

- `bill_check`: does the amount and date typed match what the bill says.
- `possible_duplicate_of`: the same bill claimed before.
- `receipt_fingerprint`: proves the file has not changed since upload.
- `bill_authenticity`: fake-bill risk % and reasons. **Founder only**: `app.js` strips it from
  every answer an employee gets, so nobody can tune a fake until it passes.

These are used, together, by: the Approvals list (one-click Approve only when the bill matches,
risk is low and it is not a duplicate), the bill page, the approve dialog, the founder's
notification text, and the founder's Excel and PDF downloads.

## Adding a feature: the checklist

1. A new bill action? Call `tell(kind, ids, user)` after it is saved. Live sync follows by itself.
   If someone should be told, add the kind to `notesFor` in `services/changes.js`.
2. A new fact about a bill? Add it in `toOut`, then decide: does the founder's notification need
   it, does the one-click Approve rule need it, do the downloads (`proof-pack.js`) need it?
   If employees must not see it, strip it in the `withoutRisk` wrapper in `app.js`.
3. Extend the whole-flow test, `test/live.test.js` → "all features together". It walks one bill
   through every feature; if it fails, a feature stopped working with the others.
