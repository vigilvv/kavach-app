import { execFileSync } from "node:child_process";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";

/**
 * Colima / Docker Desktop on macOS put the socket somewhere other than
 * /var/run/docker.sock; Testcontainers only finds it via DOCKER_HOST.
 * Take it from the active `docker context` when DOCKER_HOST isn't set.
 */
function useDockerContext() {
  if (process.env.DOCKER_HOST) return;
  try {
    const host = execFileSync("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], { encoding: "utf8" }).trim();
    if (host && host !== "unix:///var/run/docker.sock") {
      process.env.DOCKER_HOST = host;
      // Inside the VM the daemon socket is still the standard path (needed by the Ryuk cleanup container).
      process.env.TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE ??= "/var/run/docker.sock";
    }
  } catch {
    /* no docker CLI: let Testcontainers try its defaults */
  }
}

/** Starts a fresh PostgreSQL 17 for the integration run and points DATABASE_URL at it (test workers inherit it). */
export default async function setup() {
  if (process.env.INTEGRATION_DATABASE_URL) {
    process.env.DATABASE_URL = process.env.INTEGRATION_DATABASE_URL;
    return;
  }
  useDockerContext();
  const pg: StartedPostgreSqlContainer = await new PostgreSqlContainer("postgres:17-alpine")
    .withDatabase("kavach_test")
    .withUsername("kavach")
    .withPassword("kavach")
    .start();
  process.env.DATABASE_URL = pg.getConnectionUri();
  return async () => {
    await pg.stop();
  };
}
