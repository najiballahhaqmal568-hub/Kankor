import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const specs = JSON.parse(readFileSync(new URL('../../content/knowledge/newton-checks.json', import.meta.url), 'utf8'));

const directions = {
  شرق: 'east', غرب: 'west', شمال: 'north', جنوب: 'south',
  راست: 'right', چپ: 'left', بالا: 'up', پایین: 'down',
};
const opposite = {
  east: 'west', west: 'east', north: 'south', south: 'north',
  right: 'left', left: 'right', up: 'down', down: 'up',
};

const force = (value, equation, direction) => ({ value, unit: 'force', equation, direction });
const acceleration = (value, equation, axis) => ({
  value: Math.abs(value),
  unit: 'acceleration',
  equation,
  direction: axis && (value < 0 ? opposite[axis] : axis),
});

const laws = {
  inertialMotion({ netForce, initialDirection }) {
    if (netForce !== 0 || !Object.hasOwn(opposite, initialDirection)) return null;
    return { motion: 'unchanged', direction: initialDirection, equation: 'ΣF = 0 ⇒ a = 0 ⇒ v = constant' };
  },
  netForce({ mass, acceleration: a }) {
    return force(mass * a, `ΣF = ma = ${mass} × ${a}`);
  },
  weight({ mass, gravity }) {
    return force(mass * gravity, `W = mg = ${mass} × ${gravity}`);
  },
  reactionForce({ force: magnitude, actionDirection }) {
    if (!Object.hasOwn(opposite, actionDirection)) return null;
    return force(magnitude, `F(reaction) = −F(action), |F(action)| = ${magnitude}`, opposite[actionDirection]);
  },
  constantSpeedScaleReading({ mass, gravity }) {
    return force(mass * gravity, `a = 0 ⇒ N = mg = ${mass} × ${gravity}`);
  },
  opposingForcesAcceleration({ mass, eastForce, westForce }) {
    return acceleration((eastForce - westForce) / mass, `a(east) = (${eastForce} − ${westForce}) ÷ ${mass}`, 'east');
  },
  staticFrictionAtRest({ pullToRight, maximumFriction }) {
    if (pullToRight > maximumFriction) return null;
    return force(pullToRight, `ΣF = 0 and ${pullToRight} ≤ ${maximumFriction} ⇒ |fₛ| = ${pullToRight}`, 'left');
  },
  kineticFrictionUnderWeight({ mass, gravity, kineticCoefficient }) {
    return force(kineticCoefficient * mass * gravity, `fₖ = μₖmg = ${kineticCoefficient} × ${mass} × ${gravity}`);
  },
  normalForceUnderDownwardPush({ mass, gravity, downwardPush }) {
    return force(mass * gravity + downwardPush, `N = mg + F(push) = ${mass} × ${gravity} + ${downwardPush}`);
  },
  accelerationAtFixedForce({ firstAcceleration, secondToFirstMassRatio }) {
    return acceleration(firstAcceleration / secondToFirstMassRatio, `a₂ = a₁ ÷ (m₂/m₁) = ${firstAcceleration} ÷ ${secondToFirstMassRatio}`);
  },
  staticFrictionCoefficientAtThreshold({ maximumFriction, normalForce }) {
    return { value: maximumFriction / normalForce, unit: 'dimensionless', equation: `μₛ = fₛ(max) ÷ N = ${maximumFriction} ÷ ${normalForce}` };
  },
  accelerationFromScaleReading({ mass, gravity, scaleReading }) {
    return acceleration(scaleReading / mass - gravity, `a(up) = N/m − g = ${scaleReading} ÷ ${mass} − ${gravity}`, 'up');
  },
  scaleReadingFromVelocityChange({ mass, gravity, initialUpwardVelocity, finalUpwardVelocity, seconds }) {
    const a = (finalUpwardVelocity - initialUpwardVelocity) / seconds;
    return force(mass * (gravity + a), `a(up) = (${finalUpwardVelocity} − ${initialUpwardVelocity}) ÷ ${seconds} = ${a}, N = m(g + a) = ${mass} × (${gravity} + (${a}))`);
  },
  slidingAccelerationUnderDownwardPush({ mass, gravity, downwardPush, pullToRight, kineticCoefficient }) {
    const normal = mass * gravity + downwardPush;
    return acceleration((pullToRight - kineticCoefficient * normal) / mass,
      `N = ${mass} × ${gravity} + ${downwardPush} = ${normal}, |a| = |F − μₖN|/m = |${pullToRight} − ${kineticCoefficient} × ${normal}| ÷ ${mass}`);
  },
  contactReactionMagnitude({ pushedMass, otherMass, externalForce }) {
    const a = externalForce / (pushedMass + otherMass);
    return force(otherMass * a, `a = ${externalForce} ÷ (${pushedMass} + ${otherMass}) = ${a}, |F(contact)| = ${otherMass} × ${a}`);
  },
};

