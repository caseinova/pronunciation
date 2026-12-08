# Soundcheck

Soundcheck compares the phonemes in an English sentence with the phonemes in a recording and highlights words to practice.

## Run on Windows

If the model and dependencies are already installed, open PowerShell in this folder and run the start command.

```powershell
npm.cmd start
```

Open [Soundcheck on this computer](http://127.0.0.1:4173) and keep the PowerShell window open while you practice.

## Set up a fresh copy

With Node.js 20 or later installed, run the following commands once while connected to the internet.

```powershell
npm.cmd ci
npm.cmd run setup
```

The setup command downloads and verifies the 123 MB [OpenPronounce speech model](https://huggingface.co/OpenPronounce/wav2vec2-base-phones-en) in the `models` directory. Later starts read those files from disk.

The local server listens on `127.0.0.1`. The browser sends audio to the local server for analysis, and Soundcheck keeps recordings in memory. Text-to-phoneme conversion and speech analysis work offline after setup. The **Listen to reference** button uses an installed offline browser voice for the selected accent.

## Deploy on Render

Connect the GitHub repository to a Render Node web service. Render supplies `PORT` and `RENDER_EXTERNAL_URL`. Soundcheck uses them to listen on `0.0.0.0` and accept requests from the service's HTTPS origin. [Render web services](https://render.com/docs/web-services)

| Setting | Value |
| --- | --- |
| Build command | `ONNXRUNTIME_NODE_INSTALL=skip npm ci && npm run setup` |
| Start command | `npm start` |

The build downloads the model to the server. The hosted app sends recordings to the server over HTTPS for analysis in memory.
