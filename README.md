<h1 align="center"><a href="README.it.md" title="Italiano"><img align="right" width="22" height="22" src="https://github.githubassets.com/images/icons/emoji/unicode/1f1ee-1f1f9.png?v8" alt="IT"></a><a href="README.md" title="English"><img align="right" width="22" height="22" src="https://github.githubassets.com/images/icons/emoji/unicode/1f1ec-1f1e7.png?v8" alt="EN"></a>&nbsp; <img src="apps/web/app/icon.svg" width="32" height="32" alt=""> PuntaQui</h1>

<p align="center">
  <strong>Print the QR code. Change the link.</strong><br>
  Static and dynamic QR codes and short links. Free, open source and available in Italian.
</p>

<p align="center">
  <a href="https://puntaqui.it/generatore-qr-code-gratis"><strong>Create a QR code</strong></a> ·
  <a href="https://puntaqui.it/esempio/ristorante/pranzo">Try the demo</a> ·
  <a href="https://puntaqui.it/accorcia-link">Shorten a link</a> ·
  <a href="#installazione-locale">Install locally</a>
</p>

<a href="https://puntaqui.it/esempio/ristorante/pranzo"><img src="docs/ristorante.webp" width="100%" alt="The same QR code on the table opens the breakfast, lunch, aperitivo and dinner menus, then switches to reservations."></a>

<p align="center"><em>Scan the QR code to see the current menu, or <a href="https://puntaqui.it/esempio/ristorante/pranzo">pick a time</a>.</em></p>

## Which QR code do you need?

| | Static | Dynamic |
|---|---|---|
| What it contains | The link or data you enter | A short link from PuntaQui |
| After printing | Content stays fixed | You can change the destination |
| Times and dates | — | You can schedule multiple destinations |
| Statistics | — | Last 90 days |
| Account | Optional | Required |
| | [Create a static QR code](https://puntaqui.it/generatore-qr-code-gratis) | [Create a dynamic QR code](https://puntaqui.it/qr-code-dinamico-gratis) |

**Before you print**, choose a dynamic QR code if you might need to change the link. A printed static code will always point to the original address.

## From browser to print

Create a QR code for a [website](https://puntaqui.it/generatore-qr-code-gratis), a [Wi-Fi network](https://puntaqui.it/qr-code-wifi), a [contact](https://puntaqui.it/qr-code-biglietto-da-visita) or a [WhatsApp chat](https://puntaqui.it/qr-code-whatsapp). Open **Altre opzioni** (More options) to choose colors, shapes and text. Your browser generates the static code and exports it as PNG or SVG.

[![Generatore di PuntaQui con il link al menu del pranzo, l’anteprima del codice e il pulsante di download](docs/generatore.webp)](https://puntaqui.it/generatore-qr-code-gratis)

**Need separate codes for breakfast, lunch and dinner?** [Download the sample CSV](https://raw.githubusercontent.com/mdrzn/puntaqui/main/docs/menu.csv), open the [bulk QR code generator](https://puntaqui.it/generatore-qr-code-gratis#csv) and pick a format. You’ll get a ZIP containing all three files. To use your own links, keep the columns `nome,url` and add up to 100 rows.

## One link for the entire event

Use a [short link](https://puntaqui.it/accorcia-link) to open registration before the event, show the schedule on the day and share slides afterwards. Set [dates and times](https://puntaqui.it/programmazione-oraria) and choose a fallback page. Check the [statistics](https://puntaqui.it/analytics) to see how many visits each destination received.

<a id="installazione-locale"></a>

## Local installation

Install **Node.js 24**, **pnpm 10.2.1** and **PostgreSQL 15**. Create an empty database with a dedicated owner. Use a second local database for tests, for example `puntaqui_test`.

```sh
git clone https://github.com/mdrzn/puntaqui.git
cd puntaqui
pnpm install --frozen-lockfile
cp .env.example .env
```

<details>
<summary><strong>Configure the file <code>.env</code> before the build</strong></summary>

Use shell-compatible values and wrap those containing special characters in quotes.

| Variables | Configuration |
|---|---|
| `DATABASE_URL` | PostgreSQL database URL |
| `IP_HASH_SECRET` | Randomly generated value with `openssl rand -hex 32` |
| `APP_BASE_URL` | URL of the web app, locally `http://localhost:4100` |
| `UPLOAD_DIRECTORY` | Absolute path to a writable folder, outside the public folder |
| `FREE_REDIRECT_HOST`, `PREMIUM_REDIRECT_HOST` | Short domains to choose before the seed. Both offer free features |
| `EMAIL_PROVIDER_API_KEY`, `EMAIL_FROM` | Key and sender for sending emails with Resend |
| `GOOGLE_WEB_RISK_API_KEY` | Key to verify destinations |
| `PRIVACY_CONTROLLER` | Data controller to indicate before the build |

Publishing links requires email and destination verification. Adapt legal texts, example contacts, canonical URLs, domains, and demo links to your installation. The public version of the code excludes the original site tracker.

</details>

From the project root, load variables and prepare the database.

```sh
set -a
. ./.env
set +a
pnpm build
pnpm db:migrate
pnpm db:seed
```

The seed creates hosts and the restaurant demo with a technical account without a password. Start the three processes in separate terminals, loading the `.env` variables into each.

| Service | Command |
|---|---|
| [Web app](apps/web) · [localhost:4100](http://localhost:4100) | `pnpm --filter @puntaqui/web start` |
| [Redirect](apps/redirect) · port 4200 | `pnpm --filter @puntaqui/redirect start` |
| [Worker](apps/worker) · verifications and scheduled tasks | `pnpm --filter @puntaqui/worker start` |

Configure the HTTPS proxy for short domains to port 4200 while keeping the `Host` header.

### Running the tests

> [!WARNING]
> Tests delete data from the database indicated in `TEST_DATABASE_URL`. Use a separate local database with prefix `test_` or suffix `_test`, test credentials, and empty external service keys.

```sh
pnpm lint
pnpm typecheck
pnpm browser:install
pnpm test
```

## License

The code is distributed under the [GNU Affero General Public License version 3](LICENSE), AGPL-3.0-only. The interface uses Baloo 2, which includes the [SIL Open Font License 1.1](apps/web/app/fonts/baloo-2-OFL.txt). The licenses for Inter and Manrope are in the [same folder](apps/web/app/fonts).