const units = new Map([
  ['نیوتن', 'force'], ['N', 'force'],
  ['کیلوگرام', 'mass'], ['kg', 'mass'],
  ['متر بر مجذور ثانیه', 'acceleration'], ['متر بر ثانیه مربع', 'acceleration'],
  ['m/s2', 'acceleration'], ['m/s^2', 'acceleration'],
  ['متر بر ثانیه', 'speed'], ['m/s', 'speed'],
]);

const easternDigits = '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩';

function normalizeOption(text) {
  return text.normalize('NFKC')
    .replace(/[۰-۹٠-٩]/g, (digit) => String(easternDigits.indexOf(digit) % 10))
    .replace(/٫/g, '.')
    .replace(/−/g, '-')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function readMotion(text) {
  if (/^(?:فوراً|فورا|به آهستگی) می ایستد$/.test(text)) return { motion: 'stops' };
  const match = /^با (همان سرعت|سرعت بیشتر|سرعت کمتر) به (\S+) می رود$/.exec(text);
  if (!match || !Object.hasOwn(directions, match[2])) return null;
  return { motion: match[1] === 'همان سرعت' ? 'unchanged' : 'changes', direction: directions[match[2]] };
}

function readQuantity(text, implicitUnit) {
  const match = /^(صفر|[+-]?(?:\d+(?:\.\d+)?|\.\d+))(.*)$/.exec(text);
  if (!match) return null;
  const value = match[1] === 'صفر' ? 0 : Number(match[1]);
  let unitText = match[2].trim();
  let direction;
  const directionMatch = /(?:^| )به (?:طرف )?(\S+)$/.exec(unitText);
  if (directionMatch) {
    if (!Object.hasOwn(directions, directionMatch[1]) || value < 0) return null;
    direction = directions[directionMatch[1]];
    unitText = unitText.slice(0, directionMatch.index).trimEnd();
  }
  const unit = unitText ? units.get(unitText) : implicitUnit;
  return Number.isFinite(value) && unit ? { value, unit, direction } : null;
}

function sameAnswer(option, expected) {
  if (option.direction !== expected.direction) return false;
  if (expected.motion) return option.motion === expected.motion;
  return option.unit === expected.unit && Math.abs(option.value - expected.value) <= 1e-9;
}

function result(status, detail, reason) {
  return { status, detail, reasons: reason ? [reason] : [] };
}

const unitLabels = { force: 'N', acceleration: 'm/s²', dimensionless: '' };

export function checkMechanics(question) {
  if (!Object.hasOwn(specs, question.id)) {
    return result('unsupported', 'No reviewed computational rule for this question.', 'mechanics_unsupported');
  }
  const spec = specs[question.id];
  // Inputs describe this exact stem. A changed stem needs a fresh review of its assumptions.
  if (typeof question.question !== 'string' ||
    createHash('sha256').update(question.question).digest('hex') !== spec.stemSha256) {
    return result('hold', 'Stem differs from the version reviewed for these inputs.', 'mechanics_stem_changed');
  }
  const expected = Object.hasOwn(laws, spec.law) ? laws[spec.law](spec.inputs) : null;
  if (!expected || (!expected.motion && !Number.isFinite(expected.value))) {
    return result('hold', 'Reviewed inputs do not yield a valid result.', 'mechanics_inputs_invalid');
  }
  const output = expected.motion ? expected.motion : [expected.value, unitLabels[expected.unit]].filter((part) => part !== '').join(' ');
  const detail = `${expected.equation} ⇒ ${[output, expected.direction].filter(Boolean).join(' ')}`;
  if (!Array.isArray(question.options) || question.options.length !== 4) {
    return result('hold', `${detail}. Expected four options.`, 'mechanics_option_unreadable');
  }
  const implicitUnit = expected.unit === 'dimensionless' ? expected.unit : spec.implicitUnit;
  const matches = [];
  const keys = [];
  const unreadable = [];
  for (const [index, choice] of question.options.entries()) {
    if (choice?.correct === true) keys.push(index);
    const text = typeof choice?.text === 'string' ? normalizeOption(choice.text) : '';
    const option = expected.motion ? readMotion(text) : readQuantity(text, implicitUnit);
    if (!option || typeof choice.correct !== 'boolean') unreadable.push(index + 1);
    else if (sameAnswer(option, expected)) matches.push(index);
  }
  if (unreadable.length) {
    return result('hold', `${detail}. Could not interpret option(s) ${unreadable.join(', ')}.`, 'mechanics_option_unreadable');
  }
  if (!matches.length) return result('hold', detail, 'mechanics_answer_missing');
  if (matches.length > 1) return result('hold', detail, 'mechanics_answer_ambiguous');
  if (keys.length !== 1 || keys[0] !== matches[0]) {
    return result('hold', `${detail}. Calculated answer is option ${matches[0] + 1}.`, 'mechanics_key_mismatch');
  }
  return result('pass', `${detail}. Matches option ${matches[0] + 1}.`);
}
