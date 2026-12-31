<p align="center"><img src="docs/images/souqary.svg" alt="Souqary" width="440"></p>

<p align="center"><a href="README.md"><strong>English</strong></a> · <a href="README.id.md">Bahasa Indonesia</a> · <a href="README.ar.md">العربية</a></p>

<h1 align="center">From WhatsApp chat to checkout</h1>

<p align="center">An open-source point of sale for shops that take orders online and sell at the counter.<br>Answer product questions, take a deposit and collect the balance on the same sale.</p>

<p align="center">
<a href="LICENSE.md"><img alt="MIT license" src="https://img.shields.io/badge/License-MIT-126243"></a>
<a href="https://github.com/syech/souqary/releases/tag/v1.0.0-beta.1"><img alt="Windows x64 beta" src="https://img.shields.io/badge/Windows_x64-Beta-1769aa"></a>
<img alt="Node.js 24" src="https://img.shields.io/badge/Node.js-24-42752c">
<img alt="PostgreSQL" src="https://img.shields.io/badge/Database-PostgreSQL-336791">
</p>

## Quick access

**[Try the live demo](https://syech.github.io/souqary/)** · **[Download for Windows](https://github.com/syech/souqary/releases/download/v1.0.0-beta.1/Souqary-Setup-1.0.0-beta.1-x64.exe)** · [Installation](#installation) · [Desktop guide](desktop/README.md) · [FAQ](#faq)

The app and demo use **Bahasa Indonesia** and **Indonesian rupiah (IDR)**. The Windows installer is an unsigned beta. [Check its SHA-256 checksum](https://github.com/syech/souqary/releases/tag/v1.0.0-beta.1) before opening it.

## Try a sale in 30 seconds

[![Souqary interactive checkout demo](docs/images/demo.png)](https://syech.github.io/souqary/)

1. Pick a variety of dates and add three boxes to the cart.
2. Choose **DP 50%** to take a half payment. Find the unpaid balance on the receipt.
3. Change the quantity and choose **Bayar lunas** to see a fully paid receipt.

The demo uses fictional prices and scripted replies. It sends no messages, takes no money and resets when you reload the page.

## Why Souqary?

**One catalog for two sales channels.** Update a product once. The cashier and WhatsApp assistant look up the same stock and prices.

**One sale across several payments.** A customer pays a deposit today and the rest on pickup. Staff can find the original sale, see what is owed and record the balance without counting a second sale.

**Start with the register.** Run the web POS without a phone, AI key or cloud subscription. Add WhatsApp when your team is ready to review incoming orders.

## Features

| At the store | What you can do |
| --- | --- |
| **Dashboard** | Spot low stock, see recent transactions and compare sales by hour, day, week or month. |
| **Checkout** | Search or filter a 4 × 5 product grid, change quantities and units, add shipping or a discount, then press **F2** to pay. Hold a cart to serve the next person in line. |
| **Payments & receipts** | Record full payment, a deposit or a sale on credit. Check change, issue receipts and invoices, and handle cancellations or returns. |
| **Customer accounts** | Save contact details, group customers, review loyalty information and record permission for promotions. Track outstanding balances and repayments. |
| **Inventory** | Receive stock by batch, track costs and expiry dates, review movements and reconcile the shelf count with the system. |
| **Purchasing** | Organize suppliers, create purchase orders, record deliveries and returns, and track what you owe suppliers. |
| **Cash management** | Record opening cash, expenses, transfers and wages. Compare the expected drawer balance with the physical count at shift close. |
| **WhatsApp inbox** | Review conversations and order drafts, pause automation, take over a chat and evaluate replies. |
| **Marketing** | Prepare WhatsApp outreach for customers who opted in. Review campaigns and explore Instagram in simulation mode. |
| **Reports & administration** | Review sales, products, purchases and staff activity. Manage users, check integrations and export records for further analysis. |

## WhatsApp AI assistant

A shopper rarely repeats the full product name in every message. Souqary uses recent conversation context to interpret follow-ups and POS rules to calculate prices.

![Illustration of a WhatsApp conversation with a follow-up question](docs/images/flow.gif)

**Example conversation** · Translated into English, with illustrative prices.

| Shopper | Assistant |
| --- | --- |
| “Do you have Medjool dates in 250 g packs?” | “Yes, a 250 g pack is Rp38,000.” |
| “How much for three?” | “Three 250 g packs come to Rp114,000.” |
| “Can I send them as a gift?” | “Yes. Who should receive the gift?” |

For a gift order, the buyer and recipient can be different people. The assistant can collect delivery details and prepare a draft. Staff review the order, confirm shipping and verify payment. A chat message alone does not prove that money arrived.

## How it works

```mermaid
flowchart LR
    A[WhatsApp shopper] --> B[AI assistant]
    B --> C[Draft for staff review]
    C --> D[POS checkout]
    E[Walk-in shopper] --> D
    B --> F[(Shared catalog and stock)]
    D --> F
    D --> G[Receipt]
    D --> H[Outstanding balance]
    H --> I[Later payment]
```

Counter sales go straight to checkout. WhatsApp orders pass through staff review first. Both use the same PostgreSQL database.

<a id="tour"></a>

## Screenshots

Select any screenshot to view it at full size.

<table>
<tr><td width="50%"><strong>Sales trends and low stock</strong><br><a href="docs/images/ringkasan.png"><img src="docs/images/ringkasan.png" alt="Sales trends and low stock"></a></td><td width="50%"><strong>Checkout and held carts</strong><br><a href="docs/images/kasir.png"><img src="docs/images/kasir.png" alt="Checkout and held carts"></a></td></tr>
<tr><td width="50%"><strong>Costs, batches and expiry dates</strong><br><a href="docs/images/stok.png"><img src="docs/images/stok.png" alt="Costs, batches and expiry dates"></a></td><td width="50%"><strong>Deposits and outstanding balances</strong><br><a href="docs/images/receipt.png"><img src="docs/images/receipt.png" alt="Deposits and outstanding balances"></a></td></tr>
</table>

## System requirements

| Component | What to prepare |
| --- | --- |
| Windows desktop beta | 64-bit Windows, 3 GB of free space plus room for backups. Node.js and PostgreSQL 18 are bundled. |
| Self-hosted web app | Node.js 24, npm, Git and PostgreSQL. Use an empty database for a new shop. |
| Suggested single-register setup | Four CPU cores, 8 GB RAM, SSD and a modern Chromium browser at 1366 × 768 or larger. These are starting recommendations, not tested minimums. |
| Optional services | Internet access for WhatsApp and cloud AI. A compatible receipt printer is optional. |

<a id="setup"></a>

## Installation

Choose **one** setup. If your store already has data, make a verified backup before changing installations. Do not initialize a new shop over an existing database.

### Windows desktop · beta

1. [Download the Windows x64 installer and verify its checksum](https://github.com/syech/souqary/releases/tag/v1.0.0-beta.1). Keep Windows security protections enabled.
2. Launch Souqary and select **Buat toko baru** (create a shop). Enter a store name and a unique password of at least 16 characters.
3. Sign in as `owner`, open **Produk** and add your first product. Use **F11** for full screen.

Already have a compatible Souqary backup? Choose **Pulihkan dari cadangan** (restore from backup) instead. See the [desktop guide in Indonesian](desktop/README.md).

### Self-hosted web app · PowerShell

Use a fresh PostgreSQL database. Install Node.js 24, npm and Git. The example uses PowerShell.

```powershell
git clone https://github.com/syech/souqary.git
cd souqary
npm.cmd ci
Copy-Item .env.example .env
```

Set `DATABASE_URL` in `.env` to your PostgreSQL URL. Set `INITIAL_OWNER_PASSWORD` to a unique password of at least 16 characters.

```powershell
npx.cmd prisma generate
npx.cmd prisma migrate deploy
npm.cmd run init:owner
```

Remove `INITIAL_OWNER_PASSWORD` from `.env` after setup. Start the web app, then sign in as `owner`.

```powershell
npm.cmd run start:web
```

[Souqary · localhost](http://127.0.0.1:3000)

### Docker Compose · web-only preview

This preview runs the web app and database only. It has not been tested end to end. For WhatsApp automation, use the native installation.

Clone the repository, open its folder and copy `.env.example` to `.env`. Set `POSTGRES_PASSWORD` to a long random alphanumeric value. Run the first command below, then wait for the [local login page](http://127.0.0.1:3000) to load. Run the second command once and enter a unique owner password of at least 16 characters when prompted.

```powershell
docker compose up -d --build
docker compose run --rm web sh -c 'stty -echo; printf "Owner password: "; read -r INITIAL_OWNER_PASSWORD; stty echo; export INITIAL_OWNER_PASSWORD; npm run init:owner'
```

## Configuration

| To enable | What to do |
| --- | --- |
| **WhatsApp** | On Desktop, open **WhatsApp & AI**. For a native web installation, stop the web-only process and run `npm start`. Scan the QR code from WhatsApp → Linked Devices. Start with a test account. |
| **Cloud AI** | Enter a Groq key in Desktop settings or set `GROQ_API_KEY` in the native installation’s `.env`. Cloud providers may process customer messages and charge usage fees. |
| **Receipts** | On Windows, choose **OS / USB / PDF** for a system printer. For network ESC/POS, enter the printer IP and port. For Bluetooth, pair in Windows and select the outgoing COM port. Print a test receipt. |
| **Instagram** | Keep `IG_DRY_RUN=true` for simulation. A simulated result does not confirm live delivery. |

**Before linking WhatsApp**, review pending messages, especially after restoring a backup. Linking can trigger automatic replies and approved queued messages. Souqary uses Baileys, an unofficial WhatsApp client. Keep pairing codes, device sessions, chat logs, database backups and `.env` private.

## Roadmap

These are proposed priorities. Release dates are open.

- [ ] Add automated first-install and backup-restore checks for Windows and Docker.
- [ ] Expand public tests for WhatsApp follow-ups, ambiguous sizes and changes to an order.
- [ ] Make the interface available in more languages, starting with English and Arabic.

## Contributing

[Report a bug or suggest an improvement](https://github.com/syech/souqary/issues). Include your setup, the steps you followed, what you expected and what happened. Use fictional customer details and remove credentials from screenshots.

For code changes, fork the repository, create a branch and open a pull request. Include a small reproducible example or test. For interface changes, show the result at desktop size and keep checkout totals visible.

## FAQ

**Is Souqary free for my business?**

Yes. The MIT license allows commercial use. Hosting, hardware and third-party services may cost extra.

**Can I use the register without internet?**

A local web server and database can handle counter sales on the same computer. WhatsApp and cloud AI require internet. Separate installations do not automatically synchronize.

**Will the bot reply when I shut down my computer?**

Only if it runs on another host that stays online. A sleeping PC cannot process messages. Keep remote access private and avoid exposing the database to the internet.

**Does the app automatically collect payments or calculate tax?**

Staff record and verify payments. The desktop beta does not automatically calculate tax.

**How do I protect my sales history?**

Back up PostgreSQL separately, store a copy on another device and test restoring it in an isolated environment. Copying the application folder alone does not back up your sales.

## License

Use, modify and redistribute Souqary under the [MIT license](LICENSE.md). Keep the copyright and license notices with copies or substantial portions of the software. See [third-party notices](THIRD_PARTY_NOTICES.md).

## Star history

[![GitHub stars](https://img.shields.io/github/stars/syech/souqary?style=social)](https://github.com/syech/souqary)

[View the interactive star history](https://www.star-history.com/#syech/souqary&Date) to follow the project over time. A new repository may have too few stars to draw a trend.
