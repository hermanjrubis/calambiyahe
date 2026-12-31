/**
 * Firebase Admin & Auth provider (Node.js + Emulators + Cloudflare Workers).
 *
 * - Default (Cloudflare Workers & standard Node.js production/dev): uses ./firebase-workers.js
 *   (pure Web Fetch + Web Crypto RS256 REST engine, zero gRPC/http2 dependencies).
 * - Emulator mode (CALZADA_EMULATORS=1 in local Node test suites): dynamically loads
 *   firebase-admin so Vite/Rollup never bundles @grpc/grpc-js into the Worker.
 */

const restFirebase = require('./firebase-workers');

const IS_CLOUDFLARE_WORKERS =
    (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers') ||
    typeof globalThis.WebSocketPair !== 'undefined';

const USE_EMULATORS = !IS_CLOUDFLARE_WORKERS && process.env.CALZADA_EMULATORS === '1' && !process.env.VERCEL;

let emulatorAdminApp = null;
let emulatorAuthMod = null;
let emulatorFirestoreMod = null;

if (USE_EMULATORS) {
    if (!process.env.FIRESTORE_EMULATOR_HOST) {
        process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
    }
    if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) {
        process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    }
    try {
        // Dynamic load so bundlers do not pull firebase-admin / @grpc/grpc-js into Worker builds
        const { createRequire } = require('module');
        const nodeRequire = createRequire(__filename);
        const pkgPrefix = 'firebase' + '-admin';
        const appMod = nodeRequire(`${pkgPrefix}/app`);
        emulatorAuthMod = nodeRequire(`${pkgPrefix}/auth`);
        emulatorFirestoreMod = nodeRequire(`${pkgPrefix}/firestore`);
        if (appMod.getApps().length > 0) {
            emulatorAdminApp = appMod.getApp();
        } else {
            emulatorAdminApp = appMod.initializeApp({
                projectId: process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID || 'calzada-web'
            });
        }
    } catch (err) {
        console.error('Failed to initialize Firebase Admin emulator SDK:', err.message);
    }
}

function getAuth() {
    if (USE_EMULATORS && emulatorAuthMod) {
        return emulatorAuthMod.getAuth();
    }
    return restFirebase.getRestAuth();
}

function getFirestore() {
    if (USE_EMULATORS && emulatorFirestoreMod) {
        return emulatorFirestoreMod.getFirestore();
    }
    return restFirebase.getRestFirestore();
}

function getApps() {
    if (USE_EMULATORS && emulatorAdminApp) return [emulatorAdminApp];
    return restFirebase.getServiceAccount() ? [{}] : [];
}

function getApp() {
    if (USE_EMULATORS && emulatorAdminApp) return emulatorAdminApp;
    return {};
}

const FieldValue = (USE_EMULATORS && emulatorFirestoreMod)
    ? emulatorFirestoreMod.FieldValue
    : restFirebase.FieldValue;

const Timestamp = (USE_EMULATORS && emulatorFirestoreMod)
    ? emulatorFirestoreMod.Timestamp
    : restFirebase.Timestamp;

/**
 * Reusable Express Auth Middleware (Firebase Token Verification)
 */
function createAuthMiddleware() {
    return async function requireAuth(req, res, next) {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ error: 'Unauthorized: Missing or invalid Authorization header. Expected Bearer <token>.' });
        }

        const idToken = authHeader.split('Bearer ')[1].trim();
        if (!idToken) {
            return res.status(401).json({ error: 'Unauthorized: No token provided.' });
        }

        try {
            let decodedToken;
            try {
                decodedToken = await getAuth().verifyIdToken(idToken);
            } catch (err) {
                // Emulator only: unsigned alg "none" tokens
                if (USE_EMULATORS && process.env.FIREBASE_AUTH_EMULATOR_HOST && idToken) {
                    try {
                        const parts = idToken.split('.');
                        const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
                        if (parts.length === 3 && header.alg === 'none') {
                            const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
                            if (typeof payload.iss === 'string' && payload.iss.startsWith('https://securetoken.google.com/')) {
                                decodedToken = {
                                    ...payload,
                                    uid: payload.sub || payload.user_id,
                                    email: payload.email || null,
                                    name: payload.name || null,
                                    admin: payload.admin === true
                                };
                            }
                        }
                    } catch (_) {}
                }
                if (!decodedToken) throw err;
            }

            req.user = {
                uid: decodedToken.uid,
                email: decodedToken.email || null,
                name: decodedToken.name || decodedToken.displayName || (decodedToken.email ? decodedToken.email.split('@')[0] : 'User'),
                admin: decodedToken.admin === true
            };

            next();
        } catch (error) {
            console.error('Firebase token verification error:', error.message);
            if (error.code === 'auth/id-token-expired') {
                return res.status(401).json({ error: 'Unauthorized: Token expired. Please log in again.' });
            }
            return res.status(401).json({ error: 'Unauthorized: Invalid token.' });
        }
    };
}

module.exports = {
    getAuth,
    getFirestore,
    FieldValue,
    Timestamp,
    getApps,
    getApp,
    createAuthMiddleware,
    IS_CLOUDFLARE_WORKERS
};
