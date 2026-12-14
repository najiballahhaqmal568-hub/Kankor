const fraction = /\\frac\{([^{}]+)\}\{([^{}]+)\}/gu;
const mathChars =
  /^[\p{Script=Latin}\p{Script=Greek}\p{Nd}₀-₉⁰-⁹¹²³⁺⁻∫∞∑Σ‖|′ \t+\-−×*·÷/=≈≠≤≥±∓^√∛%‰°.,٫٬:()[\]→⇌]+$/u;
const numeric = '[\\p{Nd}]+(?:[.,٫][\\p{Nd}]+)?';
const numericCalculation = new RegExp(
  `(?:${numeric}\\s*\\)*\\s*[+\\-−×*·÷/^]\\s*[+\\-−( ]*${numeric}|[√∛]\\s*\\(?\\s*${numeric})`,
  'u',
);

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const hasMarkup = (value) => /<\/?[a-z!]|&(?:#\d+|#x[\da-f]+|[a-z]+);|`|\[[^\]]+\]\(/iu.test(value);
const plainText = (value) =>
  typeof value === 'string' &&
  value.trim() !== '' &&
  value.length <= 1200 &&
  !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/u.test(value) &&
  !hasMarkup(value);
const hasOnlyKeys = (value, keys) => Object.keys(value).every((key) => keys.includes(key));
const mathPart = (value) => mathChars.test(value) && /[\p{L}\p{N}]/u.test(value);

function readMath(value) {
  if (!plainText(value)) return null;
  // The rest of the expression must also match the inline alphabet; any stray braces
  // or backslash commands (including those surrounding nested fractions) fail there.
  const inline = value.replace(fraction, (_, numerator, denominator) =>
    mathPart(numerator) && mathPart(denominator) ? `(${numerator.trim()})/(${denominator.trim()})` : '\\',
  );
  return mathPart(inline) ? inline : null;
}

function answerEndsWithUnit(answer, unit) {
  const cleanAnswer = answer.trim().normalize('NFKC');
  const cleanUnit = unit.trim().normalize('NFKC');
  if (!cleanAnswer.endsWith(cleanUnit)) return false;
  const preceding = cleanAnswer.slice(0, cleanAnswer.length - cleanUnit.length);
  return !/\p{L}$/u.test(preceding);
}

// Keep reasoning-only prompts separate. Numeric solutions still require a calculation.
export function validateVerbalSteps({ verbal_steps: steps, worked_solution: calculation }) {
  if (steps === undefined) return [];
  if (calculation !== undefined || !Array.isArray(steps) || steps.length < 2 || steps.length > 6 ||
      !Array.from(steps).every(step => plainText(step) && step.length <= 320) ||
      new Set(steps.map(step => step.trim())).size !== steps.length) {
    return ['verbal_steps باید دو تا شش قدم متنی جداگانه و بدون حل عددی باشد'];
  }
  return [];
}

/** Validate the optional student-facing solution against canonical question options. */
export function validateWorkedSolution(solution, options) {
  if (solution === undefined) return [];
  const field = 'worked_solution';
  if (
    !isRecord(solution) ||
    !hasOnlyKeys(solution, ['givens', 'steps', 'answer', 'unit', 'shortcut', 'trap', 'narration'])
  ) {
    return [`${field} باید آبجکت با فیلدهای شناخته‌شده باشد`];
  }

  const errors = [];
  for (const key of ['givens', 'answer', 'unit', 'trap', 'narration']) {
    if ((key === 'givens' || key === 'answer' || solution[key] !== undefined) && !plainText(solution[key])) {
      errors.push(`${field}.${key} باید متن سادهٔ غیرخالی باشد`);
    }
  }
  if (!Array.isArray(solution.steps) || solution.steps.length < 2 || solution.steps.length > 6) {
    errors.push(`${field}.steps باید ۲ تا ۶ مرحله داشته باشد`);
  } else {
    let hasCalculation = false;
    for (const [index, step] of solution.steps.entries()) {
      const math = isRecord(step) ? readMath(step.math) : null;
      if (!math || !plainText(step.text) || !hasOnlyKeys(step, ['text', 'math'])) {
        errors.push(`${field}.steps[${index}] باید متن ساده و عبارت حسابی معتبر داشته باشد`);
      } else if (numericCalculation.test(math.replace(/\)\s*\/\s*\(/gu, ' / '))) {
        hasCalculation = true;
      }
    }
    if (!hasCalculation) errors.push(`${field}.steps باید دست‌کم یک محاسبهٔ عددی داشته باشد`);
  }

  if (
    solution.shortcut !== undefined &&
    (!isRecord(solution.shortcut) ||
      !hasOnlyKeys(solution.shortcut, ['condition', 'math']) ||
      !plainText(solution.shortcut.condition) ||
      !readMath(solution.shortcut.math))
  ) {
    errors.push(`${field}.shortcut باید شرط متنی و عبارت حسابی معتبر داشته باشد`);
  }
  const correctOptions = Array.isArray(options) ? options.filter((option) => option?.correct === true) : [];
  if (correctOptions.length !== 1 || solution.answer !== correctOptions[0].text) {
    errors.push(`${field}.answer باید عین متن گزینهٔ درست باشد`);
  }
  if (
    plainText(solution.answer) &&
    plainText(solution.unit) &&
    answerEndsWithUnit(solution.answer, solution.unit)
  ) {
    errors.push(`${field}.unit در متن پاسخ آمده است`);
  }
  return errors;
}
