/**
 * Soroban RPC / Stellar standalone network test container.
 *
 * Spins up a real Stellar core network (standalone) with the Soroban RPC
 * server exposed, so contract event integration tests can subscribe to and
 * emit real contract events against real Soroban infrastructure rather than
 * mocks.
 *
 * Uses the official `stellar/quickstart` image in standalone mode.
 */

import { GenericContainer, Wait, type StartedTestContainer } from "testcontainers";

export const SOROBAN_RPC_PORT = 8000;

export interface SorobanRpcContainer {
  container: StartedTestContainer;
  /** Base URL of the Soroban RPC server (http://host:exposedPort). */
  rpcUrl: string;
  networkPassphrase: string;
    containerName: string;
    stop: () => Promise<unknown>;
  }

export async function startSorobanRpcContainer(imageTag = "latest"): Promise<SorobanRpcContainer> {
  const container = await new GenericContainer(`stellar/quickstart:${imageTag}`)
    .withName(`audit-ledger-soroban-${Date.now()}`)
    .withCommand([
      "--standalone",
      "--enable-soroban-rpc",
      "--enable-rpc",
      "--protocol-version=21",
      "--no-stellar-core",
      "--local-http-port=8000",
    ])
    .withExposedPorts(SOROBAN_RPC_PORT, 8001)
    .withWaitStrategy(
      Wait.forLogMessage(/Soroban RPC server is running/i, 2).withStartupTimeout(240_000)
    )
    .start();

  const host = container.getHost();
  const port = container.getMappedPort(SOROBAN_RPC_PORT);

  return {
    container,
    rpcUrl: `http://${host}:${port}`,
    networkPassphrase: "Standalone Network ; February 2017",
    containerName: container.getName(),
    stop: () => container.stop(),
  };
}
