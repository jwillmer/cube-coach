# Self-hosting

There are two ways to host Cube Coach:

| | Page only | Page and server |
|---|---|---|
| Lessons, patterns, your own cube, offline | yes | yes |
| [Connect your AI](connect-your-ai.md) | no | yes |
| Needs | any static web host | a machine that runs Node.js 22.12 or newer |

## Page only, on GitHub Pages

1. Fork the repository.
2. In **Settings → Pages**, set **Source** to **GitHub Actions**. A private repository needs a paid
   GitHub plan for this, and the page itself is public either way.
3. Push to `main`, or start the **Pages** workflow by hand. It tests, builds and publishes the app and
   these docs.

On another static host, build it yourself and upload `dist/`:

```sh
npm ci
VITE_RELAY=off npm run build
```

If the page is not at the root of its domain, also set the path, with a slash at both ends:
`BASE_PATH=/cube/`.

## Page and server

```sh
npm ci
npm run build
npm start
```

This serves everything on port 8134. The server stores nothing on disk, so there is nothing to back
up, and a restart is harmless.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8134` | port to listen on |
| `PUBLIC_URL` | from the request | the address users open, e.g. `https://cube.example.com` |
| `STATIC_DIR` | `dist` with `npm start` | folder with the built page |
| `CHAT_APP_HTML` | `dist-app/cube-app.html` | the cube shown inside an AI chat |

With the server, host it at the root of a (sub)domain and leave out `BASE_PATH` and `VITE_RELAY`.

### Put it on the internet

Claude reaches your copy from the internet, so it needs a public `https://` address. Put a reverse
proxy such as Caddy in front:

```
cube.example.com {
    reverse_proxy localhost:8134
}
```

Two things to know:

- **There is no login.** A random link code is all that separates users. That is fine for cubes, but
  the code is part of the address, so it can end up in your proxy's access log.
- **Keep one connection open.** The page listens on `/relay/…/events` all the time. Your proxy must
  not buffer that route or cut it off.

On Linux, `scripts/serve.sh` starts or restarts the server in the background on port 8133.
