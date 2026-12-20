# Manual tests: Character Create pose and expression references

Each reference cell is checked by generating an image with it and comparing the result with the cell.

| Checklist | Cells |
| --- | --- |
| [Female poses](female-poses.md) | 75 |
| [Female expressions](female-expressions.md) | 45 |
| [Male poses](male-poses.md) | 75 |
| [Male expressions](male-expressions.md) | 45 |

A cell passes when the result follows it and the person, proportions and outfit stay right. When a cell fails, note its id (for example `playful-07`) and what is wrong. The fix usually goes in its words in `scripts/character-ref-sets.mjs`. Then run `node scripts/slice-character-sheets.mjs --words` to update `refs.json`, and test the cell again.
