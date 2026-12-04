# Plan Lekcji

Self-hosted school timetable (plan lekcji) for umbrelOS. Track each child's
schedule, see at a glance which lesson is happening **right now**, when the
breaks are, and when each child finishes school — including extra activities
like after-school football.

## Features

- **Live "now" bar** pinned to the top: current time, current day, and a
  per-child status chip (current lesson, break, finished, free day).
- **Today view** — a timeline per child with the current lesson highlighted,
  elapsed-time progress, rooms/teachers, and auto-detected breaks.
- **"Who finishes when"** summary sorted by end time, with countdowns.
- **Week view** — the whole week at a glance.
- **Generic JSON import** — add plans one by one by importing JSON files
  (upload or paste), one plan or many at once. Export everything as a backup.
- **Extra activities** — after-school football, swimming, music… as a separate
  colour-coded type.
- **Days off / holidays** — a built-in calendar lets you mark any date as a day
  off; the "now" bar then shows "dzień wolny" and the day is skipped.
- All data is stored on your device under `/data` (no external services).

## JSON format

Each plan is one object with a `name` and a `schedule`. `schedule` maps a day
of the week to a list of entries. Day names and entry fields are lenient —
Polish or English names both work.

```json
{
  "name": "Janek",
  "color": "#4f8cff",
  "avatar": "👦",
  "schedule": {
    "Monday": [
      { "start": "08:00", "end": "08:45", "title": "Matematyka", "type": "lesson", "room": "12" },
      { "start": "08:50", "end": "09:35", "title": "Język polski", "type": "lesson", "room": "7" },
      { "start": "15:00", "end": "16:30", "title": "Piłka nożna", "type": "activity", "room": "boisko" }
    ],
    "Tuesday": []
  }
}
```

To import several kids at once, wrap them in an array `[ {…}, {…} ]`.

The in-app import dialog shows a **copyable** example of this exact format
(with a "Kopiuj" button), so you can paste it and just replace the values.

## Days off

Open the **Kalendarz** tab and click any date to mark it as a day off
(holiday, school closure, …). Days off are family-wide and stored separately
in `/data/config.json`. When today is marked, every child's status shows
"dzień wolny" and the daily timeline is hidden.

### Entry fields

| Field      | Required | Notes                                                        |
|------------|----------|--------------------------------------------------------------|
| `start`    | yes      | `"HH:MM"` (also accepts `HH.MM`)                              |
| `end`      | yes      | `"HH:MM"`, must be after `start`                              |
| `title`    | no*      | subject / activity name (aliases: `subject`, `name`)          |
| `type`     | no       | `lesson` (default), `break`, `activity`, `other`              |
| `room`     | no       | aliases: `location`, `sala`                                   |
| `teacher`  | no       | alias: `nauczyciel`                                           |
| `color`    | no       | per-entry accent colour                                       |
| `note`     | no       | free text                                                     |

Day keys accepted: `Monday`/`Poniedziałek`/`pon`/`mon`, `Tuesday`/`Wtorek`,
… and so on. Gaps between consecutive entries are shown automatically as
"Przerwa" (break).

## Development

```bash
cd app
npm install
DATA_DIR=./data PORT=4100 node server.js
# open http://localhost:4100
```

## Build (multi-arch)

```bash
docker buildx build --platform linux/amd64,linux/arm64 \
  -t ghcr.io/gk-ghub/grzegorz-plan-lekcji:latest \
  -t ghcr.io/gk-ghub/grzegorz-plan-lekcji:1.0.0 \
  --push app
```
