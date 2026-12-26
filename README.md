# PuntaQui

PuntaQui crea QR statici nel browser e gestisce QR dinamici con link brevi, orari, destinazioni alternative e statistiche. L'interfaccia è in italiano. Puoi provare il [generatore gratuito](https://puntaqui.it/generatore-qr-code-gratis).

Per un QR statico puoi scaricare PNG e SVG, anche in un archivio ZIP a partire da un CSV con le colonne `nome,url`. I codici dinamici richiedono un account e un dominio di redirect. Puoi modificare la destinazione dopo la stampa.

## Installazione locale

Servono Node.js 24, pnpm 10.2.1 e PostgreSQL 15. Crea un database vuoto con un utente proprietario dedicato. Per i test usa un secondo database locale, ad esempio `puntaqui_test`.

```sh
pnpm install --frozen-lockfile
cp .env.example .env
```

Compila `.env` prima di continuare. Usa valori compatibili con la shell e racchiudi i valori contenenti caratteri speciali tra apici.

- Imposta `DATABASE_URL` con l'URL PostgreSQL e `IP_HASH_SECRET` con un valore casuale generato, ad esempio, con `openssl rand -hex 32`.
- Imposta `APP_BASE_URL` sull'indirizzo dell'app web e `UPLOAD_DIRECTORY` su una directory assoluta scrivibile, esterna alla cartella pubblica.
- Scegli i domini di redirect in `FREE_REDIRECT_HOST` e `PREMIUM_REDIRECT_HOST` prima del seed. Entrambi i nomi si riferiscono a funzioni gratuite.
- Configura `EMAIL_PROVIDER_API_KEY` ed `EMAIL_FROM` per l'invio con Resend e `GOOGLE_WEB_RISK_API_KEY` per i controlli delle destinazioni. La pubblicazione richiede la verifica dell'email e della destinazione.
- Imposta `PRIVACY_CONTROLLER` prima della build. Adatta i testi legali, i recapiti di esempio, gli URL canonici, i domini e i link della demo alla tua installazione. La distribuzione pubblica esclude il tracker del sito originale.

Dalla radice del progetto, esporta le variabili per Next.js e prepara il database.

```sh
set -a
. ./.env
set +a
pnpm build
pnpm db:migrate
pnpm db:seed
```

Il seed crea gli host e la demo ristorante con un account tecnico senza password. Avvia i tre processi in terminali distinti con le variabili dell'ambiente caricate.

```sh
pnpm --filter @puntaqui/web start
pnpm --filter @puntaqui/redirect start
pnpm --filter @puntaqui/worker start
```

Apri http://localhost:4100. Il servizio di redirect ascolta sulla porta 4200. Configura il proxy HTTPS dei domini brevi verso questa porta mantenendo l'header Host. Il worker esegue le verifiche e le attività pianificate.

## Verifiche

Imposta `TEST_DATABASE_URL` su un database locale separato con prefisso `test_` o suffisso `_test`. **I test eliminano i dati di questo database.** Usa credenziali di prova e lascia vuote le chiavi dei servizi esterni.

```sh
pnpm lint
pnpm typecheck
pnpm browser:install
pnpm test
```

## Licenza

Il codice è distribuito con [GNU Affero General Public License versione 3](LICENSE), AGPL-3.0-only. L’interfaccia usa Baloo 2, incluso con [licenza SIL Open Font License 1.1](apps/web/app/fonts/baloo-2-OFL.txt). Le licenze di Inter e Manrope sono nella stessa cartella.
