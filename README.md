# Social Ranar Admin (`/admin`)

Standalone live users dashboard for **Social Ranar** (`socialranar.in/admin`).

## Run on VPS

```bash
node server.js
```

Listens on port `4100` by default (`PORT=4100 node server.js`) and proxies live user data from `db/users.json` via `/api/users` and `/admin/api/users`.

## Nginx Config (`socialranar.in/admin`)

```nginx
location /admin/ {
    proxy_pass http://127.0.0.1:4100/admin/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```
