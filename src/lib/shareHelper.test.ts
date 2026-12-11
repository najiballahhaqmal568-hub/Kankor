// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { shareOnAndroid } from '../platform/native';
import { canNativeShareFile, canNativeShareText, shareFileOrDownload, shareTextOrCopy } from './shareHelper';

vi.mock('../platform/native', () => ({ shareOnAndroid: vi.fn(async () => false) }));

function setupBrowser(share?: (payload: ShareData) => Promise<void>, canShare?: (data: ShareData) => boolean) {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', { share, canShare, clipboard: { writeText } });
  return writeText;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.mocked(shareOnAndroid).mockReset();
  vi.mocked(shareOnAndroid).mockResolvedValue(false);
});

it('hands text to Web Share and respects a user cancelling the sheet', async () => {
  const data = { title: 'Kankor', text: 'K5-12345-12345' };
  const share = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new DOMException('Dismissed', 'AbortError'));
  const copy = setupBrowser(share);
  expect(canNativeShareText()).toBe(true);
  await expect(shareTextOrCopy(data)).resolves.toEqual({ status: 'shared' });
  expect(share).toHaveBeenCalledWith(data);
  await expect(shareTextOrCopy(data)).resolves.toEqual({ status: 'cancelled' });
  expect(copy).not.toHaveBeenCalled();
});

it('automatically copies when sharing is missing or fails', async () => {
  for (const share of [undefined, vi.fn().mockRejectedValue(new Error('Unavailable'))]) {
    const copy = setupBrowser(share);
    await expect(shareTextOrCopy({ text: 'متن' })).resolves.toEqual({ status: 'copied' });
    expect(copy).toHaveBeenCalledWith('متن');
  }
});

it('hands text to the installed native Android bridge without copying it', async () => {
  vi.mocked(shareOnAndroid).mockResolvedValueOnce(true);
  const copy = setupBrowser();
  await expect(shareTextOrCopy({ text: 'متن' })).resolves.toEqual({ status: 'shared' });
  expect(shareOnAndroid).toHaveBeenCalledWith({ text: 'متن' });
  expect(copy).not.toHaveBeenCalled();
});

it('shares a teacher JSON file only when the browser supports file sharing, otherwise downloading it', async () => {
  const file = { fileName: 'exam.json', content: '{"format":"test"}', mimeType: 'application/json' };
  const share = vi.fn().mockResolvedValue(undefined);
  setupBrowser(share, ({ files }) => !!files?.length);
  expect(canNativeShareFile(new File([], file.fileName))).toBe(true);
  await expect(shareFileOrDownload(file)).resolves.toEqual({ status: 'shared' });
  expect(share).toHaveBeenCalledWith(expect.objectContaining({ files: [expect.objectContaining({ name: file.fileName })] }));

  setupBrowser(share, () => false);
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:exam'), revokeObjectURL: vi.fn() });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  await expect(shareFileOrDownload(file)).resolves.toEqual({ status: 'downloaded' });
  expect(click).toHaveBeenCalledOnce();
});
