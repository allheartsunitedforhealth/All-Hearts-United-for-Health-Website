function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export async function sendEmailViaConnectedGmail(params: {
  accessToken: string;
  to: string;
  subject: string;
  bodyText: string;
}): Promise<{ id: string; threadId?: string }> {
  const cleanTo = sanitizeHeaderValue(params.to);
  const cleanSubject = sanitizeHeaderValue(params.subject);
  if (!cleanTo || !cleanTo.includes('@')) {
    throw new Error('Please provide a valid recipient email address.');
  }
  if (!cleanSubject) {
    throw new Error('Please provide an email subject.');
  }
  if (!params.accessToken) {
    throw new Error('Connect Google Gmail before sending.');
  }

  const mimeMessage = [
    `To: ${cleanTo}`,
    `Subject: ${cleanSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    params.bodyText,
  ].join('\r\n');

  const raw = encodeBase64UrlUtf8(mimeMessage);

  const res = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    }
  );

  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; status?: string };
    };
    const msg =
      errJson?.error?.message ||
      `Gmail API returned HTTP ${res.status}. You may need to reconnect Google Gmail.`;
    throw new Error(msg);
  }

  const data = (await res.json()) as { id?: string; threadId?: string };
  return {
    id: data.id || 'sent',
    threadId: data.threadId,
  };
}
