/**
 * Bangladeshi SMS Gateway Integration Module
 * Supports:
 *   1. BulkSMSBD API      — https://bulksmsbd.net/api/smsapi & /api/getBalanceApi
 *   2. SSL Wireless REST  — https://smsplus.sslwireless.com/api/v3/send-sms (ISMS Plus v3)
 * Plus a deterministic Sandbox mode for safe end-to-end testing without spending SMS credits.
 */

export const BULKSMSBD_SEND_URL = 'https://bulksmsbd.net/api/smsapi';
export const BULKSMSBD_BALANCE_URL = 'https://bulksmsbd.net/api/getBalanceApi';
export const SSL_WIRELESS_DEFAULT_BASE = 'https://smsplus.sslwireless.com/api/v3';

export const BULKSMSBD_CODES = {
  202: 'SMS Submitted Successfully',
  1001: 'Invalid phone number',
  1002: 'Sender ID not correct or disabled',
  1003: 'Required fields missing — check API Key and Sender ID',
  1005: 'Internal gateway error',
  1006: 'Balance validity not available',
  1007: 'Balance insufficient',
  1011: 'User ID not found for this API key',
  1012: 'Masking SMS must be sent in Bengali (Unicode)',
  1013: 'Sender ID has no gateway assigned for this API key',
  1014: 'Sender type name not found for this Sender ID',
  1015: 'Sender ID has no valid gateway for this API key',
  1016: 'Active price info not found for this Sender ID',
  1017: 'Price info not found for this Sender ID',
  1018: 'Account is disabled by administrator',
  1019: 'Sender type price is disabled for this account',
  1020: 'Parent account not found',
  1021: 'Parent active price not found',
  1031: 'Account not verified — contact BulkSMSBD support',
  1032: 'IP address not whitelisted in BulkSMSBD portal',
};

const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

export function normalizeBdPhone(raw) {
  const ascii = String(raw ?? '').replace(/[০-৯]/g, (c) => String(BANGLA_DIGITS.indexOf(c)));
  const digits = ascii.replace(/\D/g, '');
  if (digits.startsWith('8801') && digits.length === 13) return digits.slice(2);
  if (digits.startsWith('008801') && digits.length === 15) return digits.slice(4);
  if (/^1[3-9]\d{8}$/.test(digits)) return `0${digits}`;
  return digits;
}

export function isValidBdPhone(phone) {
  return /^01[3-9]\d{8}$/.test(normalizeBdPhone(phone));
}

export function toBdMsisdn(phone) {
  const local = normalizeBdPhone(phone);
  return local.startsWith('01') ? `88${local}` : local;
}

export function isUnicodeText(text) {
  // eslint-disable-next-line no-control-regex
  return /[^\x00-\x7F]/.test(String(text ?? ''));
}

export function computeSmsSegments(message, language = 'en') {
  const str = String(message ?? '');
  const unicode = language === 'bn' || isUnicodeText(str);
  if (!str.length) return { segments: 0, unicode };
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  return {
    segments: str.length <= single ? 1 : Math.ceil(str.length / multi),
    unicode,
  };
}

