# Demo Credentials

Created by `api/src/seedAll.ts` (`npm run db:seed`). That is the only seed
script wired to anything — see "Superseded scripts" below.

> ⚠ **This repository is public.** The passwords below are the *defaults
> compiled into the seed script*, so they are public too. Before deploying
> anywhere reachable, set `SEED_ADMIN_PASSWORD`, `SEED_TEACHER_PASSWORD` and
> `SEED_STUDENT_PASSWORD` in the Render dashboard so the deployed accounts
> never use these values.

| Role | Username | Default password | Signs in to |
|---|---|---|---|
| `admin` | `head_faculty` | `Admin@2026` | Web portal → `/admin` |
| `teacher` | `demo_teacher` | `Teacher@2026` | Web portal → `/faculty` |
| `student` | `demo_student` | `Student@2026` | **Flutter PWA only** |

**`demo_student` cannot sign in to the web portal.** No portal route lists
`student` in its allowed roles (`web/src/App.tsx`), so it renders
"Unauthorized". Students belong on the PWA — that is by design.

Change a password after login via `POST /api/auth/change-password`, or from
the portal's change-password modal.

## How roles are derived

`routes/auth.ts` resolves the role at login:

- `users.user_type = 'staff'` → joins `staff.staff_role` (so `head_faculty`
  becomes `admin`). This is why an admin is **not** `user_type: 'admin'` —
  that value is not in the `user_type` enum at all.
- `users.user_type = 'student'` → `student`, or `student_mentor` if the user
  leads a faculty advisor group.
- `users.user_type = 'teacher'` → `teacher`.

No `developer` account is seeded, so `/developer` and the DB viewer are
unreachable. To get one, change `head_faculty`'s `staff.staff_role` to
`developer` — note that swaps access rather than adding it, since `/admin`
then becomes unreachable.

## Superseded scripts

- `api/src/seedAdmins.ts` — **dead.** Writes `user_type: 'admin'`, which
  violates the `user_type` enum `["student","teacher","guest","staff"]` and
  fails at insert. It also seeds `debansu_dev`/`sarthak_dev`, which this file
  previously documented but nothing ever created.
- `api/scripts/seed_admin.ts` — works, but seeds only the admin.

Both are unreferenced. Delete them once the accounts above are confirmed.
