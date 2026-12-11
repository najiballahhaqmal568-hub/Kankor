import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { Question } from '../src/data/schema';
import { faNum } from '../src/lib/format';
import { t } from '../src/lib/i18n';
import { formatBytesLabel } from '../src/logic/voiceNotes';

// Exercise browser media capture in Chromium proper, including in headless CI.
test.use({
  channel: 'chromium',
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

const { questions } = JSON.parse(readFileSync('src/data/bank/questions.json', 'utf8')) as { questions: Question[] };
const first = questions.find(({ verified }) => verified)!;
const second = questions.find((question) => question.verified && question.topic !== first.topic)!;
const ids = [first.id, second.id];

async function seedWrongAnswers(page: Page) {
  await page.evaluate(async (selected) => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('kankor');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const database = open.result;
        const tx = database.transaction('answers', 'readwrite');
        for (const [index, question] of selected.entries()) {
          for (let count = 0; count < 3 - index; count++) {
            tx.objectStore('answers').add({ attemptId: `voice-practice-${index}-${count}`, questionId: question.id,
              subject: question.subject, correct: false, selectedIndex: question.options.findIndex(({ correct }) => !correct),
              timeSpentSec: 0, answeredAt: Date.now() - 10_000 * (count + index + 1), mistakeTag: 'concept', studyContext: 'practice' });
          }
        }
        tx.oncomplete = () => { database.close(); resolve(); };
        tx.onabort = () => { database.close(); reject(tx.error); };
      };
    });
  }, [first, second]);
}

async function seedVoiceNotes(page: Page) {
  return page.evaluate(async (questionIds) => {
    // Real two-second PCM WAV files, so Playwright exercises Chromium's audio decoding and ended event.
    const sampleRate = 8000;
    const pcmSize = sampleRate * 2 * 2;
    const buffer = new ArrayBuffer(44 + pcmSize);
    const view = new DataView(buffer);
    const ascii = (offset: number, label: string) => {
      Array.from(label).forEach((letter, index) => view.setUint8(offset + index, letter.charCodeAt(0)));
    };
    ascii(0, 'RIFF'); view.setUint32(4, 36 + pcmSize, true); ascii(8, 'WAVE');
    ascii(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    ascii(36, 'data'); view.setUint32(40, pcmSize, true);
    const audioBlob = new Blob([buffer], { type: 'audio/wav' });
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('kankor');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const database = open.result;
        const tx = database.transaction('voiceNotes', 'readwrite');
        for (const questionId of questionIds) tx.objectStore('voiceNotes').put({
          questionId, audioBlob, mimeType: audioBlob.type, sizeBytes: audioBlob.size, durationMs: 2000, updatedAt: Date.now(),
        });
        tx.oncomplete = () => { database.close(); resolve(); };
        tx.onabort = () => { database.close(); reject(tx.error); };
      };
    });
    return audioBlob.size;
  }, ids);
}

function noOverflow(page: Page) {
  return expect(page.locator('html').evaluate((html) => html.scrollWidth)).resolves.toBeLessThanOrEqual(320);
}

