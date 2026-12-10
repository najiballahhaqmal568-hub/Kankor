import {
  isSafeReportFilename, listFactoryReports, prepareBlindAudit, publishFactoryReport, verifyFactoryBatch,
} from './factory-pipeline.mjs';

import {
  loadQuarantineTriage, publishQuarantineResolutions, saveQuarantineDecisions,
} from './factory-quarantine.mjs';

const MAX_BODY_BYTES = 16 * 1024 * 1024;
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function reply(res, status, value) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(value));
}

function checkOrigin(req) {
  if (!LOOPBACK_ADDRESSES.has(req.socket.remoteAddress)) {
    throw new RequestError(403, 'کارخانه فقط از همین دستگاه در دسترس است.');
  }
  const { origin, host, 'sec-fetch-site': fetchSite } = req.headers;
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    throw new RequestError(403, 'درخواست باید از همان صفحهٔ کارخانه باشد.');
  }
  if (origin && origin !== `http://${host}` && origin !== `https://${host}`) {
    throw new RequestError(403, 'درخواست باید از همان صفحهٔ کارخانه باشد.');
  }
}

async function readJsonBody(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError(415, 'بدنهٔ درخواست باید JSON باشد.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
  }
  if (size > MAX_BODY_BYTES) throw new RequestError(413, 'متن ورودی بیش از حد بزرگ است.');
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    // All unreadable payloads use the same local error.
  }
  throw new RequestError(400, 'بدنهٔ درخواست معتبر نیست.');
}

const endpoints = {
  '/__factory/blind': {
    method: 'POST',
    run: ({ pass1RawText }) => prepareBlindAudit(pass1RawText),
  },
  '/__factory/verify': {
    method: 'POST',
    run: verifyFactoryBatch,
  },
  '/__factory/publish': {
    method: 'POST',
    run: ({ reportFile }) => {
      if (!isSafeReportFilename(reportFile)) throw new RequestError(400, 'نام فایل گزارش معتبر نیست.');
      return publishFactoryReport(reportFile);
    },
  },
  '/__factory/reports': {
    method: 'GET',
    run: listFactoryReports,
  },
  '/__factory/triage': {
    method: 'POST',
    run: ({ reportFile }) => loadQuarantineTriage(reportFile),
  },
  '/__factory/resolve': {
    method: 'POST',
    run: ({ reportFile, decisions }) => saveQuarantineDecisions(reportFile, decisions),
  },
  '/__factory/publish-reviewed': {
    method: 'POST',
    run: ({ reportFile, shard }) => publishQuarantineResolutions(reportFile, { rebuildShards: shard === true }),
  },
};

export function kankorDevFactoryBridge() {
  return {
    name: 'kankor-dev-factory-bridge',
    apply: 'serve',
    configureServer(server) {
      if (server.config.isProduction) return;
      server.middlewares.use((req, res, next) => {
        const pathname = req.url?.split('?')[0];
        if (!pathname?.startsWith('/__factory/')) return next();
        const endpoint = endpoints[pathname];

        void (async () => {
          try {
            checkOrigin(req);
            if (!endpoint) throw new RequestError(404, 'درخواست کارخانه پیدا نشد.');
            if (req.method !== endpoint.method) {
              res.setHeader('Allow', endpoint.method);
              throw new RequestError(405, 'روش درخواست معتبر نیست.');
            }
            const data = endpoint.method === 'POST' ? await readJsonBody(req) : undefined;
            reply(res, 200, endpoint.run(data));
          } catch (error) {
            if (error instanceof RequestError) {
              reply(res, error.status, { error: error.message });
            } else if (error.code || error instanceof SyntaxError) {
              server.config.logger.error(error.message);
              reply(res, 500, { error: 'خواندن یا نوشتن فایل‌های کارخانه ممکن نشد. پیام سرور را بررسی کنید.' });
            } else {
              reply(res, 400, { error: error.message });
            }
          }
        })();
      });
    },
  };
}
