import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useLocation } from 'react-router-dom';
import type { PackCatalog, QuestionPackMeta } from '../data/packSchema';
import {
  exportInstalledPack, fetchAndInstallPack, fetchPackManifest, getInstalledPacks, HAS_LOCAL_PACK_PAYLOADS,
  importPackFile, PackError, removeQuestionPack,
} from '../db/packs';
import { faNum, faPercent } from '../lib/format';
import { useI18n, type TranslationKey } from '../lib/i18n';
import { isNativePlatform } from '../platform/native';
import ScaleProgress from './ScaleProgress';
import { useConfirmSheet } from './ConfirmSheet';

interface PackAction {
  id?: string;
  kind: 'install' | 'remove' | 'import' | 'export';
  written: number;
  total: number;
}

interface PackFeedback {
  message: TranslationKey;
  error?: boolean;
  values?: { name: string; count: string };
}

function packErrorMessage(error: unknown, fallback: TranslationKey, importing: boolean): TranslationKey {
  if (!(error instanceof PackError)) return fallback;
  if (error.code === 'integrity') return 'packs.integrityError';
  if (error.code === 'conflict') return 'packs.conflictError';
  if (importing && error.code === 'invalid-file') return 'packs.invalidFile';
  if (importing && error.code === 'invalid-schema') return 'packs.invalidSchema';
  return fallback;
}

function downloadPack(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function readPackFile(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file, 'utf-8');
  });
}

