#!/usr/bin/env bash
# Creates the slate-notes data layout (SPEC §4.1) in the given directory.
# Usage: scripts/seed-notes-repo.sh /path/to/slate-notes
# Never overwrites an existing file.
set -euo pipefail
dir="${1:?usage: seed-notes-repo.sh <dir>}"
mkdir -p "$dir"/{.slate,signal,business,school,tasks,notes,inbox}

put() { # put <relative path>  (content on stdin)
  local f="$dir/$1"
  if [[ -e "$f" ]]; then echo "skip  $1 (exists)"; cat >/dev/null; return; fi
  cat >"$f"; echo "write $1"
}

put .slate/config.yml <<'EOF'
schema: 1
time_zone: Asia/Karachi
voice_language: en-ur
signal:
  day_start: "05:00"
  day_end: "23:30"
  quiet_hours: ["00:30", "05:00"]
  gate_unset_nag_every_min: 10
  ladder:
    - { until: "13:00", every_min: 90, level: 1 }
    - { until: "18:00", every_min: 45, level: 2 }
    - { until: "23:30", every_min: 20, level: 3 }
grades:
  - { min: 86, letter: A, points: 4.00 }
  - { min: 82, letter: A-, points: 3.67 }
  - { min: 78, letter: B+, points: 3.33 }
  - { min: 74, letter: B, points: 3.00 }
  - { min: 70, letter: B-, points: 2.67 }
  - { min: 66, letter: C+, points: 2.33 }
  - { min: 62, letter: C, points: 2.00 }
  - { min: 58, letter: C-, points: 1.67 }
  - { min: 54, letter: D+, points: 1.33 }
  - { min: 50, letter: D, points: 1.00 }
  - { min: 0, letter: F, points: 0.00 }
EOF

put .slate/theme.json <<'EOF'
{
  "source": "paper",
  "paper": "#E9E7E1",
  "ink": "#141414",
  "ink2": "#4D4C49",
  "ink3": "#9A9893",
  "signal": "#B3261E"
}
EOF

put business/clients.md <<'EOF'
---
type: list
title: Clients
columns:
  - { key: name, label: Name, type: text, width: 220, pinned: true }
  - { key: company, label: Company, type: text }
  - { key: stage, label: Stage, type: select, options: [Lead, Talking, Proposal, Active, Paused, Done] }
  - { key: value, label: Value, type: currency, currency: PKR }
  - { key: next, label: Next step, type: text }
  - { key: due, label: Due, type: date }
  - { key: phone, label: Phone, type: phone }
  - { key: email, label: Email, type: email }
views:
  - { name: Active, filter: "stage in [Proposal, Active]", sort: "due asc" }
  - { name: Follow-up, filter: "due <= today+3", sort: "due asc" }
---
| id | name | company | stage | value | next | due | phone | email |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
EOF

put business/engagements.md <<'EOF'
---
type: list
title: Engagements
columns:
  - { key: title, label: Title, type: text, width: 240, pinned: true }
  - { key: client, label: Client, type: relation, list: business/clients.md }
  - { key: type, label: Type, type: select, options: [Project, Retainer, Deal] }
  - { key: stage, label: Stage, type: select, options: [Lead, Talking, Proposal, Active, Paused, Done] }
  - { key: value, label: Value, type: currency, currency: PKR }
  - { key: start, label: Start, type: date }
  - { key: due, label: Due, type: date }
  - { key: status, label: Status, type: select, options: [Todo, Doing, Blocked, Done] }
  - { key: notes, label: Notes, type: text }
views:
  - { name: Open, filter: "status != Done", sort: "due asc" }
---
| id | title | client | type | stage | value | start | due | status | notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
EOF

put school/courses.md <<'EOF'
---
type: list
title: Courses
columns:
  - { key: code, label: Code, type: text, width: 120, pinned: true }
  - { key: title, label: Title, type: text }
  - { key: instructor, label: Instructor, type: text }
  - { key: credits, label: Credits, type: number }
  - { key: section, label: Section, type: text }
  - { key: schedule, label: Schedule, type: text }
  - { key: room, label: Room, type: text }
---
| id | code | title | instructor | credits | section | schedule | room |
| --- | --- | --- | --- | --- | --- | --- | --- |
EOF

put school/deadlines.md <<'EOF'
---
type: list
title: Deadlines
columns:
  - { key: title, label: Title, type: text, width: 240, pinned: true }
  - { key: course, label: Course, type: relation, list: school/courses.md }
  - { key: type, label: Type, type: select, options: [Assignment, Quiz, Lab, Mid, Final, Project, Presentation] }
  - { key: due, label: Due, type: datetime }
  - { key: weight, label: Weight %, type: number }
  - { key: status, label: Status, type: select, options: [Todo, Doing, Submitted, Graded] }
  - { key: score, label: Score, type: number }
  - { key: out_of, label: Out of, type: number }
views:
  - { name: Upcoming, filter: "status in [Todo, Doing]", sort: "due asc" }
---
| id | title | course | type | due | weight | status | score | out_of |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
EOF

put tasks/tasks.md <<'EOF'
---
type: list
title: Tasks
columns:
  - { key: title, label: Title, type: text, width: 280, pinned: true }
  - { key: area, label: Area, type: select, options: [Business, School, Life] }
  - { key: due, label: Due, type: datetime }
  - { key: priority, label: Priority, type: select, options: [P1, P2, P3] }
  - { key: status, label: Status, type: select, options: [Todo, Doing, Done] }
  - { key: notes, label: Notes, type: text }
views:
  - { name: Open, filter: "status != Done", sort: "due asc" }
---
| id | title | area | due | priority | status | notes |
| --- | --- | --- | --- | --- | --- | --- |
EOF

put notes/welcome.md <<'EOF'
---
title: Welcome
---
# Welcome to Slate

Everything here is a plain Markdown file in your private `slate-notes` repo.
If the app ever disappears, your data is still right here.

- **TODAY**: three SIGNAL items, every day.
- **BUSINESS**: clients and engagements.
- **SCHOOL**: courses and deadlines.
- **TASKS**: everything else.
- **NOTES**: this folder.
EOF

touch "$dir/signal/.gitkeep" "$dir/inbox/.gitkeep"
echo "seeded $dir"
