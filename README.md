# Social Ranar Admin (`/admin`)

Standalone live users dashboard for **Social Ranar** (`socialranar.in/admin`).

## 1. Run with Docker on VPS

```bash
git clone https://github.com/shonkuweb/SocialRanarAdmin.git
cd SocialRanarAdmin
docker compose up -d --build
```

This runs the container on `127.0.0.1:4100` (`restart: unless-stopped`).

## 2. Domain & DNS Setup (`socialranar.in`)

In your domain registrar (Cloudflare, Hostinger, GoDaddy, Namecheap, etc.), add an **A record**:

- **Type:** `A`
- **Name:** `@` (and optionally `www`)
- **Value:** `<YOUR_VPS_PUBLIC_IP>`
- **TTL:** Auto / 300

## 3. Nginx Reverse Proxy (`socialranar.in/admin`)

Create `/etc/nginx/sites-available/socialranar.in`:

```nginx
server {
    listen 80;
    server_name socialranar.in www.socialranar.in;

    location = /admin {
        return 308 /admin/;
    }

    location /admin/ {
        proxy_pass http://127.0.0.1:4100/admin/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Enable the site, reload Nginx, and add free HTTPS with Certbot:

```bash
sudo ln -s /etc/nginx/sites-available/socialranar.in /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d socialranar.in -d www.socialranar.in
```

## 4. Update Later

```bash
cd SocialRanarAdmin
git pull
docker compose up -d --build
```
