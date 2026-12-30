![Souqary](docs/images/souqary.svg)

<p align="center"><a href="README.md">English</a> · <a href="README.id.md">Bahasa Indonesia</a> · <a href="README.ar.md">العربية</a></p>

<h1 align="center">Sell smarter. From chat to checkout.</h1>

An open-source point of sale for shops that sell over WhatsApp and at the counter. Answer questions from your catalog, take a deposit and see exactly what each customer still owes.

<p align="center"><a href="https://syech.github.io/souqary/"><strong>Try the live demo</strong></a>　·　<a href="#setup"><strong>Install</strong></a>　·　<a href="#tour"><strong>See the store</strong></a>　·　<a href="#flow"><strong>How it works</strong></a></p>

[![Try a sale in 30 seconds](docs/images/demo.png)](https://syech.github.io/souqary/)

## Try a sale in 30 seconds

Pick a variety of dates, add three boxes to the cart and choose **DP 50%**. The receipt shows the balance. Change the quantity and try again with **Bayar lunas** for full payment.

The Indonesian demo uses fictional prices and scripted replies. It sends no messages, takes no money and resets on reload.

## How Souqary AI handles a follow-up

“How much for three?” makes sense only if you remember the product. The WhatsApp assistant uses recent messages to interpret the question. The catalog and POS rules supply the prices. Staff can take over the conversation and verify payment.

![Illustrative WhatsApp conversation](docs/images/flow.gif)

<a id="tour"></a>

## Inside the store

Manage suppliers, purchase orders, returns, expenses and cash shifts alongside sales. The desktop checkout fits 20 products per page in a 4 × 5 grid.

<table>
<tr><td width="50%"><strong>Sales trends and low stock</strong><br><a href="docs/images/ringkasan.png"><img src="docs/images/ringkasan.png" alt="Sales trends and low stock"></a></td><td width="50%"><strong>Checkout and held carts</strong><br><a href="docs/images/kasir.png"><img src="docs/images/kasir.png" alt="Checkout and held carts"></a></td></tr>
<tr><td width="50%"><strong>Costs, batches and expiry dates</strong><br><a href="docs/images/stok.png"><img src="docs/images/stok.png" alt="Costs, batches and expiry dates"></a></td><td width="50%"><strong>Deposits and outstanding balances</strong><br><a href="docs/images/receipt.png"><img src="docs/images/receipt.png" alt="Deposits and outstanding balances"></a></td></tr>
</table>

<a id="setup"></a>

## Choose your setup

<strong>Windows x64 · beta</strong> — Allow 3 GB free plus backup space. Node.js and PostgreSQL are bundled. The installer is unsigned. Check SHA256 before opening it.

**[Download Souqary Desktop for Windows x64 · Beta · Indonesian UI](https://github.com/syech/souqary/releases/download/v1.0.0-beta.1/Souqary-Setup-1.0.0-beta.1-x64.exe)** · [Windows / Panduan](desktop/README.md) · [SHA256](https://github.com/syech/souqary/releases/tag/v1.0.0-beta.1)

<strong>Web · self-hosted</strong> — Use Node.js 24, npm, Git and a fresh PostgreSQL database. Run on a computer you control.

<strong>Docker · preview</strong> — Web only. Keep the host online for remote access through a private network.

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

<a id="flow"></a>

## How it works

```mermaid
flowchart LR
  T["Store team"] --> P["Web POS"]
  W["WhatsApp"] <--> B["WhatsApp assistant"]
  P --> C["Catalog and pricing"]
  B --> C
  C --> D[(PostgreSQL)]
```

<strong>Do I need an AI key to try it?</strong> No. Use the demo or start the web app alone. WhatsApp automation requires a running host and internet access. Cloud AI needs separate credentials.

## WhatsApp and privacy

For a native installation, set GROQ_API_KEY in .env for AI replies. Stop the web-only process, run npm start and scan the QR code from WhatsApp Linked Devices. Baileys is an unofficial client. Linking may trigger automated replies. Use a test account first. Cloud providers can receive message content and may charge fees.

Keep the server local. Back up PostgreSQL separately. Never publish .env, chat logs or device sessions. Instagram defaults to simulation. Docker runs web only and has not yet been tested end to end.

## Contribute

Fork the project and open a pull request with reproducible steps and synthetic data. Priorities include multilingual UI, automated installation tests and a public test suite.

Free to use, modify and redistribute under the MIT license. Keep the copyright and license notices.

[MIT](LICENSE.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
