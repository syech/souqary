![Souqary](docs/images/souqary.svg)

**[Download Souqary Desktop for Windows x64 · Beta · Indonesian UI](https://github.com/syech/souqary/releases/download/v1.0.0-beta.1/Souqary-Setup-1.0.0-beta.1-x64.exe)** · [Windows / Panduan](desktop/README.md) · [SHA256](https://github.com/syech/souqary/releases/tag/v1.0.0-beta.1)

[English](README.md) · [Bahasa Indonesia](README.id.md) · [العربية](README.ar.md)

# From a WhatsApp question to a sale at the counter

Souqary is a self-hosted point of sale for shops that sell in person and over WhatsApp. Look up stock, prepare an order, take a deposit and follow the balance in one place.

[MIT](LICENSE.md) · Node.js 24 · PostgreSQL · [Docker Compose](compose.yaml) · [GitHub Issues](https://github.com/syech/souqary/issues)

## Meet Souqary AI

When a customer asks “How much for three?”, the assistant can use recent messages to identify the product. Catalog and pricing rules supply the numbers. Staff can take over the chat and verify payment.

![Illustrative conversation using fictional data. The application interface is in Indonesian.](docs/images/flow.gif)

Illustrative conversation using fictional data. The application interface is in Indonesian.

## Store tour

### Today’s sales, outstanding balances and stock alerts

![Today’s sales, outstanding balances and stock alerts](docs/images/ringkasan.png)

### Search a 4 × 5 catalog, hold a cart, accept partial payments and issue receipts

![Search a 4 × 5 catalog, hold a cart, accept partial payments and issue receipts](docs/images/kasir.png)

### Track purchase costs, inventory batches, units and expiration dates

![Track purchase costs, inventory batches, units and expiration dates](docs/images/stok.png)

### Purchasing and finance

Manage suppliers, purchase orders, returns, expenses, cash shifts and customer credit.

## Get started

Use a fresh PostgreSQL database. Install Node.js 24, npm and Git. The example uses PowerShell.


```powershell
git clone https://github.com/syech/souqary.git
cd souqary
npm.cmd ci
Copy-Item .env.example .env
```


Set DATABASE_URL in .env to your PostgreSQL URL. Set INITIAL_OWNER_PASSWORD to a unique password of at least 16 characters.


```powershell
npx.cmd prisma generate
npx.cmd prisma migrate deploy
npm.cmd run init:owner
```


Remove INITIAL_OWNER_PASSWORD from .env after setup. Start the web app, then sign in as owner.


```powershell
npm.cmd run start:web
```


[Souqary · localhost](http://127.0.0.1:3000)

## Optional Docker Compose preview

Instead of local Node.js and PostgreSQL, clone the project and copy .env.example to .env. Set POSTGRES_PASSWORD to a long random alphanumeric value. Start Docker and wait for database migrations. The second command creates the owner once using a password entered at the prompt.


```powershell
docker compose up -d --build
docker compose run --rm web sh -c 'stty -echo; printf "Owner password: "; read -r INITIAL_OWNER_PASSWORD; stty echo; export INITIAL_OWNER_PASSWORD; npm run init:owner'
```


## WhatsApp and privacy

For a native installation, set GROQ_API_KEY in .env for AI replies. Stop the web-only process, run npm start and scan the QR code from WhatsApp Linked Devices. Baileys is an unofficial client. Linking may trigger automated replies. Use a test account first. Cloud providers can receive message content and may charge fees.

Keep the server local. Back up PostgreSQL separately. Never publish .env, chat logs or device sessions. Instagram defaults to simulation. Docker runs web only and has not yet been tested end to end.

## Contribute

Fork the project and open a pull request with reproducible steps and synthetic data. Priorities include multilingual UI, automated installation tests and a public test suite.

Free to use, modify and redistribute under the MIT license. Keep the copyright and license notices.

[MIT](LICENSE.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
