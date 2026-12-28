<h1 align="center"><a href="README.it.md" title="Italiano"><img align="right" width="22" height="22" src="https://github.githubassets.com/images/icons/emoji/unicode/1f1ee-1f1f9.png?v8" alt="IT"></a><a href="README.md" title="English"><img align="right" width="22" height="22" src="https://github.githubassets.com/images/icons/emoji/unicode/1f1ec-1f1e7.png?v8" alt="EN"></a>&nbsp; <img src="apps/web/app/icon.svg" width="32" height="32" alt=""> PuntaQui</h1>

<p align="center">
  <strong>Stampa il QR. Cambia il link.</strong><br>
  QR statici, QR dinamici e link brevi. Gratis, in italiano e open source.
</p>

<p align="center">
  <a href="https://puntaqui.it/generatore-qr-code-gratis"><strong>Crea un QR</strong></a> ·
  <a href="https://puntaqui.it/esempio/ristorante/pranzo">Prova la demo</a> ·
  <a href="https://puntaqui.it/accorcia-link">Accorcia un link</a> ·
  <a href="#installazione-locale">Installa in locale</a>
</p>

<a href="https://puntaqui.it/esempio/ristorante/pranzo"><img src="docs/ristorante.webp" width="100%" alt="Lo stesso QR sul tavolo apre i menu di colazione, pranzo, aperitivo e cena, poi passa alle prenotazioni."></a>

<p align="center"><em>Inquadra il QR per vedere il menu di questo momento, oppure <a href="https://puntaqui.it/esempio/ristorante/pranzo">scegli tu l’orario</a>.</em></p>

## Quale QR ti serve?

| | Statico | Dinamico |
|---|---|---|
| Cosa contiene | Il link o i dati che inserisci | Un link breve di PuntaQui |
| Dopo la stampa | Il contenuto resta fisso | Puoi cambiare destinazione |
| Orari e date | — | Puoi programmare più destinazioni |
| Statistiche | — | Ultimi 90 giorni |
| Account | Facoltativo | Richiesto |
| | [Crea un QR statico](https://puntaqui.it/generatore-qr-code-gratis) | [Crea un QR dinamico](https://puntaqui.it/qr-code-dinamico-gratis) |

**Prima di stampare**, scegli un QR dinamico se pensi di cambiare il link. Un QR statico già stampato continuerà a puntare all’indirizzo originale.

## Dal browser alla stampa

Crea un QR per un [sito](https://puntaqui.it/generatore-qr-code-gratis), una [rete Wi-Fi](https://puntaqui.it/qr-code-wifi), un [contatto](https://puntaqui.it/qr-code-biglietto-da-visita) o una [chat WhatsApp](https://puntaqui.it/qr-code-whatsapp). Apri **Altre opzioni** per scegliere colori, forme e testo. Il browser genera il QR statico e lo esporta in PNG o SVG.

[![Generatore di PuntaQui con il link al menu del pranzo, l’anteprima del codice e il pulsante di download](docs/generatore.webp)](https://puntaqui.it/generatore-qr-code-gratis)

**Vuoi tre QR distinti per colazione, pranzo e cena?** [Scarica il CSV di esempio](https://raw.githubusercontent.com/mdrzn/puntaqui/main/docs/menu.csv), apri [Genera più QR statici da CSV](https://puntaqui.it/generatore-qr-code-gratis#csv) e scegli il formato. Ottieni uno ZIP con i tre file. Per usare i tuoi link, mantieni le colonne `nome,url` e inserisci fino a 100 righe.

## Un solo link per tutto l’evento

Con un [link breve](https://puntaqui.it/accorcia-link) puoi aprire le iscrizioni prima dell’evento, mostrare il programma il giorno stesso e condividere le slide quando è finito. Imposta [date e orari](https://puntaqui.it/programmazione-oraria) e scegli una pagina predefinita per gli altri momenti. Nelle [statistiche](https://puntaqui.it/analytics) puoi vedere quante visite ha ricevuto ogni destinazione.

## Installazione locale

Servono **Node.js 24**, **pnpm 10.2.1** e **PostgreSQL 15**. Crea un database vuoto con un utente proprietario dedicato. Per i test usa un secondo database locale, ad esempio `puntaqui_test`.

```sh
git clone https://github.com/mdrzn/puntaqui.git
cd puntaqui
pnpm install --frozen-lockfile
cp .env.example .env
```

<details>
<summary><strong>Configura il file <code>.env</code> prima della build</strong></summary>

Usa valori compatibili con la shell e racchiudi tra apici quelli che contengono caratteri speciali.

| Variabili | Configurazione |
|---|---|
| `DATABASE_URL` | URL del database PostgreSQL |
| `IP_HASH_SECRET` | Valore casuale generato con `openssl rand -hex 32` |
| `APP_BASE_URL` | URL dell’app web, in locale `http://localhost:4100` |
| `UPLOAD_DIRECTORY` | Percorso assoluto di una cartella scrivibile, esterna alla cartella pubblica |
| `FREE_REDIRECT_HOST`, `PREMIUM_REDIRECT_HOST` | Domini brevi da scegliere prima del seed. Entrambi offrono funzionalità gratuite |
| `EMAIL_PROVIDER_API_KEY`, `EMAIL_FROM` | Chiave e mittente per l’invio delle email con Resend |
| `GOOGLE_WEB_RISK_API_KEY` | Chiave per verificare le destinazioni |
| `PRIVACY_CONTROLLER` | Titolare del trattamento da indicare prima della build |

La pubblicazione dei link richiede la verifica dell’email e della destinazione. Adatta alla tua installazione i testi legali, i recapiti di esempio, gli URL canonici, i domini e i link della demo. La versione pubblica del codice esclude il tracker del sito originale.

</details>

Dalla radice del progetto, carica le variabili e prepara il database.

```sh
set -a
. ./.env
set +a
pnpm build
pnpm db:migrate
pnpm db:seed
```

Il seed crea gli host e la demo del ristorante con un account tecnico senza password. Avvia i tre processi in terminali distinti, caricando le variabili di `.env` in ciascuno.

| Servizio | Comando |
|---|---|
| [App web](apps/web) · [localhost:4100](http://localhost:4100) | `pnpm --filter @puntaqui/web start` |
| [Redirect](apps/redirect) · porta 4200 | `pnpm --filter @puntaqui/redirect start` |
| [Worker](apps/worker) · verifiche e attività pianificate | `pnpm --filter @puntaqui/worker start` |

Configura il proxy HTTPS dei domini brevi verso la porta 4200 mantenendo l’header `Host`.

### Verifiche

> [!WARNING]
> I test eliminano i dati del database indicato in `TEST_DATABASE_URL`. Usa un database locale separato con prefisso `test_` o suffisso `_test`, credenziali di prova e chiavi dei servizi esterni vuote.

```sh
pnpm lint
pnpm typecheck
pnpm browser:install
pnpm test
```

## Licenza

Il codice è distribuito con [GNU Affero General Public License versione 3](LICENSE), AGPL-3.0-only. L’interfaccia usa Baloo 2, incluso con [licenza SIL Open Font License 1.1](apps/web/app/fonts/baloo-2-OFL.txt). Le licenze di Inter e Manrope sono nella [stessa cartella](apps/web/app/fonts).
