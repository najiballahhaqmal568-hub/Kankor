export type FontSize = 'small' | 'normal' | 'large';

const FONT_KEY = 'kankor-fontsize';
const FONT_PX: Record<FontSize, string> = {
  small: '15px',
  normal: '17px',
  large: '19px',
};

export function getFontSize(): FontSize {
  try {
    const stored = localStorage.getItem(FONT_KEY);
    return stored === 'small' || stored === 'large' ? stored : 'normal';
  } catch {
    return 'normal';
  }
}

export function applyFontSize(size: FontSize) {
  document.documentElement.style.fontSize = FONT_PX[size];
  try {
    localStorage.setItem(FONT_KEY, size);
  } catch {
    // اندازه در این جلسه همچنان اعمال می‌شود.
  }
}
