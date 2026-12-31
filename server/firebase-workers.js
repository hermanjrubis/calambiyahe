/**
 * Worker-compatible Firebase Admin Auth & Firestore v1 REST implementation.
 *
 * Uses native Web Fetch + Web Crypto (crypto.subtle RS256) with zero gRPC / node:http2
 * dependencies, so it runs natively on Cloudflare Workers as well as standard Node.js 20+.
 */

const crypto = require('crypto');

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SECURETOKEN_JWK_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const OAUTH_SCOPES = [
    'https://www.googleapis.com/auth/datastore',
    'https://www.googleapis.com/auth/identitytoolkit',
    'https://www.googleapis.com/auth/userinfo.email'
].join(' ');

const SENTINEL_KEY = '__calzadaFirestoreSentinel';

class Timestamp {
    constructor(seconds, nanoseconds = 0) {
        this._seconds = Math.trunc(Number(seconds) || 0);
        this._nanoseconds = Math.trunc(Number(nanoseconds) || 0);
        this.seconds = this._seconds;
        this.nanoseconds = this._nanoseconds;
    }

    toMillis() {
        return this._seconds * 1000 + Math.floor(this._nanoseconds / 1e6);
    }

    toDate() {
        return new Date(this.toMillis());
    }

    valueOf() {
        return String(this.toMillis());
    }

    static now() {
        return Timestamp.fromMillis(Date.now());
    }

    static fromDate(date) {
        const d = date instanceof Date ? date : new Date(date);
        return Timestamp.fromMillis(d.getTime());
    }

    static fromMillis(ms) {
        const seconds = Math.floor(ms / 1000);
        const nanoseconds = Math.round((ms - seconds * 1000) * 1e6);
        return new Timestamp(seconds, nanoseconds);
    }
}

const FieldValue = {
    serverTimestamp() {
        return { [SENTINEL_KEY]: 'SERVER_TIMESTAMP' };
    },
    delete() {
        return { [SENTINEL_KEY]: 'DELETE_FIELD' };
    },
    increment(n) {
        return { [SENTINEL_KEY]: 'INCREMENT', value: Number(n) || 0 };
    },
    arrayUnion(...elements) {
        return { [SENTINEL_KEY]: 'ARRAY_UNION', elements };
    },
    arrayRemove(...elements) {
        return { [SENTINEL_KEY]: 'ARRAY_REMOVE', elements };
    }
};

function isSentinel(v) {
    return Boolean(v && typeof v === 'object' && v[SENTINEL_KEY]);
}

function base64UrlEncodeBytes(bytes) {
    return Buffer.from(bytes)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');
}

function base64UrlEncodeJson(obj) {
    return base64UrlEncodeBytes(Buffer.from(JSON.stringify(obj), 'utf8'));
}

