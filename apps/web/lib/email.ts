import type { VerificationEmailMessage, VerificationEmailProvider } from '@puntaqui/auth';
import { loadEnv } from '@puntaqui/config';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

class ResendVerificationProvider implements VerificationEmailProvider {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
  ) {}

  async sendVerificationEmail(message: VerificationEmailMessage): Promise<void> {
    const verificationUrl = escapeHtml(message.verificationUrl);
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'PuntaQui/1.0',
      },
      body: JSON.stringify({
        from: this.from,
        to: [message.to],
        subject: 'Verifica il tuo indirizzo email',
        text: `Apri questo indirizzo per verificare il tuo account PuntaQui:\n\n${message.verificationUrl}\n\nIl link scade tra 24 ore.`,
        html: `<p>Conferma il tuo indirizzo email per pubblicare il tuo Smart Link.</p><p><a href="${verificationUrl}">Verifica il mio indirizzo email</a></p><p>Il link scade tra 24 ore.</p>`,
        tags: [{ name: 'category', value: 'email_verification' }],
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error(`Transactional email provider returned HTTP ${response.status}`);
    }
  }
}

export function verificationEmailConfiguration(): {
  provider: VerificationEmailProvider;
  appBaseUrl: string;
} | null {
  const env = loadEnv();
  if (
    env.emailProviderApiKey === undefined ||
    env.emailFrom === undefined ||
    env.appBaseUrl === undefined
  ) {
    return null;
  }
  return {
    provider: new ResendVerificationProvider(env.emailProviderApiKey, env.emailFrom),
    appBaseUrl: env.appBaseUrl,
  };
}
