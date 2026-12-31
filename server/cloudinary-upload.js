/**
 * Cloudinary upload helper (Node.js & Cloudflare Workers compatible).
 *
 * Uses native Web Fetch + FormData + SHA-1 request signing instead of the Node-only
 * cloudinary SDK or sharp native binaries, so it runs identically in Node.js and
 * Cloudflare Workers. Image downscaling (e.g. maxDim: 512 or 1280) is performed
 * via Cloudinary incoming transformations (`c_limit,w_<maxDim>,h_<maxDim>`).
 */

const crypto = require('crypto');

function getCredentials() {
    const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim();
    const apiKey = String(process.env.CLOUDINARY_API_KEY || '').trim();
    const apiSecret = String(process.env.CLOUDINARY_API_SECRET || '')
        .trim()
        .replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
    return { cloudName, apiKey, apiSecret };
}

/**
 * Returns true when all three Cloudinary variables are present.
 */
function isConfigured() {
    const { cloudName, apiKey, apiSecret } = getCredentials();
    return Boolean(cloudName && apiKey && apiSecret);
}

/**
 * Equivalent to cloudinary.utils.api_sign_request(paramsToSign, apiSecret).
 */
function signCloudinaryParams(paramsToSign, apiSecret) {
    const entries = Object.keys(paramsToSign || {})
        .filter((k) => {
            if (k === 'file' || k === 'cloud_name' || k === 'resource_type' || k === 'api_key') return false;
            const v = paramsToSign[k];
            return v !== undefined && v !== null && v !== '';
        })
        .sort()
        .map((k) => {
            const v = paramsToSign[k];
            const serialized = Array.isArray(v) ? v.join(',') : String(v);
            return `${k}=${serialized}`;
        });

    const toSign = entries.join('&') + apiSecret;
    return crypto.createHash('sha1').update(toSign, 'utf8').digest('hex');
}

/**
 * Uploads one image buffer and resolves to its https secure_url.
 *
 * @param {Buffer|Uint8Array} buffer   the validated image bytes
 * @param {string} folder              Cloudinary folder, e.g. "calzada/posts/<postId>"
 * @param {string} publicId            filename within that folder (no extension)
 * @param {{ maxDim?: number, mimeType?: string }} [options]
 * @returns {Promise<{url: string, publicId: string}>}
 */
async function uploadBuffer(buffer, folder, publicId, options = {}) {
    const { cloudName, apiKey, apiSecret } = getCredentials();
    if (!cloudName || !apiKey || !apiSecret) {
        throw new Error('Cloudinary credentials are not configured');
    }

    const timestamp = String(Math.round(Date.now() / 1000));
    const maxDim = Number(options.maxDim) > 0 ? Math.round(Number(options.maxDim)) : 0;
    const transformation = maxDim > 0
        ? `c_limit,w_${maxDim},h_${maxDim}/q_auto,f_auto`
        : 'q_auto,f_auto';

    const paramsToSign = {
        folder,
        overwrite: 'true',
        public_id: publicId,
        timestamp,
        transformation
    };

    const signature = signCloudinaryParams(paramsToSign, apiSecret);

    const form = new FormData();
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const blob = new Blob([bytes], { type: options.mimeType || 'application/octet-stream' });
    form.append('file', blob, `${publicId}.img`);
    form.append('api_key', apiKey);
    form.append('signature', signature);
    for (const [k, v] of Object.entries(paramsToSign)) {
        form.append(k, String(v));
    }

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`;
    const resp = await fetch(endpoint, { method: 'POST', body: form });
    let result = null;
    try {
        result = await resp.json();
    } catch (_) {
        result = null;
    }

    if (!resp.ok) {
        const msg = (result && result.error && result.error.message) || `Cloudinary upload failed (HTTP ${resp.status})`;
        throw new Error(msg);
    }
    if (!result || !result.secure_url) {
        throw new Error('Cloudinary returned no secure_url');
    }
    return { url: result.secure_url, publicId: result.public_id };
}

/**
 * Best-effort delete. Never throws.
 */
async function destroyByUrl(secureUrl) {
    if (!isConfigured() || typeof secureUrl !== 'string') return false;
    const publicId = publicIdFromUrl(secureUrl);
    if (!publicId) return false;
    try {
        const { cloudName, apiKey, apiSecret } = getCredentials();
        const timestamp = String(Math.round(Date.now() / 1000));
        const paramsToSign = { public_id: publicId, timestamp };
        const signature = signCloudinaryParams(paramsToSign, apiSecret);

        const body = new URLSearchParams({
            public_id: publicId,
            timestamp,
            api_key: apiKey,
            signature
        });

        const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`;
        const resp = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: body.toString()
        });
        return resp.ok;
    } catch (err) {
        console.warn('Cloudinary delete failed (ignored):', err.message);
        return false;
    }
}

/**
 * Recovers the public_id from a delivery URL.
 */
function publicIdFromUrl(secureUrl) {
    if (typeof secureUrl !== 'string') return null;
    const match = secureUrl.match(/\/upload\/(?:v\d+\/)?(.+)\.[a-zA-Z0-9]+$/);
    return match ? match[1] : null;
}

module.exports = { uploadBuffer, destroyByUrl, publicIdFromUrl, isConfigured, signCloudinaryParams };
