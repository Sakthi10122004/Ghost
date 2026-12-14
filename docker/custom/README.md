# Ghost (custom build)

[Ghost](https://ghost.org) 6 with extra features, packaged as a **drop-in replacement for the official
[`ghost:6`](https://hub.docker.com/_/ghost) image**. It uses the same content path, user, port and
environment-variable config, so you can switch an existing site by changing only the image name.

Source: [github.com/Sakthi10122004/Ghost](https://github.com/Sakthi10122004/Ghost/tree/custom/main) (branch `custom/main`)

## What's added on top of Ghost

| Feature                                                                                                                                                                       | Where in Admin                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| **Forms**: build forms, embed them on the site, collect submissions, export them as CSV                                                                                       | Sidebar → **Forms**                                |
| **Mail transport**: set SMTP or Mailgun for transactional email (invites, password resets, member sign-in) from Admin, without a restart. Includes a "Send test email" button | Settings → Advanced → **Mail transport**           |
| **Encrypted SMTP password**: stored AES-256-GCM encrypted in the database, never shown back in Admin and never included in exports                                            | —                                                  |
| **Full site export**: the export zip can include uploaded images, media and files, not just content                                                                           | Settings → Advanced → Import/Export → **All data** |

## Tags

| Tag                         | Meaning                                                                                                               |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `latest`                    | Newest **released** build: one that was promoted on purpose after its tests, smoke test and vulnerability scan passed |
| `6.79.0` (Ghost version)    | Newest released build for that Ghost version                                                                          |
| `6.79.0-12` (version-build) | One exact build that never changes. The build number only goes up. **Use this in production**                         |
| `edge`                      | Newest build of `custom/main`, not yet released. For testing only                                                     |

Every build passes the unit and API tests, a boot test and a vulnerability scan (no critical issue with a fix available) before it is pushed.

Platform: `linux/amd64`.

## Quick start (docker compose)

```yaml
services:
  ghost:
    image: DOCKERHUB_IMAGE:latest
    restart: always
    ports:
      - "2368:2368"
    environment:
      url: http://localhost:2368
      database__client: mysql
      database__connection__host: db
      database__connection__user: root
      database__connection__password: example
      database__connection__database: ghost
      # Key that encrypts secret settings (SMTP password). Keep it safe and never change it.
      secrets__encryptionKey: change-me-to-a-long-random-string
    volumes:
      - ghost:/var/lib/ghost/content
    depends_on:
      - db

  db:
    image: mysql:8.0
    restart: always
    environment:
      MYSQL_ROOT_PASSWORD: example
    volumes:
      - db:/var/lib/mysql

volumes:
  ghost:
  db:
```

## Kubernetes / k3s / Helm

Use it anywhere the official `ghost:6` image works. Change only the image:

```yaml
containers:
  - name: ghost
    image: DOCKERHUB_IMAGE:6.79.0-12
    ports:
      - containerPort: 2368
    volumeMounts:
      - name: content
        mountPath: /var/lib/ghost/content
    env:
      - name: secrets__encryptionKey
        valueFrom:
          secretKeyRef: { name: ghost-secrets, key: encryption-key }
```

- Run **1 replica** with `strategy: Recreate`. Ghost can't run as several copies at once.
- When running as non-root (`runAsUser: 1000`), set `fsGroup: 1000` so the volume is writable.
- Needs **MySQL 8**.

## Switching from the official image

1. Back up first (Settings → Import/Export, plus your database).
2. Change the image from `ghost:6.x` to this image, with the **same** volume and database.
3. On start, Ghost adds the new tables (`forms`, `form_submissions`) and settings. Existing data is not changed.

If you switch back to the official image later, the extra tables and settings stay in the database unused.

## Configuration

All standard Ghost settings work as environment variables (`database__connection__host`, `url`,
`mail__transport`, …). See [Ghost's config docs](https://docs.ghost.org/config/). Extra settings:

| Variable                 | Purpose                                                                                                                                                                             |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `secrets__encryptionKey` | Encrypts the SMTP password in the database. If it isn't set, a key is generated in `content/data/.settings-encryption-key`. If the key is lost, re-enter the SMTP password in Admin |

**Mail:** the SMTP settings in Admin take priority. If no SMTP host is set there, Ghost uses
`mail__*` environment variables / `config.production.json` as usual.
