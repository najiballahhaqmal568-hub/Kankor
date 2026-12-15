# Solution coverage · core v19

2026-12-14 · Baseline bank v11 at `5d89d2f`. See [STATE.md](STATE.md) for batch checks.

## Read the counts

The unit is a distinct question ID. Two variants with the same mathematical answer still have separate records. Count only the core JSON and the packs in the public manifest. The source History pack, factory reports, pending submissions and sample pages are not additional installed questions. All 458 enabled records have the general explanation, the correct option reason and the three wrong-option reasons. That checks presence only.

| Content | Enabled | v11 numerical | v19 numerical | New verbal steps | Existing explanation read aloud | Held upgrades |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Core math | 64 | 4 | 39 | 25 | 0 | 0 |
| Core physics | 15 | 4 | 10 | 5 | 0 | 0 |
| Core chemistry | 23 | 1 | 8 | 12 | 0 | 3 |
| Core biology | 13 | 0 | 0 | 11 | 0 | 2 |
| **Core** | **115** | **9** | **57** | **53** | **0** | **5** |
| Newton v3 | 15 | 15 | 15 | 0 | 0 | 0 |
| Thin lenses v3 | 16 | 16 | 16 | 0 | 0 | 0 |
| History v9 | 312 | 0 | 0 | 0 | 312 | 0 |
| **All packs installed** | **458** | **40** | **88** | **53** | **312** | **5** |

The 459th record, `rahnamoon-1405-r1-q21`, remains disabled. All question bodies are Dari. Dari and Pashto interface labels follow the app setting. Speech follows the question language and requires a compatible local voice. No audio is generated online. History plays its existing explanation. Its questions have no new authored calculation or reasoning chain.

## Reproducible checks

- Run `node scripts/quality/solution-coverage.mjs` for counts or append `--csv` for a per-ID inventory. This checks public pack hashes and sizes, duplicate IDs, feedback, solution structure and holds. It does not certify the science.
- Run `npm run quality:audit` for the separate source and receipt checks. The existing audit keeps 115 core and 312 History questions in legacy review. At v19 it flags 18 core records for matching stems and 86 History records for attribution differences. Preserve them for reconciliation. All 31 published physics questions passed the pilot checks.
- Run `npm run test`, `npm run build` and `npm run test:e2e`. Windows Chrome supports native PNG sharing. For the download-fallback test, use a separate Chrome session with Web Share disabled. The full mobile suite used this setting. Simulated voices test activation and cancellation. Confirm pronunciation with a real local voice on Android.
- In a temporary Chrome profile, install History on v11, answer q65 incorrectly and leave the draft open. Switch the preview on the same origin to v14, wait for the service worker's controller change, reload, go offline and resume. Check the existing answer and both explanations, the force calculation, review schedule and installed History pack. An old open tab can continue running v11 until reload.

## Evidence and review

The calculation tests check results, selected intermediate expressions and cross-checks. The v12 comparisons checked actual stems and options including the different unit spacing in q57. The v13 work accounts for the reversed comparison in q8, the population convention in q34, and the arithmetic continuation in r1-q16. The new verbal field is separate from the numeric validator. Every pilot receipt remains in place.

An independent Gemini response covered the original stems of q61 and q64. Separate blind solves of the revised questions agreed with the selected answers. The Gemini response does not cover the rewritten explanations. No teacher sign-off or new textbook quotation is claimed. The source batch retains the original wording and keys. Learner-facing versions are marked as adaptations.

