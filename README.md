# Aditya Naidu — Portfolio

Personal portfolio website for Aditya Naidu, Deep Learning Engineer and Machine Learning student, live at [adityanaidu.work](https://adityanaidu.work).

Built with plain HTML, CSS, and vanilla JavaScript (zero frontend frameworks or build bundlers) using a dark nocturnal locker, lined-notebook, and archival-folder aesthetic.

## Pages

- **Home (`index.html`)** — Locker hero with pixel-art portrait, introduction, and tech stack stickers.
- **About (`about.html`)** — Background, Team Acroracerz (aBAJA SAE India 2026) highlights, current focus areas, and tools.
- **Projects (`projects.html`)** — Pure-CSS filterable project folders covering LLMs/agents, computer vision/deep learning, and AI systems.
- **Live Demos (`demos.html`)** — Interactive model playground featuring:
  - **RAE** — Fine-tuned `Qwen2.5-0.5B-Instruct` PEFT LoRA portfolio assistant (also accessible as a floating mini-widget with seamless session handoff to full view).
  - **YOLO26s-P2CA** — 9-class driving object detector supporting image upload, camera photo capture, confidence/IoU sliders, annotated output, and bounding-box breakdowns.
- **Art (`art.html`)** — Corkboard gallery for pixel art, sketches, and sprites.
- **Links (`links.html`)** — GitHub, LinkedIn, Email, Resume, and Kaggle.

## Architecture & Hosting

- **Primary Origin (Live Demos Enabled):** Served from a local machine behind a Cloudflare Tunnel, exposing static assets alongside local FastAPI inference endpoints (`/chat` for RAE and `/predict` for YOLO26s-P2CA).
- **Automatic Backup (GitHub Pages):** A Cloudflare Worker routes traffic to the primary origin and automatically fails over to GitHub Pages (`backup.adityanaidu.work`) whenever the primary origin is offline.
- **Graceful Degradation:** Interactive demos and the `demos` navigation tab check `/__origin` at runtime and remain completely hidden on the static GitHub Pages backup.

## Development & Cache Busting

Run a local static server from the repository root:

```bash
python -m http.server 8080 --bind 127.0.0.1
```

Whenever CSS or JS files are modified, run the content-hash cache buster to update `?v=<sha256>` asset URLs across all HTML pages:

```bash
python cache_bust.py
```

Versioned assets (`?v=...`) are served with `Cache-Control: public, max-age=31536000, immutable`, while HTML pages use `Cache-Control: no-cache` so updates appear immediately without requiring a hard refresh.
