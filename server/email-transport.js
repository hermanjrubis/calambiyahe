/**
 * Unified Email Transport (Cloudflare Workers + Node.js).
 *
 * Supports (in priority order):
 * 1. Brevo HTTP API (`BREVO_API_KEY`) — 100% HTTP fetch, 300 free emails/day.
 * 2. Resend HTTP API (`RESEND_API_KEY`) — 100% HTTP fetch.
 * 3. Gmail App Password (`GMAIL_USER` + `GMAIL_APP_PASSWORD`):
 *    - On Cloudflare Workers: direct Implicit TLS (port 465) via `cloudflare:sockets`.
 *    - On Node.js: standard `nodemailer` transport.
 */

const crypto = require('crypto');

const IS_CLOUDFLARE_WORKERS =
    (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers') ||
    typeof globalThis.WebSocketPair !== 'undefined';

function parseAddress(addrStr, fallbackEmail = 'thecalzada@gmail.com') {
    const raw = String(addrStr || '').trim();
    if (!raw) return { name: 'Calzada', email: fallbackEmail };
    const m = raw.match(/^(?:"?([^"<]*)"?\s*)?<([^>]+)>$/);
    if (m) {
        return {
            name: (m[1] || '').trim() || 'Calzada',
            email: m[2].trim()
        };
    }
    return { name: 'Calzada', email: raw };
}

function parseRecipientList(to) {
    const list = Array.isArray(to) ? to : String(to || '').split(',');
    return list
        .map((item) => parseAddress(item, '').email)
        .filter(Boolean);
}

async function sendViaBrevo({ from, to, replyTo, subject, html }) {
    const sender = parseAddress(from, process.env.GMAIL_USER || 'thecalzada@gmail.com');
    const recipients = parseRecipientList(to).map((email) => ({ email }));
    const payload = {
        sender,
        to: recipients,
        subject: String(subject || ''),
        htmlContent: String(html || '')
    };
    if (replyTo) {
        const rt = parseAddress(replyTo, '');
        if (rt.email) payload.replyTo = { email: rt.email };
    }

    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
            'accept': 'application/json',
            'api-key': process.env.BREVO_API_KEY,
            'content-type': 'application/json'
        },
        body: JSON.stringify(payload)
    });
    if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        throw new Error(`Brevo API error (${resp.status}): ${errText.slice(0, 240)}`);
    }
    return resp.json().catch(() => ({ ok: true }));
}

async function sendViaResend({ from, to, replyTo, subject, html }) {
    const recipients = parseRecipientList(to);
    const payload = {
        from: process.env.RESEND_FROM || from || `"Calzada" <noreply@calzadaph.com>`,
        to: recipients,
        subject: String(subject || ''),
        html: String(html || '')
    };
    if (replyTo) {
        const rt = parseAddress(replyTo, '');
        if (rt.email) payload.reply_to = rt.email;
    }

    const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
    });
    if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        throw new Error(`Resend API error (${resp.status}): ${errText.slice(0, 240)}`);
    }
    return resp.json().catch(() => ({ ok: true }));
}

/**
 * Direct Implicit TLS SMTPS (smtp.gmail.com:465) over Cloudflare Workers `cloudflare:sockets`.
 */
