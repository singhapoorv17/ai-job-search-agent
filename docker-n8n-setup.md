---
date: 2026-06-25
updated: 2026-06-25
type: reference
tags: [job-search, n8n, docker, vps, setup]
ai-first: true
---

## For future Claude
Step-by-step to install Docker and run n8n on an Ubuntu/Debian VPS for the candidate's job agent. Two paths: quick IP-only start, and domain+HTTPS (needed for clean Google OAuth). Email-sending shortcut: Gmail SMTP app password YOUR_VALUE_HERE the Google Cloud OAuth setup. Part of [[job-search-agent/SETUP]].

## 1. SSH in
```bash
ssh root@YOUR_VPS_IP
```

## 2. Install Docker + Compose (official script)
```bash
curl -fsSL https://get.docker.com | sh
docker --version            # verify, e.g. "Docker version 27.x"
docker compose version      # verify compose plugin
```

## 3. Create the n8n folder + compose file
```bash
mkdir -p ~/n8n && cd ~/n8n
nano docker-compose.yml      # paste the block below, then Ctrl+O, Enter, Ctrl+X
```

### docker-compose.yml — quick start (IP-only)
```yaml
services:
  n8n:
    image: n8nio/n8n:latest
    restart: always
    ports:
      - "5678:5678"
    environment:
      - GENERIC_TIMEZONE=Europe/London
      - TZ=Europe/London
      - N8N_SECURE_COOKIE=false        # allows http access by IP for first login
    volumes:
      - n8n_data:/home/node/.n8n
volumes:
  n8n_data:
```

> **RAM requirement:** n8n needs ~1 GB. A 512 MB droplet OOM-crashes in a loop
> ("Last session crashed" repeating, port 5678 flapping → ERR_CONNECTION_REFUSED).
> Use a **1–2 GB droplet**, and/or add swap as a stopgap:
> ```bash
> sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
> echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
> ```
> Do NOT set `N8N_RUNNERS_ENABLED` — it's deprecated and triggers a Python-runner
> warning loop on images without Python.

## 4. Start it
```bash
docker compose up -d
docker compose logs -f        # watch it boot; Ctrl+C to stop watching (keeps running)
```

## 5. Open n8n + create the owner account
- Visit `http://YOUR_VPS_IP:5678`
- Set up the owner email/password (this is n8n's own login — local to your instance).
- If the firewall blocks it: `ufw allow 5678` (or open port 5678 in the VPS provider's panel).

## 6. Email sending — the simple path (no Google Cloud OAuth)
Use Gmail **SMTP with an App Password** instead of OAuth:
1. On the Google account that will send: enable **2-Step Verification**.
2. Google Account → Security → **App passwords** → generate one for "Mail".
3. In the n8n workflow we'll use the **Send Email (SMTP)** node:
   - Host `smtp.gmail.com`, Port `465`, SSL on
   - User = the Gmail address, Password = the app password
This skips account #4's OAuth dance entirely.

## 7. (Recommended later) Domain + HTTPS via Caddy
Needed only if you'd rather use Google OAuth, or want a clean URL instead of `IP:5678`.
- Point an A record (e.g. `n8n.yourdomain.com`) at the VPS IP.
- Swap the compose for a Caddy reverse proxy that auto-issues HTTPS, and set
  `N8N_HOST`, `N8N_PROTOCOL=https`, `WEBHOOK_URL=https://n8n.yourdomain.com/`.
- Ask Claude for the Caddy compose when ready.

## Upgrade / maintenance
```bash
cd ~/n8n && docker compose pull && docker compose up -d   # update n8n
docker compose down                                       # stop
```
Data persists in the `n8n_data` volume across restarts/updates.
