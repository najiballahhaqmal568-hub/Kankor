# Mathematics review

The owner estimates that math accounts for 43 of 160 questions (26.875%). This is a planning figure. No official exam weights or exam generator settings changed.

## Starting inventory at bank v18

All 64 enabled math records have guides. An independent solver reviewed the stems and options before comparing the keys. The intended answers agreed across all 64, with the conditions below. No external reviewer or textbook certification is implied. The disabled r1-q21 is excluded throughout.

| Topic | Calculation | Verbal |
| --- | ---: | ---: |
| مشتق و کاربردهای آن | 6 | 3 |
| انتیگرال و کاربردهای آن | 4 | 3 |
| مثلثات | 4 | 3 |
| توابع و گراف آن‌ها | 5 | 0 |
| احصائیه | 2 | 2 |
| ترکیبات و احتمالات | 2 | 2 |
| لیمیت و استمرار توابع | 4 | 0 |
| هندسه تحلیلی و مقاطع مخروطی | 2 | 2 |
| ماتریکس و دیترمینانت | 0 | 3 |
| ترادف‌های حسابی و هندسی | 3 | 0 |
| وکتورها | 2 | 1 |
| معادلات درجه دوم | 1 | 2 |
| اعداد مختلط | 2 | 0 |
| توابع نمایی و لوگاریتم | 2 | 0 |
| منطق و استدلال ریاضی | 0 | 2 |
| ست‌ها و رابطه‌ها | 0 | 1 |
| هندسه فضایی | 0 | 1 |
| Total | 39 | 25 |

The 64 IDs include repeated exercises. At v18, applying Unicode NFKC, mapping Persian digits to ASCII and ignoring spaces, half-spaces, commas, colons, question marks and combining hamza leaves 57 distinct stem strings. The seven matching pairs are q7, q14, q19, q22, q34, q39 and q41 with their r1 counterparts. This count does not measure conceptual diversity. Preserve IDs and past answers. Check q8 and r1-q8 separately because the graph comparison reverses direction.

## First six questions

- q23 and r1-q23. For any two points in the specified open interval, the mean value theorem makes the secant slope equal to the positive derivative at an intermediate point. A single point would not suffice. For example, the derivative of x − x³ at zero is 1, but the function decreases from x = 1 to x = 2.
- q34 and r1-q34. Treat 1, 2 and 3 as the full population. The mean is 2. Squared deviations sum to 2. Population variance is 2/3 and standard deviation is √(2/3). The corrected sample standard deviation would be 1.
- q40 and r1-q40. Require real coefficients with a ≠ 0. Completing the square gives (2ax + b)² = b² − 4ac. A negative right side rules out real solutions. For x² − 1 = 0, the erroneous plus-sign test gives −4 despite the real roots ±1.

## Completed in v19

The six existing IDs retain their answer indices and option order. For q23 the increasing function is first in one form and second in r1. A strictly decreasing function such as −x³ may have zero derivative at zero. The incorrect option now explains this distinction. For q40 the second option applies in both forms. The sign test uses subtraction. The example x² − 1 = 0 rules out the plus-sign distractor.

In the first q34 only the correct option previously repeated its value in two notations. This gave a visual clue and made the duplicate audit flag two different answer strings. The four choices now use the same mathematical notation as r1. Source files are unchanged. The new test checks the old radicands, equivalent values and original order. Both guides show all six steps from the population formula to √(2/3) ≈ 0.816. The sample convention would give 1.

An independent solver received the revised stems and ordered options without keys. A separate blind check also confirmed the final q34 notation. Calculations, examples, wrong-answer feedback and learner progress were checked separately. Retain both forms even though their stems now match.

## Release checks

[PR #17](https://github.com/najiballahhaqmal568-hub/Kankor/pull/17) merged as `009af71`. The [mobile production run](https://github.com/najiballahhaqmal568-hub/Kankor/actions/runs/49460674920) passed 74 checks. Locally, 938 tests passed across 97 files and the production build passed. All six offline math checks verified the two feedback sections, guidance, simulated local speech and cancellation on navigation at 320 px. A physical phone and real voice remain to be checked.

## Next review

Check r1-q17 for an axis point versus a quadrant, r1-q29 for the non-square matrix condition and r1-q36 for a relation versus the full Cartesian product. Inspect the original options before changing any wording. Then check whether repeated derivative, integral and trigonometry exercises teach distinct skills. Record any proposed expansion separately from coverage of the inherited bank.