function base64UrlDecodeToBytes(b64url) {
    const padded = String(b64url).replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function pemToArrayBuffer(pem) {
    const clean = String(pem)
        .replace(/-----BEGIN PRIVATE KEY-----/g, '')
        .replace(/-----END PRIVATE KEY-----/g, '')
        .replace(/\s+/g, '');
    const buf = Buffer.from(clean, 'base64');
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

let cachedServiceAccount = null;
let cachedServiceAccountSource = null;
let cachedCryptoKey = null;
let cachedAccessToken = null;
let cachedAccessTokenExpMs = 0;

function parseServiceAccountInput(keyInput) {
    if (!keyInput) return null;
    let parsed = null;
    if (typeof keyInput === 'object') {
        parsed = { ...keyInput };
    } else if (typeof keyInput === 'string') {
        const trimmed = keyInput.trim();
        if (!trimmed) return null;
        try {
            parsed = JSON.parse(trimmed);
        } catch (_) {
            try {
                // Handle .dev.vars / dotenv parsers that turn \\n inside a JSON string into literal newlines
                const repaired = trimmed.startsWith('{') ? trimmed.replace(/\r?\n/g, '\\n') : '';
                parsed = repaired ? JSON.parse(repaired) : JSON.parse(Buffer.from(trimmed, 'base64').toString('utf8'));
            } catch (err) {
                try {
                    parsed = JSON.parse(Buffer.from(trimmed, 'base64').toString('utf8'));
                } catch (err2) {
                    console.error('[FIREBASE-REST] Failed to parse FIREBASE_SERVICE_ACCOUNT_KEY:', err2.message);
                    return null;
                }
            }
        }
    }
    if (parsed && typeof parsed.private_key === 'string') {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    if (!parsed || !parsed.project_id || !parsed.client_email || !parsed.private_key) {
        return null;
    }
    return parsed;
}

function getServiceAccount() {
    const envVal = process.env.FIREBASE_SERVICE_ACCOUNT_KEY || '';
    if (envVal && envVal === cachedServiceAccountSource && cachedServiceAccount) {
        return cachedServiceAccount;
    }
    if (envVal) {
        const parsed = parseServiceAccountInput(envVal);
        if (parsed) {
            cachedServiceAccount = parsed;
            cachedServiceAccountSource = envVal;
            cachedCryptoKey = null;
            return parsed;
        }
    }
    if (cachedServiceAccount) return cachedServiceAccount;

    // Local Node fallback: server/serviceAccountKey.json when running locally outside Workers
    try {
        const fs = require('fs');
        const path = require('path');
        const localKeyPath = path.resolve(__dirname, 'serviceAccountKey.json');
        if (typeof fs.existsSync === 'function' && fs.existsSync(localKeyPath)) {
            const raw = fs.readFileSync(localKeyPath, 'utf8');
            const parsed = parseServiceAccountInput(raw);
            if (parsed) {
                cachedServiceAccount = parsed;
                cachedServiceAccountSource = 'local_file';
                cachedCryptoKey = null;
                return parsed;
            }
        }
    } catch (_) {
        // Ignore on Cloudflare Workers where local serviceAccountKey.json is not on disk
    }
    return null;
}

async function getSigningKey(privateKeyPem) {
    if (cachedCryptoKey) return cachedCryptoKey;
    const pkcs8 = pemToArrayBuffer(privateKeyPem);
    cachedCryptoKey = await crypto.subtle.importKey(
        'pkcs8',
        pkcs8,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['sign']
    );
    return cachedCryptoKey;
}

async function getGoogleAccessToken() {
    const sa = getServiceAccount();
    if (!sa) {
        throw new Error('Firebase service account credentials are not configured (FIREBASE_SERVICE_ACCOUNT_KEY)');
    }
    const nowMs = Date.now();
    if (cachedAccessToken && nowMs < cachedAccessTokenExpMs - 120000) {
        return { accessToken: cachedAccessToken, projectId: sa.project_id };
    }

    const nowSec = Math.floor(nowMs / 1000);
    const header = { alg: 'RS256', typ: 'JWT' };
    const payload = {
        iss: sa.client_email,
        sub: sa.client_email,
        aud: GOOGLE_TOKEN_URL,
        iat: nowSec,
        exp: nowSec + 3600,
        scope: OAUTH_SCOPES
    };

    const unsignedJwt = `${base64UrlEncodeJson(header)}.${base64UrlEncodeJson(payload)}`;
    const key = await getSigningKey(sa.private_key);
    const sigBuf = await crypto.subtle.sign(
        'RSASSA-PKCS1-v1_5',
        key,
        Buffer.from(unsignedJwt, 'utf8')
    );
    const assertion = `${unsignedJwt}.${base64UrlEncodeBytes(new Uint8Array(sigBuf))}`;

    const body = new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion
    });

    const resp = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString()
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || !data.access_token) {
        throw new Error(`Failed to obtain Google OAuth2 token (HTTP ${resp.status}): ${JSON.stringify(data)}`);
    }

    cachedAccessToken = data.access_token;
    cachedAccessTokenExpMs = nowMs + (Number(data.expires_in) || 3600) * 1000;
    return { accessToken: cachedAccessToken, projectId: sa.project_id };
}

// ─────────────────────────────────────────────────────────────────────────────
// FIREBASE AUTH (JWT Verification + Identity Toolkit v1 REST)
// ─────────────────────────────────────────────────────────────────────────────

let cachedJwks = null;
let cachedJwksExpMs = 0;

async function getFirebasePublicJwks(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && cachedJwks && now < cachedJwksExpMs) {
        return cachedJwks;
    }
    const resp = await fetch(SECURETOKEN_JWK_URL);
    if (!resp.ok) {
        throw new Error(`Failed to fetch Firebase public JWKs (HTTP ${resp.status})`);
    }
    const cc = resp.headers.get('cache-control') || '';
    const maxAgeMatch = cc.match(/max-age=(\d+)/i);
    const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
    const body = await resp.json();
    const keyMap = new Map();
    for (const jwk of (body.keys || [])) {
        if (jwk.kid) {
            const cryptoKey = await crypto.subtle.importKey(
                'jwk',
                jwk,
                { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
                false,
                ['verify']
            );
            keyMap.set(jwk.kid, cryptoKey);
        }
    }
    cachedJwks = keyMap;
    cachedJwksExpMs = now + ttlMs;
    return keyMap;
}

function getProjectId() {
    const sa = getServiceAccount();
    return (sa && sa.project_id) || process.env.FIREBASE_PROJECT_ID || 'calzada-web';
}

