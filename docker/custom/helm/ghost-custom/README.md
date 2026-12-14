# ghost-custom Helm chart

Deploys the custom Ghost image (`sakthidocker2004/ghost-custom`) on Kubernetes, with an optional
bundled MySQL 8.

```bash
helm install blog docker/custom/helm/ghost-custom -n blog --create-namespace \
  --set url=https://blog.example.com \
  --set mail.from="Blog <noreply@example.com>" \
  --set mail.smtp.host=smtp.example.com \
  --set mail.smtp.user=apikey \
  --set mail.smtp.password='…'
```

## How mail is configured

There are two places mail can be configured. One of them is active at a time:

| Source                                                          | Set by                                                                                           | Used when                                                                          |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| **Admin** (Settings → Advanced → Email transport)               | The Site Owner, in the browser. Stored in the database (password encrypted with `encryptionKey`) | A transport is saved there: SMTP with a host, or Mailgun with a domain and API key |
| **Server configuration** (`mail.*` values → `mail__*` env vars) | Whoever runs the chart                                                                           | Nothing is saved in Admin                                                          |

The server configuration is the fallback, so it stays in the values even while Admin overrides
it. The Admin page shows which source is active and, for an override, a **Use server
configuration** button that removes the saved transport.

The test email always uses the saved settings. The button is disabled while there are unsaved
changes.

Newsletters are not affected by either: they use the Mailgun bulk email settings.

## One pod, always

Ghost keeps settings, caches and scheduled jobs in process memory and does not support more than
one process per site. The chart therefore has no `replicaCount`, uses the `Recreate` strategy, and
**no HorizontalPodAutoscaler may target the Deployment**. Mail settings are additionally re-read
from the database before sending, so a second process during a rollout never sends with stale
credentials, but other settings are not.

## Values

| Value                                      | Default                         | Notes                                                                                    |
| ------------------------------------------ | ------------------------------- | ---------------------------------------------------------------------------------------- |
| `url`                                      | `http://localhost:2368`         | Public URL. With `https://`, probes send `X-Forwarded-Proto: https`                      |
| `image.tag`                                | chart `appVersion`              | Pin a build tag (`6.79.0-<n>`) in production                                             |
| `encryptionKey`                            | generated, kept across upgrades | Encrypts the SMTP password saved in Admin. Back it up with the database                  |
| `staffDeviceVerification`                  | `true`                          | Email 2FA for staff sign-in; needs working mail first                                    |
| `mail.transport`                           | `smtp`                          | `smtp` or `direct`                                                                       |
| `mail.smtp.host/port/secure/user/password` |                                 | `secure: true` for port 465; 587 uses STARTTLS                                           |
| `mail.existingSecret`                      |                                 | Secret with `smtp-user` / `smtp-password` (key names configurable)                       |
| `mysql.enabled`                            | `true`                          | Bundled MySQL StatefulSet. Set `false` and fill `externalDatabase.*` for a managed DB    |
| `mysql.rootPassword`                       | generated, kept across upgrades |                                                                                          |
| `mysql.podSecurityContext`                 | `{}`                            | On Ubuntu k3s hosts where AppArmor stalls MySQL: `{appArmorProfile: {type: Unconfined}}` |
| `externalDatabase.*`                       |                                 | `host`, `port`, `user`, `database`, `password` or `existingSecret`                       |
| `persistence.*`                            | 10Gi PVC                        | Content (images, themes, files) at `/var/lib/ghost/content`. Kept on uninstall           |
| `ingress.*`                                | disabled                        | Allow large request bodies for uploads and backup imports                                |
| `extraEnv`                                 | `[]`                            | Any other Ghost config as `name__path` env vars                                          |

## Changing the server mail credentials

```bash
helm upgrade blog docker/custom/helm/ghost-custom -n blog --reuse-values \
  --set mail.smtp.user=new-user --set mail.smtp.password='…'
```

Ghost restarts automatically (the pod template carries a checksum of the Secret). If a transport
is saved in Admin it still wins: use **Use server configuration** on the Admin page to switch to
the new credentials.
