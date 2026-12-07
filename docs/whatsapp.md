# WhatsApp bot (Twilio sandbox)

The bot answers the same questions as the "Ask the data" page. Every number comes from the fixed data tools in `assistant.py`. The optional Groq model only chooses the tool (`llm.py`).

## Set up (about 10 minutes, free)
1. Create a free Twilio account and open **Messaging > Try it out > Send a WhatsApp message**. Join the sandbox by sending the shown `join <words>` message from your phone to the sandbox number.
2. Copy your **Auth Token** from the Twilio console into `.env` as `TWILIO_AUTH_TOKEN=...`.
3. Start a tunnel to the bot. Use the loopback address, because `localhost` can resolve to IPv6 on Windows:
   `ngrok http 127.0.0.1:5000` (or `cloudflared tunnel --url http://127.0.0.1:5000`).
4. Put the **full** webhook address in `.env`, exactly as you will type it in Twilio, for example
   `ACCESSRESCUE_BOT_URL=https://abc123.ngrok-free.app/whatsapp`. Free tunnel addresses change every run, so update both places each time.
5. In the sandbox settings set **When a message comes in** to the same URL, method POST.
6. Run `python whatsapp_bot.py` and send "help" to the sandbox number.

Optional settings in `.env`: `ACCESSRESCUE_LLM_KEY` (Groq key; without it a keyword matcher is used), `ACCESSRESCUE_BOT_LLM=0` (never use the model), `ACCESSRESCUE_LLM_MODEL`, `ACCESSRESCUE_LLM_PROVIDER` (Groq, OpenRouter or Google Gemini), `PORT` (default 5000, Streamlit uses 8501).

## What it does and does not do
- It checks Twilio's signature on every request and refuses anything else. It will not start without `TWILIO_AUTH_TOKEN`, unless `ACCESSRESCUE_BOT_INSECURE=1` is set for local tests (not allowed together with a public URL).
- Replies are plain text under 1,500 characters and end with the data year and the Medicare-only note. The briefing is shortened.
- Each sender is limited to 10 messages a minute. Repeated deliveries of the same message get the same reply without a new lookup.
- Questions about a specific home or person, or asking for a prediction, are declined. Questions that look like they contain an email, phone number or street address are never sent to the model.
- Message text and phone numbers are not logged. The server is silent by design.
- Twilio, WhatsApp and Groq carry the messages and keep their own records. The welcome message says so.
- The bot only works while your computer, the tunnel and `python whatsapp_bot.py` are running. It is a demo, not a deployed service.
- `.env` holds your Groq key and Twilio token. The project folder is inside OneDrive, so they sync to the cloud. Keep `.env` out of the submission ZIP.