function normalizeIdentityToolkitUser(u) {
    let customClaims = {};
    if (u.customAttributes) {
        try { customClaims = JSON.parse(u.customAttributes); } catch (_) { customClaims = {}; }
    }
    return {
        uid: u.localId,
        email: u.email || undefined,
        emailVerified: Boolean(u.emailVerified),
        displayName: u.displayName || undefined,
        photoURL: u.photoUrl || undefined,
        disabled: Boolean(u.disabled),
        customClaims,
        providerData: Array.isArray(u.providerUserInfo)
            ? u.providerUserInfo.map((p) => ({
                providerId: p.providerId,
                uid: p.rawId || p.federatedId || p.email || '',
                displayName: p.displayName || undefined,
                email: p.email || undefined,
                photoURL: p.photoUrl || undefined
            }))
            : []
    };
}

const restAuthInstance = {
    async verifyIdToken(idToken) {
        const token = String(idToken || '').trim();
        const parts = token.split('.');
        if (parts.length !== 3) {
            const e = new Error('Decoding Firebase ID token failed.');
            e.code = 'auth/argument-error';
            throw e;
        }
        let header, payload;
        try {
            header = JSON.parse(base64UrlDecodeToBytes(parts[0]).toString('utf8'));
            payload = JSON.parse(base64UrlDecodeToBytes(parts[1]).toString('utf8'));
        } catch (_) {
            const e = new Error('Invalid JWT JSON structure.');
            e.code = 'auth/argument-error';
            throw e;
        }

        if (header.alg !== 'RS256' || !header.kid) {
            const e = new Error('Firebase ID token has invalid algorithm or missing kid.');
            e.code = 'auth/argument-error';
            throw e;
        }

        const projectId = getProjectId();
        const nowSec = Math.floor(Date.now() / 1000);

        if (payload.aud !== projectId) {
            const e = new Error(`Firebase ID token has incorrect "aud" claim (${payload.aud}).`);
            e.code = 'auth/argument-error';
            throw e;
        }
        if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
            const e = new Error('Firebase ID token has incorrect "iss" claim.');
            e.code = 'auth/argument-error';
            throw e;
        }
        if (!payload.sub || typeof payload.sub !== 'string') {
            const e = new Error('Firebase ID token has empty "sub" claim.');
            e.code = 'auth/argument-error';
            throw e;
        }
        if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
            const e = new Error('Firebase ID token has expired.');
            e.code = 'auth/id-token-expired';
            throw e;
        }

        let jwks = await getFirebasePublicJwks(false);
        let pubKey = jwks.get(header.kid);
        if (!pubKey) {
            jwks = await getFirebasePublicJwks(true);
            pubKey = jwks.get(header.kid);
        }
        if (!pubKey) {
            const e = new Error('Firebase ID token "kid" does not match any public key.');
            e.code = 'auth/argument-error';
            throw e;
        }

        const signedData = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
        const sigBytes = base64UrlDecodeToBytes(parts[2]);
        const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', pubKey, sigBytes, signedData);
        if (!valid) {
            const e = new Error('Firebase ID token signature verification failed.');
            e.code = 'auth/argument-error';
            throw e;
        }

        return {
            ...payload,
            uid: payload.sub
        };
    },

    async getUser(uid) {
        const { accessToken, projectId } = await getGoogleAccessToken();
        const resp = await fetch(
            `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:lookup`,
            {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ localId: [String(uid)] })
            }
        );
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
            const err = new Error((data.error && data.error.message) || `getUser failed (${resp.status})`);
            err.code = 'auth/internal-error';
            throw err;
        }
        if (!data.users || !data.users.length) {
            const err = new Error('There is no user record corresponding to the provided identifier.');
            err.code = 'auth/user-not-found';
            throw err;
        }
        return normalizeIdentityToolkitUser(data.users[0]);
    },

    async getUserByEmail(email) {
        const { accessToken, projectId } = await getGoogleAccessToken();
        const resp = await fetch(
            `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:lookup`,
            {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ email: [String(email).trim()] })
            }
        );
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
            const err = new Error((data.error && data.error.message) || `getUserByEmail failed (${resp.status})`);
            err.code = 'auth/internal-error';
            throw err;
        }
        if (!data.users || !data.users.length) {
            const err = new Error('There is no user record corresponding to the provided identifier.');
            err.code = 'auth/user-not-found';
            throw err;
        }
        return normalizeIdentityToolkitUser(data.users[0]);
    },

    async updateUser(uid, properties = {}) {
        const { accessToken, projectId } = await getGoogleAccessToken();
        const payload = { localId: String(uid) };
        const deleteAttribute = [];

        if ('photoURL' in properties) {
            if (properties.photoURL === null) {
                deleteAttribute.push('PHOTO_URL');
            } else if (typeof properties.photoURL === 'string') {
                payload.photoUrl = properties.photoURL;
            }
        }
        if ('displayName' in properties) {
            if (properties.displayName === null) {
                deleteAttribute.push('DISPLAY_NAME');
            } else if (typeof properties.displayName === 'string') {
                payload.displayName = properties.displayName;
            }
        }
        if (deleteAttribute.length) payload.deleteAttribute = deleteAttribute;

        const resp = await fetch(
            `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:update`,
            {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(payload)
            }
        );
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
            throw new Error((data.error && data.error.message) || `updateUser failed (${resp.status})`);
        }
        return this.getUser(uid);
    },

    async generatePasswordResetLink(email, actionCodeSettings) {
        const { accessToken, projectId } = await getGoogleAccessToken();
        const body = {
            requestType: 'PASSWORD_RESET',
            email: String(email).trim(),
            returnOobLink: true
        };
        if (actionCodeSettings && actionCodeSettings.url) {
            body.continueUrl = actionCodeSettings.url;
        }
        const resp = await fetch(
            `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:sendOobCode`,
            {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(body)
            }
        );
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.oobLink) {
            const msg = (data.error && data.error.message) || `generatePasswordResetLink failed (${resp.status})`;
            const err = new Error(msg);
            if (msg.includes('EMAIL_NOT_FOUND')) err.code = 'auth/user-not-found';
            throw err;
        }
        return data.oobLink;
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// FIRESTORE v1 REST ENGINE
// ─────────────────────────────────────────────────────────────────────────────

