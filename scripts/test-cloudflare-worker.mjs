import assert from 'node:assert';
import fs from 'node:fs';
import dotenv from 'dotenv';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const envConfig = dotenv.parse(fs.readFileSync('.env', 'utf8'));

const BASE = process.env.WORKER_TEST_URL || 'http://127.0.0.1:8788';

console.log(`=== Verifying Calzada inside Cloudflare Workers (workerd) at ${BASE} ===\n`);

// 1. Cloudinary signature parity check
{
    const { signCloudinaryParams } = require('../server/cloudinary-upload.js');
    const { v2: cloudinary } = require('cloudinary');
    const params = {
        folder: 'calzada/businesses/biz_123',
        overwrite: 'true',
        public_id: 'logo_abc123',
        timestamp: '1798635000',
        transformation: 'c_limit,w_512,h_512/q_auto,f_auto'
    };
    const secret = 'TestSecret_1234567890abcdef';
    const ours = signCloudinaryParams(params, secret);
    const official = cloudinary.utils.api_sign_request(params, secret);
    assert.strictEqual(ours, official, 'Cloudinary signature must match official SDK byte-for-byte');
    console.log('✓ 1. Cloudinary SHA-1 signature matches official SDK byte-for-byte');
}

// 2. Homepage & clean page routes
{
    const resHome = await fetch(`${BASE}/`);
    assert.strictEqual(resHome.status, 200, 'GET / should return 200');
    assert(resHome.headers.get('content-security-policy')?.includes("default-src 'self'"), 'GET / should include CSP header');
    const htmlHome = await resHome.text();
    assert(htmlHome.includes('Calzada'), 'Homepage HTML should contain Calzada');

    const resPlanner = await fetch(`${BASE}/planner`);
    assert.strictEqual(resPlanner.status, 200, 'GET /planner should return 200');
    const htmlPlanner = await resPlanner.text();
    assert(htmlPlanner.includes('planner'), 'Planner HTML should render');

    const resPlaces = await fetch(`${BASE}/places`);
    assert.strictEqual(resPlaces.status, 200, 'GET /places should return 200');
    console.log('✓ 2. Clean URLs (/, /planner, /places) & security headers work');
}

// 3. Direct Static Assets (CSS & JSON data)
{
    const resCss = await fetch(`${BASE}/css/style.css`);
    assert.strictEqual(resCss.status, 200, 'GET /css/style.css should return 200');
    const cssText = await resCss.text();
    assert(cssText.length > 1000, 'style.css should not be empty');

    const resWalk = await fetch(`${BASE}/data/walk-graph.json`);
    assert.strictEqual(resWalk.status, 200, 'GET /data/walk-graph.json should return 200');
    const walkJson = await resWalk.json();
    assert(walkJson && typeof walkJson === 'object', 'walk-graph.json should parse as JSON');
    console.log('✓ 3. Direct Workers Static Assets (/css/style.css, /data/walk-graph.json) served cleanly');
}

// 4. Canonical 301 Redirects & 404 Handling
{
    const r1 = await fetch(`${BASE}/index.html`, { redirect: 'manual' });
    assert.strictEqual(r1.status, 301, '/index.html should 301 redirect');
    assert(r1.headers.get('location')?.endsWith('/'), `/index.html location should end with /, got ${r1.headers.get('location')}`);

    const r2 = await fetch(`${BASE}/pages/planner.html`, { redirect: 'manual' });
    assert.strictEqual(r2.status, 301, '/pages/planner.html should 301 redirect');
    assert(r2.headers.get('location')?.endsWith('/planner'), 'Should redirect to /planner');

    const r3 = await fetch(`${BASE}/explore`, { redirect: 'manual' });
    assert.strictEqual(r3.status, 301, '/explore should 301 redirect');
    assert(r3.headers.get('location')?.endsWith('/places'), 'Should redirect to /places');

    const r404Page = await fetch(`${BASE}/totally-unknown-page-xyz`);
    assert.strictEqual(r404Page.status, 404, 'Unknown page should return HTTP 404');
    const html404 = await r404Page.text();
    assert(html404.includes('404'), 'Branded 404 page should render');

    const r404Api = await fetch(`${BASE}/api/unknown-endpoint-xyz`);
    assert.strictEqual(r404Api.status, 404, 'Unknown API path should return HTTP 404');
    const json404 = await r404Api.json();
    assert.strictEqual(json404.error, 'Not found');
    console.log('✓ 4. Canonical 301 redirects and branded/API 404 responses verified');
}

// 5. Express API + Live Firestore REST Engine inside workerd
{
    const pingRes = await fetch(`${BASE}/api/ping`);
    assert.strictEqual(pingRes.status, 200);
    const pingJson = await pingRes.json();
    assert.strictEqual(pingJson.status, 'ok');

    const placesRes = await fetch(`${BASE}/api/places`);
    assert.strictEqual(placesRes.status, 200, '/api/places should return 200');
    const placesData = await placesRes.json();
    const list = Array.isArray(placesData) ? placesData : placesData.places;
    assert(Array.isArray(list) && list.length > 50, `Expected >50 places, got ${list?.length}`);
    console.log(`✓ 5. /api/ping and /api/places (${list.length} places merged with live Firestore) succeeded inside workerd`);
}

// 6. Transit Route Engine & Routie AI Chat inside workerd
{
    const planRes = await fetch(`${BASE}/api/plan-route?origin=SM%20City%20Calamba&dest=Calamba%20City%20Hall`);
    assert.strictEqual(planRes.status, 200, '/api/plan-route should return 200');
    const planData = await planRes.json();
    assert(planData && !planData.error, `Unexpected plan-route error: ${JSON.stringify(planData)}`);

    const chatRes = await fetch(`${BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            message: 'Magkano ang pamasahe sa jeep?',
            lang: 'tl',
            sessionId: 'cf-worker-verify-1'
        })
    });
    assert.strictEqual(chatRes.status, 200, '/api/chat should return 200');
    const chatData = await chatRes.json();
    assert(typeof chatData.reply === 'string' && chatData.reply.length > 10, 'Routie should return a valid reply');
    console.log(`✓ 6. /api/plan-route and Routie /api/chat succeeded ("${chatData.reply.slice(0, 70)}...")`);
}

// 7. Cron-protected Reminders Dispatch & Scheduled Handler inside workerd
{
    const cronRes = await fetch(`${BASE}/api/reminders/dispatch`, {
        method: 'POST',
        headers: { 'X-Cron-Secret': envConfig.CRON_SECRET }
    });
    const cronBody = await cronRes.json();
    assert.strictEqual(cronRes.status, 200, `/api/reminders/dispatch failed: ${JSON.stringify(cronBody)}`);
    assert.strictEqual(cronBody.success, true);

    if (BASE.includes('127.0.0.1') || BASE.includes('localhost')) {
        const schedRes = await fetch(`${BASE}/cdn-cgi/local/explorer/api/local/scheduled?worker=calambiyahe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cron: '* * * * *' })
        });
        assert(schedRes.status === 200 || schedRes.status === 204, `Scheduled cron trigger status: ${schedRes.status}`);
    }
    console.log('✓ 7. Firestore collectionGroup reminders dispatch & Worker Cron verified');
}

console.log('\n🎉 ALL CLOUDFLARE WORKERS RUNTIME TESTS PASSED!');
