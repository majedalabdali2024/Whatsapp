# Baileys API

An implementation of [@adiwajshing/Baileys](https://github.com/adiwajshing/Baileys) as a simple RESTful API service with multiple device support. This project implements both **Legacy** (Normal WhatsApp Web) and **Beta Multi-Device** client so that you can choose and use one of them easily.

## Installation

1. Download or clone this repo.
2. Enter to the project directory.
3. Execute `npm i` to install the dependencies.

## `.env` Configurations

```env
# Listening Host
HOST=127.0.0.1

# Listening Port
PORT=8000

# Maximum Reconnect Attempts
MAX_RETRIES=5

# Reconnect Interval (in Milliseconds)
RECONNECT_INTERVAL=5000

# Minimum gap between two outgoing messages on the same session (in Milliseconds, default 15000)
MIN_SEND_INTERVAL_MS=15000
```

## Send queue / message spacing

To reduce the risk of the number being banned, outgoing messages are never sent back-to-back.
`/chat/send`, `/chat/send-media` and `/chat/send-bulk` validate the receiver, put the message in a
**per-session FIFO queue** and return `200` immediately with `data: { queued: true, position, etaSeconds }`
(`send-bulk` returns `data.queued` = number queued). A background worker sends each message at least
`MIN_SEND_INTERVAL_MS` (default **15000 ms**) after the previous one on the **same** session; different
sessions/numbers never wait for each other. A failed send is logged and the queue continues.

**The queue is in memory only:** messages still waiting when the service restarts or is redeployed are
lost (the caller already got `200`). Avoid redeploying while a large batch is being sent.

Run the tests with `npm test`.

## Connection & delivery behaviour

- Baileys is pinned to an exact version (`package-lock.json` is committed) so a rebuild never changes it silently.
- Sent messages are stored under `<WHATSAPP_SESSIONS_PATH>/sent/` (kept 7 days) so a recipient's phone can ask for a
  re-send after a restart; without this the recipient sees "Waiting for this message".
- If WhatsApp logs the linked device out, the session stays listed with `loggedOut: true` in `/session/status/:id`,
  no QR is generated in the background, and sends return **409** until it is re-linked via `/session/add`.
- While a session is reconnecting (WhatsApp closes it about every 50 minutes), send requests wait up to 20 s and then
  return **503** so the caller can retry; queued messages wait up to 2 minutes.
- Recipient numbers are masked in logs (last 3 digits only).
- Pairing by code: `POST /session/pair {id, phone}` starts a fresh session and returns `{code}` (8 characters) to type
  in WhatsApp → Linked devices → Link with phone number, for users on the same phone. `/session/status/:id` returns
  `me: {phone, name}` once connected.
- Status webhook: when a send request carries `ref` and `STATUS_WEBHOOK_URL` + `STATUS_WEBHOOK_SECRET` are set, the
  service POSTs `{ref, sessionId, status, messageId, error, ts}` with `X-WA-Signature: sha256=<HMAC of the body>`:
  `sent`/`failed` when the queue actually sends, `delivered`/`read` from WhatsApp receipts (kept in memory for the
  last 10,000 messages, so receipts that arrive after a restart are not reported). Requests without `ref` are unaffected.

## Usage

1. You can start the app by executing `npm run start` or `node .`.
2. Now the endpoint should be available according to your environment variable configurations. Default is at `http://localhost:8000`.

## API Docs

The API documentation is available online [here](https://documenter.getpostman.com/view/18988925/UVeNni36). You can also import the **Postman Collection File** `(postman_collection.json)` into your Postman App alternatively.

The server will respond in following JSON format:

```javascript
{
    success: true|false, // bool
    message: "", // string
    data: {}|[] // object or array of object
}
```

## Known Issue
- Logging out from your phone manually when the session is still active **will kill the entire app** after a few minutes. As for now you should only destroy a session by using the **delete session endpoint** to avoid this issue. This issue only occurs for **Beta Multi-Device** users.

## Notes
- The app only provide a very simple validation, you may want to implement your own.
- There's no authentication, you may want to implement your own.
- The **Beta Multi-Device** client use provided baileys's `makeInMemoryStore` method which will store your data in memory and a json file, you may want to use a better data management.
- **There's no reading message occured before sending message**. The reading message only occurs when the client received message from someone, it will read them immediately. You should always read messages before starting the app and start sending messages to avoid abnormal detection.

## Notice

This project is intended for learning purpose only, don't use it for spamming or any activities that's prohibited by **WhatsApp**.