for (const lang of ['fa-AF', 'ps-AF'] as const) {
  test(`320px local audio playlist and storage work offline in Blackout and ${lang}`, async ({ page, context }) => {
    const translate = (key: Parameters<typeof t>[0], args?: Parameters<typeof t>[1]) => t(key, args, lang);
    const errors: string[] = [];
    await page.addInitScript((locale) => {
      localStorage.setItem('kankor-lang', locale);
      localStorage.setItem('kankor-theme', 'blackout');
      // Simulate denied microphone access while leaving the recorder API available.
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        configurable: true, value: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')),
      });
      const create = URL.createObjectURL.bind(URL);
      const revoke = URL.revokeObjectURL.bind(URL);
      const activeAudioUrls = new Set<string>();
      URL.createObjectURL = (blob) => {
        const url = create(blob);
        if (blob instanceof Blob && blob.type.startsWith('audio/')) activeAudioUrls.add(url);
        return url;
      };
      URL.revokeObjectURL = (url) => {
        activeAudioUrls.delete(url);
        revoke(url);
      };
      Object.defineProperty(window, 'activeAudioUrlCount', { value: () => activeAudioUrls.size });
    }, lang);
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto('/');
    await page.getByRole('button', { name: lang === 'fa-AF' ? 'رد شدن' : 'تېرېدل', exact: true }).click();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await seedWrongAnswers(page);
    await context.setOffline(true);
    await page.locator('.bottom-nav a[href="#/bank"]').click();
    await page.locator('.context-navigation a[href="#/survival"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'blackout');
    const card = page.locator('.survival-item').first();
    await expect(page.locator('.survival-item')).toHaveCount(2);
    await expect(card.locator('.explanation-callout')).toBeVisible();
    await expect(card.locator('.is-wrong-selected')).toBeVisible();
    await expect(card.locator('.is-wrong-selected + .voice-controls')).toBeVisible();
    await card.getByRole('button', { name: translate('voice.start', { seconds: '۱۵' }) }).click();
    await expect(card.locator('.voice-controls [role="alert"]')).toHaveText(translate('voice.microphone'));
    await expect(page.locator('.voice-playlist')).toHaveCount(0);

    const bytes = await seedVoiceNotes(page);
    // Raw fixture writes do not emit Dexie's live-query notifications.
    await page.reload();
    const list = page.locator('.voice-playlist');
    const playAll = list.getByRole('button', { name: translate('voice.playAll', { count: '۲' }) });
    await expect(page.locator('.voice-controls').getByRole('button', { name: translate('voice.delete'), exact: true })).toHaveCount(2);
    await playAll.click();
    await expect(list.getByRole('status')).toContainText(first.topic);
    await list.getByRole('button', { name: translate('voice.pause'), exact: true }).click();
    await list.getByRole('button', { name: translate('voice.play'), exact: true }).click();
    await expect(list.getByRole('status')).toContainText(second.topic);
    await list.getByRole('button', { name: translate('voice.previous'), exact: true }).click();
    await expect(list.getByRole('status')).toContainText(first.topic);
    await list.getByRole('button', { name: translate('voice.next'), exact: true }).click();
    await expect(list.getByRole('status')).toContainText(second.topic);
    await card.getByRole('button', { name: translate('voice.play'), exact: true }).click();
    await expect(card.getByRole('button', { name: translate('voice.pause'), exact: true })).toBeVisible();
    await expect(playAll).toBeVisible();
    const activeUrls = () => page.evaluate(() => (window as unknown as { activeAudioUrlCount: () => number }).activeAudioUrlCount());
    expect(await activeUrls()).toBe(1);
    await noOverflow(page);
    await page.emulateMedia({ media: 'print' });
    await expect(list).toBeHidden();
    await expect(card.locator('.voice-controls')).toBeHidden();
    await expect(card.locator('.explanation-callout')).toBeVisible();
    await page.emulateMedia({ media: 'screen' });

    await card.getByRole('button', { name: translate('voice.delete'), exact: true }).click();
    await expect(card.getByText(translate('voice.deleteConfirm'))).toBeVisible();
    await card.getByRole('button', { name: translate('voice.delete'), exact: true }).click();
    await expect(card.getByText(translate('voice.deleted'))).toBeVisible();
    await expect(list.getByRole('button', { name: translate('voice.playAll', { count: '۱' }) })).toBeVisible();
    await expect.poll(activeUrls).toBe(0);

    await page.locator('.bottom-nav a[href="#/settings"]').click();
    await page.locator('.settings-advanced > summary').click();
    await page.locator('summary').getByText(translate('voice.storage'), { exact: true }).click();
    const storage = page.locator('.voice-storage');
    await expect(storage.locator('.voice-storage-summary')).toHaveText(translate('voice.summary', { count: '۱', size: formatBytesLabel(bytes, lang) }));
    await expect(storage.getByText(translate('voice.localOnly'))).toBeVisible();
    await noOverflow(page);
    await storage.getByRole('button', { name: translate('voice.clearAll'), exact: true }).click();
    await storage.getByRole('button', { name: translate('voice.clearContinue'), exact: true }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: translate('voice.clearAll'), exact: true }).click();
    await expect(storage.getByRole('status')).toHaveText(translate('voice.clearDone'));
    await expect(storage.locator('.voice-storage-summary')).toHaveText(translate('voice.summary', { count: faNum(0), size: formatBytesLabel(0, lang) }));
    await expect(storage.getByRole('button', { name: translate('voice.clearAll'), exact: true })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test.describe('native MediaRecorder in Chromium', () => {
  test('records an offline note and releases every track on save and cancel', async ({ page, context }) => {
    await context.grantPermissions(['microphone']);
    await page.addInitScript(() => {
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      const streams: MediaStream[] = [];
      navigator.mediaDevices.getUserMedia = async (options) => {
        const stream = await original(options);
        streams.push(stream);
        return stream;
      };
      Object.defineProperty(window, 'assertNoLiveTracks', {
        value: () => streams.length > 0 && streams.every((stream) => stream.getTracks().every((track) => track.readyState === 'ended')),
      });
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'رد شدن', exact: true }).click();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await seedWrongAnswers(page);
    await context.setOffline(true);
    await page.locator('.bottom-nav a[href="#/bank"]').click();
    await page.locator('.context-navigation a[href="#/survival"]').click();
    const card = page.locator('.survival-item').first();
    await card.getByRole('button', { name: t('voice.start', { seconds: '۱۵' }, 'fa-AF') }).click();
    const controls = card.locator('.voice-controls');
    await expect.poll(async () => (await controls.locator('.voice-elapsed').count())
      ? 'recording' : (await controls.innerText()).trim(), { message: 'Microphone capture should start' }).toBe('recording');
    await expect(controls.locator('.voice-elapsed')).toHaveText(/^۰:۰[۱-۹]$/);
    await card.getByRole('button', { name: t('voice.save', undefined, 'fa-AF'), exact: true }).click();
    await expect(card.getByText(t('voice.saved', undefined, 'fa-AF'))).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { assertNoLiveTracks: () => boolean }).assertNoLiveTracks())).toBe(true);
    await expect(card.getByRole('button', { name: t('voice.play', undefined, 'fa-AF'), exact: true })).toBeVisible();

    await card.getByRole('button', { name: t('voice.rerecord', undefined, 'fa-AF'), exact: true }).click();
    await expect(card.getByText(t('voice.recording', undefined, 'fa-AF'), { exact: true })).toBeVisible();
    await card.getByRole('button', { name: t('common.cancel', undefined, 'fa-AF'), exact: true }).click();
    expect(await page.evaluate(() => (window as unknown as { assertNoLiveTracks: () => boolean }).assertNoLiveTracks())).toBe(true);
    await expect(card.getByRole('button', { name: t('voice.play', undefined, 'fa-AF'), exact: true })).toBeVisible();
  });
});