export default function PackManager() {
  const { lang, subjectLabel, t } = useI18n();
  const confirm = useConfirmSheet();
  const { hash } = useLocation();
  const section = useRef<HTMLElement>(null);
  const locked = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const nativePacks = isNativePlatform();
  const canLoadPacks = nativePacks || online;
  const [catalog, setCatalog] = useState<PackCatalog>();
  const [catalogError, setCatalogError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [action, setAction] = useState<PackAction>();
  const [feedback, setFeedback] = useState<PackFeedback>();
  const installed = useLiveQuery(() => getInstalledPacks().catch(() => null), [refresh]);

  useEffect(() => {
    if (hash === '#packs') section.current?.scrollIntoView({ block: 'start' });
  }, [hash]);

  useEffect(() => {
    const syncOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }, []);

  useEffect(() => {
    if (!canLoadPacks) return;
    let current = true;
    setCatalogError(false);
    void fetchPackManifest().then((result) => {
      if (current) setCatalog(result);
    }).catch(() => {
      if (current) setCatalogError(true);
    });
    return () => { current = false; };
  }, [canLoadPacks, online, refresh]);

  async function run(
    current: Omit<PackAction, 'written' | 'total'>,
    work: (progress: (written: number, total: number) => void) => Promise<PackFeedback | undefined>,
    fallback: TranslationKey,
  ) {
    if (locked.current) return;
    locked.current = true;
    const progress = (written: number, total: number) => setAction({ ...current, written, total });
    progress(0, 0);
    setFeedback(undefined);
    try {
      setFeedback(await work(progress));
    } catch (error) {
      setFeedback({ message: packErrorMessage(error, fallback, current.kind === 'import'), error: true });
    } finally {
      locked.current = false;
      setAction(undefined);
    }
  }

  const canInstall = canLoadPacks &&
    (catalog?.source === 'remote' ? online || HAS_LOCAL_PACK_PAYLOADS : HAS_LOCAL_PACK_PAYLOADS);

  function install(meta: QuestionPackMeta) {
    if (!canInstall) return;
    void run({ id: meta.id, kind: 'install' }, async (onProgress) => {
      await fetchAndInstallPack(meta, { source: catalog?.source, onProgress });
      return { message: 'packs.installDone' };
    }, 'packs.installError');
  }

  async function remove(id: string, name: string) {
    if (locked.current || !await confirm({
      title: t('packs.removeTitle', { name }), description: t('packs.removeConfirm'),
      confirmLabel: t('packs.remove'), variant: 'destructive',
    })) return;
    void run({ id, kind: 'remove' }, async () => {
      await removeQuestionPack(id);
      return { message: 'packs.removeDone' };
    }, 'packs.removeError');
  }

  function share(id: string) {
    void run({ id, kind: 'export' }, async () => {
      const { filename, text } = await exportInstalledPack(id);
      if (typeof File === 'function' && typeof navigator.share === 'function') {
        const data = { files: [new File([text], filename, { type: 'application/json' })] };
        try {
          if (navigator.canShare?.(data)) {
            await navigator.share(data);
            return { message: 'packs.shared' };
          }
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return undefined;
        }
      }
      downloadPack(filename, text);
      return { message: 'packs.exportReady' };
    }, 'packs.exportError');
  }

  function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    void run({ kind: 'import' }, async (onProgress) => {
      const text = await readPackFile(file).catch(() => { throw new PackError('invalid-file', 'Cannot read pack file.'); });
      const { status, record } = await importPackFile(text, { onProgress });
      if (status === 'up-to-date') return { message: 'packs.upToDate' };
      if (status === 'older-version') return { message: 'packs.olderVersion' };
      return { message: 'packs.importDone', values: {
        name: (lang === 'ps-AF' ? record.titlePashto : record.titleDari) ?? subjectLabel(record.subject),
        count: faNum(record.questionCount),
      } };
    }, 'packs.importError');
  }

  const external = catalog?.packs.filter(({ id }) => id !== 'core');
  const byId = new Map(installed?.map((record) => [record.packId, record]));
  const core = byId.get('core');
  const externalIds = new Set([
    ...(external?.map(({ id }) => id) ?? []),
    ...(installed?.filter(({ packId }) => packId !== 'core').map(({ packId }) => packId) ?? []),
  ]);
  const catalogById = new Map(external?.map((meta) => [meta.id, meta]));
  const size = (bytes: number) => {
    if (bytes < 1024 * 1024) return t('packs.kilobytes', { size: faNum(Math.ceil(bytes / 1024)) });
    return t('packs.megabytes', { size: faNum((bytes / (1024 * 1024)).toFixed(1).replace('.', '٫')) });
  };

  return (
    <section ref={section} id="packs" className="inset-group settings-section stack" aria-labelledby="packs-title">
      <div className="pack-heading">
        <h2 id="packs-title">{t('packs.title')}</h2>
        <button type="button" className="btn" disabled={!installed || !!action} onClick={() => fileInput.current?.click()}>
          {t('packs.import')}
        </button>
        <input ref={fileInput} type="file" accept=".kankorpack,.json,application/json" hidden onChange={importFile} />
      </div>
      {action?.kind === 'import' && (
        <div className="row" role="status">
          {action.total > 0 ? <ScaleProgress className="pack-progress" value={action.written} max={action.total}
            label={t('packs.progress')} /> : t('packs.importing')}
        </div>
      )}
      {installed === undefined && <p role="status">{t('common.loading')}</p>}
      {installed === null && (
        <div className="stack">
          <p role="alert">{t('packs.storageError')}</p>
          <button type="button" className="btn" onClick={() => setRefresh((value) => value + 1)}>{t('common.retry')}</button>
        </div>
      )}
      {core && (
        <div className="pack-row row spread">
          <div>
            <strong>{t('packs.core')}</strong>
            <div className="small muted">{t('packs.count', { count: faNum(core.questionCount) })}</div>
          </div>
          <span className="chip">{t('packs.installed')}</span>
        </div>
      )}
      {!canLoadPacks ? <p className="small muted" role="status">{t('packs.offline')}</p> : catalogError ? (
        <div className="row spread">
          <p className="small muted" role="status">{t('packs.catalogError')}</p>
          <button type="button" className="btn" onClick={() => setRefresh((value) => value + 1)}>{t('common.retry')}</button>
        </div>
      ) : !catalog && <p className="small muted" role="status">{t('packs.checking')}</p>}
      {catalog && canLoadPacks && <p className="small muted">
        {t(catalog.source === 'remote' ? 'packs.remoteCatalog' : 'packs.localCatalog')}
      </p>}
      {catalog?.source === 'local' && !HAS_LOCAL_PACK_PAYLOADS && <p className="small muted">{t('packs.slimCatalog')}</p>}
      {external?.length === 0 && core && <p className="muted">{t('packs.empty')}</p>}

      {Array.from(externalIds, (id) => {
        const meta = catalogById.get(id);
        const record = byId.get(id);
        const subject = meta?.subject ?? record?.subject;
        const needsUpdate = !!(record && meta && meta.version > record.version);
        const active = action?.id === id ? action : undefined;
        const labels = meta ?? record;
        const title = (lang === 'ps-AF' ? labels?.titlePashto : labels?.titleDari) ?? subjectLabel(subject ?? '');
        const shard = labels?.shardIndex;
        const name = shard ? t('packs.part', { title, part: faNum(shard) }) : title;
        const localInstall = nativePacks && catalog?.source === 'local' && HAS_LOCAL_PACK_PAYLOADS;
        const available = localInstall ? 'packs.localAvailable' : canInstall ? 'packs.available' : 'packs.unavailable';
        const installLabel = localInstall ? 'packs.installLocal' : 'packs.download';
        const installing = localInstall ? 'packs.installing' : 'packs.downloading';

        return (
          <article key={id} className="pack-row">
            <div className="row spread">
              <div>
                <strong>{name}</strong>
                {subject && title !== subjectLabel(subject) && <div className="small muted">{subjectLabel(subject)}</div>}
                <div className="small muted">
                  {t('packs.count', { count: faNum(record?.questionCount ?? meta?.verifiedCount ?? 0) })}
                  {meta && <> · {size(meta.sizeBytes)}</>}
                </div>
              </div>
              <span className="chip">{t(needsUpdate ? 'packs.updateAvailable' : record ? 'packs.installed' : available)}</span>
            </div>
            <div className="row">
              {meta && (!record || needsUpdate) && (
                <button type="button" className="btn btn-primary" disabled={!canInstall || !installed || !!action}
                  onClick={() => install(meta)}>{t(record ? 'packs.update' : installLabel)}</button>
              )}
              {record && (
                <>
                  <button type="button" className="btn" disabled={!!action} onClick={() => share(id)}>{t('packs.share')}</button>
                  <button type="button" className="btn" disabled={!!action} onClick={() => void remove(id, name)}>{t('packs.remove')}</button>
                </>
              )}
            </div>
            {active && (
              <div className="row" role="status">
                {active.kind === 'install' && active.total > 0 ? (
                  <>
                    <ScaleProgress className="pack-progress" value={active.written} max={active.total}
                      label={t('packs.progress')} />
                    <span>{active.written > 0 ? faPercent(active.written / active.total) : t(installing)}</span>
                  </>
                ) : t(active.kind === 'install' ? installing : active.kind === 'export' ? 'packs.exporting' : 'packs.removing')}
              </div>
            )}
          </article>
        );
      })}
      {feedback && <p role={feedback.error ? 'alert' : 'status'}>{t(feedback.message, feedback.values)}</p>}
    </section>
  );
}
