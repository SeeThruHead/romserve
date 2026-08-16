# Container Deployment

The repository includes a multi-stage `Dockerfile`. It installs the workspace
from the frozen `pnpm-lock.yaml`, type-checks the server, and carries only the
workspace runtime into the final Bun image. The runtime image installs MAME's
`chdman`, which is required for CHD extraction.

The image runs as a non-root user. Set `APP_UID` and `APP_GID` at build time to
the owner of the host directories when the default `1000:1000` does not match.

Mount these directories on every deployment:

- `/data/store`: content-addressed ROM store
- `/config`: SQLite database and environment/config files
- `/watch`: folders dropped for import

Keep the database under `/config`, for example `/config/romserve.db`. This is
the supported layout for both local disks and SMB-backed storage; measure SMB
performance before choosing where the service and storage should live. The
container does not include host-specific Unraid or Maple verification.

Example:

```sh
docker build --build-arg APP_UID=99 --build-arg APP_GID=100 -t romserve-server .
docker run --rm --name romserve-server \
  -p 4000:4000 \
  -v /path/to/store:/data/store \
  -v /path/to/config:/config \
  -v /path/to/watch:/watch \
  --env-file /path/to/romserve.env \
  romserve-server
```

Set `MAPLE_ENDPOINT` and `MAPLE_INGEST_KEY` in the env file when telemetry is
wanted. The exporter is best effort: collector failures are dropped rather
than returned as import failures. Never commit the ingest key.