/** Generates an SSL Wireless-compliant csms_id (strictly <= 20 alphanumeric chars). */
function makeCsmsId() {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `ED${ts}${rnd}`.slice(0, 20);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks remaining SMS balance for BulkSMSBD or SSL Wireless (or returns Sandbox balance).
 */
export async function checkGatewayBalance(settings) {
  const provider = settings.provider === 'sslwireless' ? 'sslwireless' : 'bulksmsbd';
  const mode = settings.mode === 'live' ? 'live' : 'sandbox';
  const costPerSms = Math.max(0.05, Number(settings.costPerSmsBdt) || 0.35);
  const checkedAt = new Date().toISOString();

  if (mode === 'sandbox') {
    const balance = Math.max(0, Math.round((Number(settings.sandboxBalanceBdt) || 0) * 100) / 100);
    return {
      ok: true,
      provider,
      mode,
      balance,
      currency: 'BDT',
      estimatedSms: Math.floor(balance / costPerSms),
      checkedAt,
      note: 'Sandbox simulated balance (no real gateway charges).',
    };
  }

  const apiKey = String(settings.apiKey || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      provider,
      mode,
      balance: null,
      currency: 'BDT',
      estimatedSms: null,
      checkedAt,
      error:
        provider === 'bulksmsbd'
          ? 'Please enter your BulkSMSBD API Key first.'
          : 'Please enter your SSL Wireless API Token first.',
    };
  }

  if (provider === 'bulksmsbd') {
    try {
      const body = new URLSearchParams({ api_key: apiKey });
      const res = await fetchWithTimeout(BULKSMSBD_BALANCE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      const text = await res.text();
      let parsed = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }

      if (parsed && parsed.balance !== undefined && !Number.isNaN(Number(parsed.balance))) {
        const balance = Math.round(Number(parsed.balance) * 100) / 100;
        return {
          ok: true,
          provider,
          mode,
          balance,
          currency: 'BDT',
          estimatedSms: Math.floor(balance / costPerSms),
          checkedAt,
          note: 'Live balance from bulksmsbd.net/api/getBalanceApi',
        };
      }

      const code = parsed?.response_code;
      const errMsg =
        parsed?.error_message ||
        (code && BULKSMSBD_CODES[code]) ||
        `Unexpected BulkSMSBD response (HTTP ${res.status}): ${text.slice(0, 160)}`;
      return {
        ok: false,
        provider,
        mode,
        balance: null,
        currency: 'BDT',
        estimatedSms: null,
        checkedAt,
        error: errMsg,
      };
    } catch (err) {
      return {
        ok: false,
        provider,
        mode,
        balance: null,
        currency: 'BDT',
        estimatedSms: null,
        checkedAt,
        error: `BulkSMSBD request failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  // SSL Wireless ISMS Plus v3: check /balance if enabled on the tenant's endpoint
  const baseUrl = String(settings.sslBaseUrl || SSL_WIRELESS_DEFAULT_BASE).replace(/\/+$/, '');
  const sid = String(settings.senderId || '').trim();
  try {
    const res = await fetchWithTimeout(`${baseUrl}/balance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ api_token: apiKey, sid }),
    });
    const text = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }

    const rawBal = parsed?.balance ?? parsed?.data?.balance ?? parsed?.credit ?? parsed?.sms_balance;
    if (res.ok && rawBal !== undefined && !Number.isNaN(Number(rawBal))) {
      const balance = Math.round(Number(rawBal) * 100) / 100;
      return {
        ok: true,
        provider,
        mode,
        balance,
        currency: parsed?.currency || 'SMS',
        estimatedSms: Math.floor(balance),
        checkedAt,
        note: `Live balance from ${baseUrl}`,
      };
    }

    return {
      ok: false,
      provider,
      mode,
      balance: null,
      currency: 'BDT',
      estimatedSms: null,
      checkedAt,
      error:
        parsed?.error_message ||
        'SSL Wireless ISMS Plus v3 restricts balance queries on some postpaid/IP-whitelisted accounts; verify balance in the SSL Wireless portal or enable IP whitelisting.',
    };
  } catch (err) {
    return {
      ok: false,
      provider,
      mode,
      balance: null,
      currency: 'BDT',
      estimatedSms: null,
      checkedAt,
      error: `SSL Wireless request failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * Sends a single personalized result SMS through BulkSMSBD or SSL Wireless (Live mode).
 */
export async function sendSingleLiveSms(settings, { phone, message, language }) {
  const provider = settings.provider === 'sslwireless' ? 'sslwireless' : 'bulksmsbd';
  const apiKey = String(settings.apiKey || '').trim();
  const senderId = String(settings.senderId || '').trim();

  if (!isValidBdPhone(phone)) {
    return {
      ok: false,
      status: 'Failed',
      responseCode: '1001',
      providerMessageId: '',
      errorMessage: `Invalid Bangladeshi mobile number "${phone}" (expected 01XXXXXXXXX).`,
    };
  }

  if (!apiKey || !senderId) {
    return {
      ok: false,
      status: 'Failed',
      responseCode: '1003',
      providerMessageId: '',
      errorMessage: 'Missing API Key/Token or Sender ID/SID in SMS Gateway Settings.',
    };
  }

  const msisdn = toBdMsisdn(phone);
  const { unicode } = computeSmsSegments(message, language);

  if (provider === 'bulksmsbd') {
    try {
      const form = new URLSearchParams({
        api_key: apiKey,
        type: unicode ? 'unicode' : 'text',
        number: msisdn,
        senderid: senderId,
        message,
      });
      const res = await fetchWithTimeout(BULKSMSBD_SEND_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      const text = await res.text();
      let parsed = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }

      const code = Number(parsed?.response_code ?? res.status);
      if (code === 202) {
        return {
          ok: true,
          status: 'Sent',
          responseCode: '202',
          providerMessageId: String(parsed?.message_id ?? parsed?.id ?? makeCsmsId()),
          errorMessage: '',
        };
      }

      return {
        ok: false,
        status: 'Failed',
        responseCode: String(code),
        providerMessageId: '',
        errorMessage:
          parsed?.error_message ||
          BULKSMSBD_CODES[code] ||
          `BulkSMSBD rejected request (code ${code}).`,
      };
    } catch (err) {
      return {
        ok: false,
        status: 'Failed',
        responseCode: 'NET_ERR',
        providerMessageId: '',
        errorMessage: `Network error calling BulkSMSBD: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  // SSL Wireless ISMS Plus v3 REST API (/send-sms)
  const baseUrl = String(settings.sslBaseUrl || SSL_WIRELESS_DEFAULT_BASE).replace(/\/+$/, '');
  const csmsId = makeCsmsId();
  try {
    const res = await fetchWithTimeout(`${baseUrl}/send-sms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        api_token: apiKey,
        sid: senderId,
        msisdn,
        sms: message,
        csms_id: csmsId,
      }),
    });
    const text = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }

    const statusStr = String(parsed?.status || '').toUpperCase();
    const statusCode = Number(parsed?.status_code ?? res.status);
    const info = Array.isArray(parsed?.smsinfo) ? parsed.smsinfo[0] : null;
    const smsStatus = String(info?.sms_status || '').toUpperCase();

    if (statusStr === 'SUCCESS' && statusCode === 200 && (!smsStatus || smsStatus === 'SUCCESS')) {
      return {
        ok: true,
        status: 'Sent',
        responseCode: String(statusCode),
        providerMessageId: String(info?.reference_id || csmsId),
        errorMessage: '',
      };
    }

    return {
      ok: false,
      status: 'Failed',
      responseCode: String(statusCode),
      providerMessageId: String(info?.reference_id || ''),
      errorMessage:
        info?.status_message ||
        parsed?.error_message ||
        `SSL Wireless rejected request (status ${statusStr || statusCode}).`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'Failed',
      responseCode: 'NET_ERR',
      providerMessageId: '',
      errorMessage: `Network error calling SSL Wireless: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