async function sendViaWorkersGmailSmtps({ user, pass, from, to, replyTo, subject, html }) {
    const socketsMod = await import('cloudflare:sockets');
    const socket = socketsMod.connect(
        { hostname: 'smtp.gmail.com', port: 465 },
        { secureTransport: 'on', allowHalfOpen: false }
    );

    const reader = socket.readable.getReader();
    const writer = socket.writable.getWriter();
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let buffer = '';

    async function readSmtpResponse() {
        const lines = [];
        while (true) {
            let nlIdx = buffer.indexOf('\n');
            while (nlIdx === -1) {
                const { value, done } = await reader.read();
                if (done) throw new Error('SMTP connection closed unexpectedly');
                buffer += decoder.decode(value, { stream: true });
                nlIdx = buffer.indexOf('\n');
            }
            const line = buffer.slice(0, nlIdx).replace(/\r$/, '');
            buffer = buffer.slice(nlIdx + 1);
            lines.push(line);
            if (/^\d{3}(?: |$)/.test(line)) {
                const code = Number(line.slice(0, 3));
                return { code, message: lines.join('\n') };
            }
        }
    }

    async function sendCommand(cmd, expectedPrefix) {
        await writer.write(encoder.encode(cmd + '\r\n'));
        const res = await readSmtpResponse();
        if (Math.floor(res.code / 100) !== expectedPrefix) {
            throw new Error(`SMTP error (${res.code}): ${res.message}`);
        }
        return res;
    }

    try {
        const greeting = await readSmtpResponse();
        if (greeting.code !== 220) {
            throw new Error(`Unexpected SMTP greeting (${greeting.code}): ${greeting.message}`);
        }

        await sendCommand('EHLO calzadaph.com', 2);
        await sendCommand('AUTH LOGIN', 3);
        await sendCommand(Buffer.from(user, 'utf8').toString('base64'), 3);
        await sendCommand(Buffer.from(pass, 'utf8').toString('base64'), 2);

        const sender = parseAddress(from, user);
        const recipients = parseRecipientList(to);
        if (!recipients.length) throw new Error('No recipient email specified');

        await sendCommand(`MAIL FROM:<${sender.email}>`, 2);
        for (const rcpt of recipients) {
            await sendCommand(`RCPT TO:<${rcpt}>`, 2);
        }
        await sendCommand('DATA', 3);

        const encodedSubject = `=?UTF-8?B?${Buffer.from(String(subject || ''), 'utf8').toString('base64')}?=`;
        const encodedName = `=?UTF-8?B?${Buffer.from(sender.name || 'Calzada', 'utf8').toString('base64')}?=`;
        const msgId = `<${crypto.randomBytes(12).toString('hex')}@calzadaph.com>`;
        const htmlB64 = Buffer.from(String(html || ''), 'utf8').toString('base64');
        const wrappedBody = (htmlB64.match(/.{1,76}/g) || ['']).join('\r\n');

        const headers = [
            `From: ${encodedName} <${sender.email}>`,
            `To: ${recipients.join(', ')}`,
            ...(replyTo ? [`Reply-To: ${replyTo}`] : []),
            `Subject: ${encodedSubject}`,
            `Date: ${new Date().toUTCString()}`,
            `Message-ID: ${msgId}`,
            'MIME-Version: 1.0',
            'Content-Type: text/html; charset=UTF-8',
            'Content-Transfer-Encoding: base64'
        ];

        const dataPayload = headers.join('\r\n') + '\r\n\r\n' + wrappedBody + '\r\n.';
        await sendCommand(dataPayload, 2);
        await writer.write(encoder.encode('QUIT\r\n')).catch(() => {});
        return { accepted: recipients };
    } finally {
        try { reader.releaseLock(); } catch (_) {}
        try { writer.releaseLock(); } catch (_) {}
        try { await socket.close(); } catch (_) {}
    }
}

function getEmailTransporter() {
    if (process.env.BREVO_API_KEY) {
        return {
            sendMail: (mailOpts) => sendViaBrevo(mailOpts)
        };
    }

    if (process.env.RESEND_API_KEY) {
        return {
            sendMail: (mailOpts) => sendViaResend(mailOpts)
        };
    }

    const user = (process.env.GMAIL_USER || 'thecalzada@gmail.com').trim();
    const pass = (process.env.GMAIL_APP_PASSWORD || '').trim();
    if (!user || !pass) {
        return null;
    }

    if (IS_CLOUDFLARE_WORKERS) {
        return {
            sendMail: (mailOpts) => sendViaWorkersGmailSmtps({ user, pass, ...mailOpts })
        };
    }

    try {
        const { createRequire } = require('module');
        const nodeRequire = createRequire(__filename);
        const pkgName = 'node' + 'mailer';
        const nodemailer = nodeRequire(pkgName);
        return nodemailer.createTransport({
            service: 'gmail',
            auth: { user, pass }
        });
    } catch (_) {
        return {
            sendMail: (mailOpts) => sendViaWorkersGmailSmtps({ user, pass, ...mailOpts })
        };
    }
}

module.exports = { getEmailTransporter };