function escapeFieldSegment(seg) {
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(seg)) return seg;
    return '`' + String(seg).replace(/\\/g, '\\\\').replace(/`/g, '\\`') + '`';
}

function formatFieldPath(segments) {
    return segments.map(escapeFieldSegment).join('.');
}

function jsToFirestoreValue(val) {
    if (val === null || val === undefined) {
        return { nullValue: null };
    }
    if (typeof val === 'boolean') {
        return { booleanValue: val };
    }
    if (typeof val === 'number') {
        if (Number.isInteger(val) && Number.isSafeInteger(val)) {
            return { integerValue: String(val) };
        }
        return { doubleValue: val };
    }
    if (typeof val === 'string') {
        return { stringValue: val };
    }
    if (val instanceof Date) {
        return { timestampValue: val.toISOString() };
    }
    if (val instanceof Timestamp || (typeof val === 'object' && typeof val.toDate === 'function')) {
        return { timestampValue: val.toDate().toISOString() };
    }
    if (Array.isArray(val)) {
        return { arrayValue: { values: val.map(jsToFirestoreValue) } };
    }
    if (typeof val === 'object') {
        const fields = {};
        for (const [k, v] of Object.entries(val)) {
            if (v === undefined || isSentinel(v)) continue;
            fields[k] = jsToFirestoreValue(v);
        }
        return { mapValue: { fields } };
    }
    return { stringValue: String(val) };
}

function firestoreValueToJs(v) {
    if (!v || typeof v !== 'object') return null;
    if ('nullValue' in v) return null;
    if ('booleanValue' in v) return Boolean(v.booleanValue);
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return Number(v.doubleValue);
    if ('stringValue' in v) return v.stringValue;
    if ('timestampValue' in v) return Timestamp.fromDate(new Date(v.timestampValue));
    if ('bytesValue' in v) return Buffer.from(v.bytesValue, 'base64');
    if ('referenceValue' in v) return v.referenceValue;
    if ('geoPointValue' in v) {
        return {
            latitude: Number(v.geoPointValue.latitude) || 0,
            longitude: Number(v.geoPointValue.longitude) || 0
        };
    }
    if ('arrayValue' in v) {
        return ((v.arrayValue && v.arrayValue.values) || []).map(firestoreValueToJs);
    }
    if ('mapValue' in v) {
        return firestoreFieldsToJs((v.mapValue && v.mapValue.fields) || {});
    }
    return null;
}

function firestoreFieldsToJs(fields) {
    const out = {};
    if (!fields) return out;
    for (const [k, v] of Object.entries(fields)) {
        out[k] = firestoreValueToJs(v);
    }
    return out;
}

function sentinelToTransform(fieldPath, sentinel) {
    const kind = sentinel[SENTINEL_KEY];
    if (kind === 'SERVER_TIMESTAMP') {
        return { fieldPath, setToServerValue: 'REQUEST_TIME' };
    }
    if (kind === 'INCREMENT') {
        return { fieldPath, increment: jsToFirestoreValue(sentinel.value) };
    }
    if (kind === 'ARRAY_UNION') {
        return { fieldPath, appendMissingElements: { values: (sentinel.elements || []).map(jsToFirestoreValue) } };
    }
    if (kind === 'ARRAY_REMOVE') {
        return { fieldPath, removeAllFromArray: { values: (sentinel.elements || []).map(jsToFirestoreValue) } };
    }
    return null;
}

function isPlainObject(obj) {
    if (!obj || typeof obj !== 'object') return false;
    if (obj instanceof Date || obj instanceof Timestamp || Array.isArray(obj) || isSentinel(obj)) return false;
    if (typeof obj.toDate === 'function') return false;
    return true;
}

/**
 * Encodes an object for set() / set(..., { merge: true }) / create(), extracting
 * fieldTransforms and updateMask leaf paths.
 */
function encodeDocumentForSet(data, collectMask) {
    const fields = {};
    const transforms = [];
    const maskPaths = [];

    function walk(obj, targetFields, pathPrefix) {
        for (const [key, val] of Object.entries(obj || {})) {
            if (val === undefined) continue;
            const curPath = [...pathPrefix, key];
            const fp = formatFieldPath(curPath);

            if (isSentinel(val)) {
                if (val[SENTINEL_KEY] === 'DELETE_FIELD') {
                    if (collectMask) maskPaths.push(fp);
                } else {
                    const tr = sentinelToTransform(fp, val);
                    if (tr) transforms.push(tr);
                }
                continue;
            }

            if (isPlainObject(val) && Object.keys(val).length > 0) {
                const childFields = {};
                walk(val, childFields, curPath);
                if (Object.keys(childFields).length > 0) {
                    targetFields[key] = { mapValue: { fields: childFields } };
                }
            } else {
                targetFields[key] = jsToFirestoreValue(val);
                if (collectMask) maskPaths.push(fp);
            }
        }
    }

    walk(data, fields, []);
    return { fields, transforms, maskPaths };
}

/**
 * Encodes an object for update(), supporting dot-notation field keys (e.g. "delistRequest.status").
 */
function encodeDocumentForUpdate(data) {
    const fields = {};
    const transforms = [];
    const maskPaths = [];

    function setNestedField(rootFields, segments, firestoreVal) {
        let cur = rootFields;
        for (let i = 0; i < segments.length - 1; i++) {
            const seg = segments[i];
            if (!cur[seg] || !cur[seg].mapValue) {
                cur[seg] = { mapValue: { fields: {} } };
            }
            cur = cur[seg].mapValue.fields;
        }
        cur[segments[segments.length - 1]] = firestoreVal;
    }

    for (const [rawKey, val] of Object.entries(data || {})) {
        if (val === undefined) continue;
        const segments = String(rawKey).split('.');
        const fp = formatFieldPath(segments);

        if (isSentinel(val)) {
            if (val[SENTINEL_KEY] === 'DELETE_FIELD') {
                maskPaths.push(fp);
            } else {
                const tr = sentinelToTransform(fp, val);
                if (tr) transforms.push(tr);
            }
            continue;
        }

        setNestedField(fields, segments, jsToFirestoreValue(val));
        maskPaths.push(fp);
    }

    return { fields, transforms, maskPaths };
}

function buildWriteOperation(projectId, kind, docPath, data, options) {
    const docName = `projects/${projectId}/databases/(default)/documents/${docPath}`;

    if (kind === 'delete') {
        return { delete: docName };
    }

    if (kind === 'update') {
        const { fields, transforms, maskPaths } = encodeDocumentForUpdate(data);
        const write = {
            update: { name: docName, fields },
            updateMask: { fieldPaths: maskPaths },
            currentDocument: { exists: true }
        };
        if (transforms.length > 0) write.updateTransforms = transforms;
        return write;
    }

    const isMerge = Boolean(options && options.merge);
    const { fields, transforms, maskPaths } = encodeDocumentForSet(data, isMerge);
    const write = {
        update: { name: docName, fields }
    };
    if (isMerge) {
        write.updateMask = { fieldPaths: maskPaths };
    }
    if (kind === 'create') {
        write.currentDocument = { exists: false };
    }
    if (transforms.length > 0) {
        write.updateTransforms = transforms;
    }
    return write;
}

function randomAutoId() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = crypto.randomBytes(20);
    let id = '';
    for (let i = 0; i < 20; i++) {
        id += chars[bytes[i] % chars.length];
    }
    return id;
}

function normalizePath(p) {
    return String(p || '').replace(/^\/+|\/+$/g, '');
}

function relativeDocPathFromResourceName(resourceName) {
    const marker = '/databases/(default)/documents/';
    const idx = resourceName.indexOf(marker);
    return idx >= 0 ? resourceName.slice(idx + marker.length) : resourceName;
}

class DocumentSnapshot {
    constructor(ref, rawDoc) {
        this.ref = ref;
        this.id = ref.id;
        this.exists = Boolean(rawDoc && rawDoc.name);
        this._fields = (rawDoc && rawDoc.fields) || null;
        this.createTime = rawDoc && rawDoc.createTime ? Timestamp.fromDate(new Date(rawDoc.createTime)) : undefined;
        this.updateTime = rawDoc && rawDoc.updateTime ? Timestamp.fromDate(new Date(rawDoc.updateTime)) : undefined;
    }

    data() {
        if (!this.exists) return undefined;
        return firestoreFieldsToJs(this._fields || {});
    }

    get(fieldPath) {
        if (!this.exists) return undefined;
        const parts = String(fieldPath).split('.');
        let cur = this.data();
        for (const p of parts) {
            if (cur == null || typeof cur !== 'object') return undefined;
            cur = cur[p];
        }
        return cur;
    }
}

class QuerySnapshot {
    constructor(docs) {
        this.docs = docs;
        this.size = docs.length;
        this.empty = docs.length === 0;
    }

    forEach(callback) {
        this.docs.forEach(callback);
    }
}

const OP_MAP = {
    '==': 'EQUAL',
    '!=': 'NOT_EQUAL',
    '<': 'LESS_THAN',
    '<=': 'LESS_THAN_OR_EQUAL',
    '>': 'GREATER_THAN',
    '>=': 'GREATER_THAN_OR_EQUAL',
    'in': 'IN',
    'not-in': 'NOT_IN',
    'array-contains': 'ARRAY_CONTAINS',
    'array-contains-any': 'ARRAY_CONTAINS_ANY'
};

class Query {
    constructor(db, { parentDocPath = '', collectionId, allDescendants = false, filters = [], orders = [], limitCount = null }) {
        this._db = db;
        this._parentDocPath = parentDocPath;
        this._collectionId = collectionId;
        this._allDescendants = allDescendants;
        this._filters = filters;
        this._orders = orders;
        this._limitCount = limitCount;
    }

    _clone(overrides) {
        return new Query(this._db, {
            parentDocPath: this._parentDocPath,
            collectionId: this._collectionId,
            allDescendants: this._allDescendants,
            filters: [...this._filters],
            orders: [...this._orders],
            limitCount: this._limitCount,
            ...overrides
        });
    }

    where(fieldPath, opStr, value) {
        const op = OP_MAP[opStr];
        if (!op) throw new Error(`Unsupported Firestore query operator: ${opStr}`);
        return this._clone({
            filters: [...this._filters, { fieldPath, op, value }]
        });
    }

    orderBy(fieldPath, directionStr = 'asc') {
        const direction = String(directionStr).toLowerCase() === 'desc' ? 'DESCENDING' : 'ASCENDING';
        return this._clone({
            orders: [...this._orders, { fieldPath, direction }]
        });
    }

    limit(n) {
        return this._clone({ limitCount: Math.max(0, Math.trunc(Number(n))) });
    }

    _buildStructuredQuery() {
        const sq = {
            from: [{
                collectionId: this._collectionId,
                ...(this._allDescendants ? { allDescendants: true } : {})
            }]
        };

        if (this._filters.length === 1) {
            sq.where = this._encodeFilter(this._filters[0]);
        } else if (this._filters.length > 1) {
            sq.where = {
                compositeFilter: {
                    op: 'AND',
                    filters: this._filters.map((f) => this._encodeFilter(f))
                }
            };
        }

        if (this._orders.length > 0) {
            sq.orderBy = this._orders.map((o) => ({
                field: { fieldPath: o.fieldPath },
                direction: o.direction
            }));
        }

        if (this._limitCount !== null) {
            sq.limit = this._limitCount;
        }

        return sq;
    }

    _encodeFilter(f) {
        if ((f.op === 'EQUAL' || f.op === 'NOT_EQUAL') && (f.value === null || (typeof f.value === 'number' && Number.isNaN(f.value)))) {
            let unaryOp;
            if (f.value === null) {
                unaryOp = f.op === 'EQUAL' ? 'IS_NULL' : 'IS_NOT_NULL';
            } else {
                unaryOp = f.op === 'EQUAL' ? 'IS_NAN' : 'IS_NOT_NAN';
            }
            return {
                unaryFilter: {
                    field: { fieldPath: f.fieldPath },
                    op: unaryOp
                }
            };
        }
        return {
            fieldFilter: {
                field: { fieldPath: f.fieldPath },
                op: f.op,
                value: jsToFirestoreValue(f.value)
            }
        };
    }

    async get(transactionId = null) {
        const structuredQuery = this._buildStructuredQuery();
        const body = { structuredQuery };
        if (transactionId) body.transaction = transactionId;

        const parentSuffix = this._parentDocPath ? `/${this._parentDocPath}` : '';
        const rows = await this._db._request('POST', `/documents${parentSuffix}:runQuery`, body);
        const docs = [];
        if (Array.isArray(rows)) {
            for (const row of rows) {
                if (row && row.document && row.document.name) {
                    const relPath = relativeDocPathFromResourceName(row.document.name);
                    const docRef = this._db.doc(relPath);
                    docs.push(new DocumentSnapshot(docRef, row.document));
                }
            }
        }
        return new QuerySnapshot(docs);
    }

    count() {
        const query = this;
        return {
            async get() {
                const structuredQuery = query._buildStructuredQuery();
                const parentSuffix = query._parentDocPath ? `/${query._parentDocPath}` : '';
                const rows = await query._db._request('POST', `/documents${parentSuffix}:runAggregationQuery`, {
                    structuredAggregationQuery: {
                        structuredQuery,
                        aggregations: [{ alias: 'count', count: {} }]
                    }
                });
                let countVal = 0;
                if (Array.isArray(rows) && rows[0] && rows[0].result && rows[0].result.aggregateFields && rows[0].result.aggregateFields.count) {
                    countVal = Number(firestoreValueToJs(rows[0].result.aggregateFields.count)) || 0;
                }
                return {
                    data() {
                        return { count: countVal };
                    }
                };
            }
        };
    }
}

class CollectionReference extends Query {
    constructor(db, path) {
        const clean = normalizePath(path);
        const parts = clean.split('/').filter(Boolean);
        if (parts.length === 0 || parts.length % 2 === 0) {
            throw new Error(`Invalid Firestore collection path: "${path}"`);
        }
        const collectionId = parts[parts.length - 1];
        const parentDocPath = parts.slice(0, -1).join('/');
        super(db, { parentDocPath, collectionId, allDescendants: false });
        this.id = collectionId;
        this.path = clean;
        this.parent = parentDocPath ? new DocumentReference(db, parentDocPath) : null;
    }

    doc(docId) {
        const id = docId ? normalizePath(docId) : randomAutoId();
        return new DocumentReference(this._db, `${this.path}/${id}`);
    }

    async add(data) {
        const ref = this.doc();
        await ref.create(data);
        return ref;
    }
}

class DocumentReference {
    constructor(db, path) {
        const clean = normalizePath(path);
        const parts = clean.split('/').filter(Boolean);
        if (parts.length < 2 || parts.length % 2 !== 0) {
            throw new Error(`Invalid Firestore document path: "${path}"`);
        }
        this._db = db;
        this.path = clean;
        this.id = parts[parts.length - 1];
        this._parentPath = parts.slice(0, -1).join('/');
    }

    get parent() {
        return new CollectionReference(this._db, this._parentPath);
    }

    collection(subPath) {
        return new CollectionReference(this._db, `${this.path}/${normalizePath(subPath)}`);
    }

    async get(transactionId = null) {
        const qs = transactionId ? `?transaction=${encodeURIComponent(transactionId)}` : '';
        const res = await this._db._request('GET', `/documents/${this.path}${qs}`, null, { allow404: true });
        if (!res) {
            return new DocumentSnapshot(this, null);
        }
        return new DocumentSnapshot(this, res);
    }

    async set(data, options) {
        await this._db._commitSingle('set', this.path, data, options);
    }

    async create(data) {
        await this._db._commitSingle('create', this.path, data);
    }

    async update(data) {
        await this._db._commitSingle('update', this.path, data);
    }

    async delete() {
        await this._db._commitSingle('delete', this.path);
    }
}

class WriteBatch {
    constructor(db) {
        this._db = db;
        this._ops = [];
    }

    set(docRef, data, options) {
        this._ops.push({ kind: 'set', path: docRef.path, data, options });
        return this;
    }

    create(docRef, data) {
        this._ops.push({ kind: 'create', path: docRef.path, data });
        return this;
    }

    update(docRef, data) {
        this._ops.push({ kind: 'update', path: docRef.path, data });
        return this;
    }

    delete(docRef) {
        this._ops.push({ kind: 'delete', path: docRef.path });
        return this;
    }

    async commit() {
        if (this._ops.length === 0) return [];
        const projectId = await this._db._getProjectId();
        const writes = this._ops.map((op) => buildWriteOperation(projectId, op.kind, op.path, op.data, op.options));
        return this._db._request('POST', '/documents:commit', { writes });
    }
}

class RestFirestore {
    async _getProjectId() {
        const { projectId } = await getGoogleAccessToken();
        return projectId;
    }

    async _request(method, pathSuffix, body = null, { allow404 = false } = {}) {
        const { accessToken, projectId } = await getGoogleAccessToken();
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)${pathSuffix}`;
        const headers = { 'Authorization': `Bearer ${accessToken}` };
        if (body !== null) headers['Content-Type'] = 'application/json';

        const resp = await fetch(url, {
            method,
            headers,
            body: body !== null ? JSON.stringify(body) : undefined
        });

        if (allow404 && resp.status === 404) {
            return null;
        }

        const parsed = await resp.json().catch(() => null);
        if (!resp.ok) {
            const msg = (parsed && parsed.error && parsed.error.message) || `Firestore REST HTTP ${resp.status}`;
            const statusStr = (parsed && parsed.error && parsed.error.status) || '';
            const err = new Error(msg);
            err.httpStatus = resp.status;
            err.firestoreStatus = statusStr;
            if (resp.status === 409 && statusStr === 'ALREADY_EXISTS') err.code = 6;
            else if (resp.status === 404) err.code = 5;
            else if (resp.status === 409 && statusStr === 'ABORTED') err.code = 10;
            throw err;
        }
        return parsed;
    }

    async _commitSingle(kind, docPath, data, options) {
        const projectId = await this._getProjectId();
        const write = buildWriteOperation(projectId, kind, docPath, data, options);
        return this._request('POST', '/documents:commit', { writes: [write] });
    }

    collection(collectionPath) {
        return new CollectionReference(this, collectionPath);
    }

    collectionGroup(collectionId) {
        return new Query(this, {
            parentDocPath: '',
            collectionId: normalizePath(collectionId),
            allDescendants: true
        });
    }

    doc(docPath) {
        return new DocumentReference(this, docPath);
    }

    batch() {
        return new WriteBatch(this);
    }

    async runTransaction(updateFunction, options = {}) {
        const maxAttempts = (options && options.maxAttempts) || 5;
        let retryTransaction = null;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            const beginBody = retryTransaction
                ? { options: { readWrite: { retryTransaction } } }
                : { options: { readWrite: {} } };
            const beginRes = await this._request('POST', '/documents:beginTransaction', beginBody);
            const txId = beginRes && beginRes.transaction;
            if (!txId) {
                throw new Error('Failed to start Firestore transaction');
            }

            const pendingOps = [];
            const tx = {
                get: async (refOrQuery) => refOrQuery.get(txId),
                set: (docRef, data, setOpts) => {
                    pendingOps.push({ kind: 'set', path: docRef.path, data, options: setOpts });
                    return tx;
                },
                create: (docRef, data) => {
                    pendingOps.push({ kind: 'create', path: docRef.path, data });
                    return tx;
                },
                update: (docRef, data) => {
                    pendingOps.push({ kind: 'update', path: docRef.path, data });
                    return tx;
                },
                delete: (docRef) => {
                    pendingOps.push({ kind: 'delete', path: docRef.path });
                    return tx;
                }
            };

            let fnResult;
            try {
                fnResult = await updateFunction(tx);
            } catch (fnErr) {
                await this._request('POST', '/documents:rollback', { transaction: txId }).catch(() => {});
                throw fnErr;
            }

            try {
                const projectId = await this._getProjectId();
                const writes = pendingOps.map((op) => buildWriteOperation(projectId, op.kind, op.path, op.data, op.options));
                await this._request('POST', '/documents:commit', {
                    transaction: txId,
                    writes
                });
                return fnResult;
            } catch (commitErr) {
                const isAborted = commitErr.code === 10 || commitErr.firestoreStatus === 'ABORTED';
                if (isAborted && attempt < maxAttempts) {
                    retryTransaction = txId;
                    await new Promise((r) => setTimeout(r, 50 * Math.pow(2, attempt - 1)));
                    continue;
                }
                await this._request('POST', '/documents:rollback', { transaction: txId }).catch(() => {});
                throw commitErr;
            }
        }
        throw new Error('Firestore transaction exceeded maximum retry attempts');
    }

    async recursiveDelete(ref) {
        if (ref instanceof DocumentReference) {
            const subRes = await this._request('POST', `/documents/${ref.path}:listCollectionIds`, {}).catch(() => null);
            const colIds = (subRes && subRes.collectionIds) || [];
            for (const colId of colIds) {
                await this.recursiveDelete(ref.collection(colId));
            }
            await ref.delete();
            return;
        }
        if (ref instanceof CollectionReference || ref instanceof Query) {
            while (true) {
                const snap = await ref.limit(100).get();
                if (snap.empty) break;
                for (const d of snap.docs) {
                    await this.recursiveDelete(d.ref);
                }
            }
        }
    }
}

const restFirestoreInstance = new RestFirestore();

function getRestAuth() {
    return restAuthInstance;
}

function getRestFirestore() {
    if (!getServiceAccount()) {
        return null;
    }
    return restFirestoreInstance;
}

module.exports = {
    getRestAuth,
    getRestFirestore,
    FieldValue,
    Timestamp,
    getServiceAccount
};
