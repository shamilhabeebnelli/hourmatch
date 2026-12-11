# hourmatch

Find the hours when everyone can meet, across time zones. One command, no
account, no API key, no internet.

```
$ hourmatch --people Asia/Kolkata,Europe/London,America/New_York --start 7 --end 20
hourmatch 1.0.0 - Kolkata, London, New York
working hours 7:00-20:00 local, 30 minute slots

2026-12-11  12:00-14:30 UTC  (2h 30m)
  Kolkata            17:30-20:00
  London             12:00-14:30
  New York           07:00-09:30

best: 2026-12-11, 2h 30m together.
```

Most scheduling tools want your calendar, your email and a login. Most
timezone converters make you do the arithmetic in your head for each city.
This does the one thing in between: given a list of zones, it prints the
windows when every person is inside their own working hours, on the same
clock, with the offset for each person spelled out.

## Use

```sh
node index.js --people Asia/Kolkata,Europe/London
```

Flags:

| flag | meaning |
| --- | --- |
| `--people` | comma separated IANA zones, e.g. `Asia/Kolkata,Europe/London` (required) |
| `--from` | first day to check, `YYYY-MM-DD` (default: today in the first zone) |
| `--days` | how many days ahead to check (default 5) |
| `--start` | working day starts at this local hour (default 9) |
| `--end` | working day ends at this local hour (default 18) |
| `--slot` | minutes per slot (default 30) |
| `--weekend` | include Saturday and Sunday |
| `--json` | machine readable output |
| `--help` | usage |

Install globally if you like: `npm link` in the checkout gives you an
`hourmatch` command.

## How it works

`Intl.DateTimeFormat` is the only timezone database involved, so daylight
saving, half hour offsets (Kolkata, Adelaide), 45 minute offsets (Kathmandu)
and southern hemisphere DST all come from the runtime's own tzdata. The tool
walks the chosen days in UTC in `--slot` steps, asks every zone what its local
clock reads at that instant, and keeps the slots where all of them are inside
their working day. Consecutive kept slots are merged into windows.

No dependencies. Node 18 or newer.

## JSON

```json
[
  {
    "date": "2026-12-11",
    "from_utc": "2026-12-11T09:00:00.000Z",
    "to_utc": "2026-12-11T12:30:00.000Z",
    "minutes": 210,
    "local": [
      { "zone": "Asia/Kolkata", "from": "14:30", "to": "18:00" },
      { "zone": "Europe/London", "from": "09:00", "to": "12:30" }
    ]
  }
]
```

## Tests

```sh
node --test
```

## License

GPL-3.0-or-later. See `COPYING` and `COPYING.lesser`.

Copyright (C) 2026 Shamil Habeeb Nelli