- q61 keeps the second option. The original wording allowed different object positions. The new stem places the object beyond the near focus of a converging lens. With positive lengths the order is object, focus, optical centre, giving `p = x + f`. The example values 5 cm and 10 cm are illustrative. The drawing supports this geometric deduction. It does not label x or print that equation.
- q64 changes the second option to the first as the correct answer. The [north-seeking end of the magnet](https://openstax.org/books/college-physics/pages/22-1-magnets) is its N pole. [Magnetic declination](https://www.ncei.noaa.gov/products/magnetic-declination) explains why the direction is approximate. The activity on printed page 202 has inconsistent labels and was excluded. Saved grades remain intact. When current feedback differs from the recorded grade, the report explains the change.

Physics formula checks used the hash-matched local books in the source catalog. The following pairs are printed page / PDF page, verified visually. They support the principle used, without authenticating the original examination booklet.

| Question | Source ID | Printed / PDF | Check |
| --- | --- | --- | --- |
| q57 | moe-physics-11 | 152 / 161 | Momentum and SI units |
| q58 | moe-physics-10 | 60 / 69 | Image size from the ratio of distances |
| q63 | moe-physics-12 | 13 / 22 | Angular frequency and mass–spring frequency. Use the stated spring model, not a pendulum on a string |
| q65 | moe-physics-11 | 23 / 32 | Moment from the perpendicular force component |
| q66 | moe-physics-11 | 68 / 77 | Speed from rest under constant gravity |
| q61 | moe-physics-10 | 104 / 113 | Figure 5-10 shows the focus between the object and optical centre |
| q64 | moe-physics-10 | 198 / 207 | Free rotation and naming relative to Earth's magnetic poles. The page does not state the geographic direction explicitly |

Additional background checks used [OpenStax on magnetic poles](https://openstax.org/books/college-physics/pages/22-1-magnets), [NHGRI on the rediscovery of Mendel's work](https://www.genome.gov/25520238/online-education-kit-1900-rediscovery-of-mendels-work), [OpenStax on glycolysis](https://openstax.org/books/anatomy-and-physiology/pages/24-2-carbohydrate-metabolism) and [OpenStax on pituitary hormone release](https://openstax.org/books/anatomy-and-physiology-2e/pages/17-3-the-pituitary-gland-and-hypothalamus). These checks confer no Afghan textbook attribution.

## Chemistry corrections in v16

The two q49 source keys selected Fe. A blind solve of both originals gave S. In pyrite the [disulfide group carries a total charge of −2](https://pubs.usgs.gov/wsp/1459c/report.pdf#page=14), giving each sulfur an oxidation number of −1. In the formal equation FeS₂ + 2HCl → FeCl₂ + S + H₂S, Fe stays at +2. One sulfur gains an electron in the oxidation-number accounting and the other loses one. The reduced sulfur is the one in H₂S. Both adapted questions therefore select the third option.

The stems explicitly make this a hypothetical exercise because [pyrite resists dissolution in hydrochloric acid](https://pubs.usgs.gov/bul/1170/report.pdf#page=56). The original sources remain unchanged. No Afghan chemistry textbook page, quotation or Gemini verdict is claimed for these items.

## Dietary classification in v17

The key-blind Gemini response for the original q50 gave no single answer. It identified two conventions and had no textbook page or quotation. That response covers only the original chemistry item. An independent source check covered both versions.

The [Ministry of Education Grade 10 Biology text](https://moe.gov.af/sites/default/files/2020-03/G10-Dr-Biology.pdf#page=30) on printed page 23 (PDF page 30, section پروتین) groups amino acids by whether the body can make them or needs to obtain them from food. Both adapted stems now name that section. The third option gives its two groups. Neither item needs the old unsupported 5/15 split. [MedlinePlus](https://medlineplus.gov/ency/article/002222.htm) counts conditional amino acids separately. This explains the three-group distractor without treating that convention as a textbook claim.

## Alkane phase in v18

The independent Gemini response for original q51 selected solid under stated assumptions but supplied no textbook page or quotation. Neither original stem specified temperature, pressure or branching. Both adaptations focus on the first straight-chain alkane above 16 carbons at equilibrium. The [NIST Chemistry WebBook](https://webbook.nist.gov/cgi/cbook.cgi?ID=C629787&Mask=4) gives a melting temperature of 295.1 ± 0.9 K for n-heptadecane, about 22 °C. At one atmosphere, pure n-heptadecane is solid at 20 °C and liquid at 25 °C. Both questions retain option three. The phase cannot be inferred from the number of carbons alone.

## Mathematics conditions in v19

Both forms of q23, q34 and q40 now specify their conditions. Four verbal guides and two calculations were revised in place. Coverage counts are unchanged. See [the mathematical checks](MATH-REVIEW.md). Each pair shares an adapted stem and retains two IDs for saved attempts. The earlier audit counted 12 matching core rows. The three revised pairs bring this to 18. There are zero answer conflicts in core. The original wording and options remain in the source batches.

The blind review used stems and ordered options only. A fresh solve of the uniform radical notation for q34 agreed with the first option. None of these six inherited questions has a new textbook citation, external Gemini verdict, teacher approval or pilot receipt.

## Review queue

The 5 holds apply to additions only. Their inherited grading keys remain live. The exact reason for each is in the coverage script. Examine q53, q71, q79, r1-q44 and r1-q46 after the math priority. Keep the original key distinct from the independently derived result. Require the missing source or a clarified stem before resolving uncertainty. Old independent questions cannot be marked as newly verified pilot releases.

Use a new conversation for each blind review. Keep critique files out of blind review. Require exact IDs and zero-based indices or a declared ambiguity. A null reference is a missing source. Resolve conflicts by checking the original evidence, then review explanations, every distractor, signs and narration separately before publication. Do not feed review responses directly into the publishing pipeline.
