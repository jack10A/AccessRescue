# Screen-reader pass (NVDA, about 15 minutes)

The automated audit (axe, WCAG 2.2 AA rules) finds roughly a third of real problems. It cannot tell whether the page
makes sense when read aloud. This script covers what it misses. Nobody has run it yet: do it once, fill in the
results table, and copy the summary into `docs/web_testing.md` under "Not tested".

## Set up
1. Install NVDA (free, nvaccess.org). Start it with **Ctrl + Alt + N**. Stop it with **Insert + Q**.
2. Use Firefox or Chrome. Start the site (`python server.py`, then http://127.0.0.1:8765).
3. Turn the monitor off or look away, so you test what is spoken, not what you can see.
4. Keys: **Tab** next control · **H** next heading · **D** next landmark · **Insert + Space** toggles browse/focus mode · **Ctrl** stops speech.

## Script
| # | Do this | It should be spoken as | Pass? |
|---|---|---|---|
| 1 | Open the site. Press **Tab** once | "Skip to content" link, then it works (focus lands in the main area) | |
| 2 | Press **D** repeatedly | Landmarks: navigation "Main", banner, main | |
| 3 | In the sidebar, **Tab** through the page links | Each says its page name; the current page says "current page" | |
| 4 | Press **H** on Overview | One H1, "Overview", then section headings in order | |
| 5 | Tab to the hazard buttons (Calm day, Outage, Fire, Flood...) and press **Space** on Flood | "Flood, toggle button, pressed"; then a status message "Flood added to the simulation" | |
| 6 | Tab to the city picture | A group with a description (time, emergencies, open requests); each resident is a button naming them and their status | |
| 7 | Press **Alt + D** (the flood demo). Press **Page Down** through the chapters | Each chapter title is read as it changes; the presentation region is named "Flood demonstration, guided presentation" | |
| 8 | Leave the demo with **Esc**. Open **Insights and actions** | The before/after picture has two labelled images; the summary line ("N fewer people waiting...") is read when it changes | |
| 9 | Tab to the slider "Compare before and after" and press the arrow keys | Each step announces a value such as "40 percent of the picture shows the community before interventions" | |
| 10 | Open the Ask the data robot (the round button, bottom right) | "Ask the data, dialog"; focus is in "Your question". Type a question and press Enter: "Answer ready" is announced and the answer is readable | |
| 11 | Press **Esc** | The panel closes and focus returns to the robot button | |
| 12 | Open **Disability**. Tab to Walter Hughes' card | Name, category and status are all spoken; after a rescue it also says "What helped: ..." | |
| 13 | Open any chart's "Table view" | A real table with column headers; arrows move cell by cell | |
| 14 | Open the **Crisis kiosk**. Choose a county | The numbers and the script are read in order; the select says its label | |
| 15 | Open **Accessibility settings** (Alt + A). Turn on **Reduce motion** and **Easy read** | Switches say "on/off"; dialog closes with Esc and focus returns | |

## Record what you find
Note the page, the step number, what NVDA said and what it should have said. Typical problems to look for:
- a control read as just "button" or "clickable" with no name
- a picture read as "graphic" with no description
- a change that happens on screen but is never announced
- focus lost after a dialog closes
- text read in the wrong order

Fix anything that blocks a task. Write the rest under "Known limitations" in `docs/web_testing.md`.

| Date | NVDA version | Browser | Steps that failed | Notes |
|---|---|---|---|---|
| | | | | |
