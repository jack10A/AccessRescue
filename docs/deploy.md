# Free permanent hosting (Hugging Face Spaces, Docker)

The dashboard runs from a Docker image with Python, Java and the small Gold layer, so it works with the laptop off.

## Build the upload folder
`python deploy/make_space.py ../AccessRescue-space` copies only what the dashboard needs (about 23 MB, 150 files). The Groq key, `.env`, raw downloads, notebooks and tests are not copied. The image was built and tested locally with Docker.

## Publish
1. Create a free account at huggingface.co.
2. **New Space**: name `accessrescue`, SDK **Docker** (Blank), hardware **CPU basic (free)**, visibility **Public**.
3. Upload the contents of `AccessRescue-space` (everything inside it, including the hidden `.streamlit` folder) with **Files > Add file > Upload files**, then commit. The command line works too:
   `git clone https://huggingface.co/spaces/<you>/accessrescue`, copy the files in, `git add .`, `git commit`, `git push` (use an access token as the password).
4. Wait 5 to 10 minutes for the first build. The link is `https://<you>-accessrescue.hf.space`.

## Notes
- A free Space sleeps after about 48 hours without visitors and wakes on the next visit in about a minute.
- The public copy has no Groq key. "Ask the data" uses its keyword matcher unless a visitor pastes their own key.
- The WhatsApp bot is not part of this. It needs a process that runs all the time.
- To update the Space after a change, rerun `make_space.py` and upload the changed files.

# Streamlit Community Cloud (free)

Hugging Face now restricts Docker Spaces on free accounts, so use Streamlit Community Cloud instead.
1. Push the project to GitHub (done: `jack10A/AccessRescue`, private).
2. Sign in at share.streamlit.io with that GitHub account and allow access to the private repo.
3. **Create app**: repository `jack10A/AccessRescue`, branch `main`, main file `dashboard.py`.
4. In **Advanced settings** choose Python **3.12**.
5. Deploy. `requirements.txt` installs Python packages and `packages.txt` installs Java (`default-jre-headless`) for PySpark. The first build takes several minutes.

Every page was checked inside a 1 GB container with a 768 MB Spark heap (set by default in `dashboard.py`). If the host has less memory the app may restart; set the secret `ACCESSRESCUE_SPARK_MEMORY = "512m"` in the app settings.
The app has no model key. "Ask the data" uses its keyword matcher unless a visitor pastes their own key. The WhatsApp bot is not hosted.
