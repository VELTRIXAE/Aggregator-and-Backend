import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from 'node:process';
import { z } from 'zod';
import { manifestSchema } from './domain.js';
import { MainnetProfile } from './mainnet-profile.js';
import { HorizonTrades } from './analytics.js';
import { StellarChain, StellarTransport } from './chain.js';
export function parseEnvironment(values: NodeJS.ProcessEnv) {
  const parsed = z.object({STELLAR_NETWORK:z.enum(['testnet','mainnet']).default('testnet'),MAINNET_RPC_URL:z.url().optional(),PORT:z.coerce.number().int().min(1).max(65535).default(3000),HOST:z.string().default('127.0.0.1'),RPC_URL:z.url().optional(),HORIZON_URL:z.url().default('https://horizon-testnet.stellar.org'),RPC_TIMEOUT_MS:z.coerce.number().int().min(100).max(15000).default(10000),DEPLOYMENTS_FILE:z.string().min(1).optional(),CORS_ORIGINS:z.string().default(''),RPC_CONCURRENCY:z.coerce.number().int().min(1).max(10).default(5),MAX_DISCOVERY_POOLS:z.coerce.number().int().min(1).max(1000).default(1000),DISCOVERY_PAGE_SIZE:z.coerce.number().int().min(1).max(20).default(5),DISCOVERY_TIMEOUT_MS:z.coerce.number().int().min(100).max(15000).default(15000),TRUSTED_PROXIES:z.string().default('')}).parse(values);
  const mainnet = parsed.STELLAR_NETWORK === 'mainnet';
  if (mainnet && (parsed.RPC_URL !== undefined || parsed.DEPLOYMENTS_FILE !== undefined)) {
    throw new Error('Mainnet requires a separate profile without RPC_URL or DEPLOYMENTS_FILE');
  }
  if (!mainnet && parsed.MAINNET_RPC_URL !== undefined) {
    throw new Error('MAINNET_RPC_URL is only valid in the Mainnet profile');
  }
  const rpcEndpoint = mainnet ? parsed.MAINNET_RPC_URL : parsed.RPC_URL ?? 'https://soroban-testnet.stellar.org';
  if (!rpcEndpoint) throw new Error('MAINNET_RPC_URL is required in the Mainnet profile');
  const rpcUrl = new URL(rpcEndpoint);
  const hostname = rpcUrl.hostname.toLowerCase().replace(/\.$/, '');
  const hasNetworkLabel = (network: string) => hostname.split(/[.-]/).includes(network)
    || rpcUrl.pathname.toLowerCase().split('/').includes(network);
  if (mainnet ? hasNetworkLabel('testnet') : (hasNetworkLabel('mainnet') || hostname === 'horizon.stellar.org')) {
    throw new Error('RPC endpoint belongs to a different Stellar network');
  }
  const env = {...parsed, RPC_URL:rpcEndpoint, DEPLOYMENTS_FILE:mainnet ? undefined : parsed.DEPLOYMENTS_FILE ?? 'config/testnet.json'};
  if (rpcUrl.protocol !== 'https:' || rpcUrl.username || rpcUrl.password || rpcUrl.search || rpcUrl.hash) throw new Error('RPC_URL must use HTTPS without credentials, query parameters or fragments');
  const horizon = new URL(env.HORIZON_URL);
  if (horizon.protocol !== 'https:' || horizon.username || horizon.password || horizon.search || horizon.hash) throw new Error('HORIZON_URL must use HTTPS without credentials, query parameters or fragments');
  const origins = env.CORS_ORIGINS.split(',').map(s=>s.trim()).filter(Boolean);
  for (const origin of origins) if (origin === '*' || new URL(origin).origin !== origin) throw new Error('CORS origins must be exact origins');
  // Forwarded headers are client-controlled unless they come from a listed proxy, so nothing is trusted by default.
  const trustedProxies = env.TRUSTED_PROXIES.split(',').map(s=>s.trim()).filter(Boolean);
  for (const proxy of trustedProxies) {
    const [address,prefix,...rest] = proxy.split('/');
    const version = isIP(address!);
    if (!version || rest.length || (prefix !== undefined && (!/^[0-9]{1,3}$/.test(prefix) || Number(prefix) > (version === 4 ? 32 : 128) || Number(prefix) === 0))) throw new Error('TRUSTED_PROXIES must list exact IP addresses or CIDR ranges');
  }
  return {env,origins,trustedProxies};
}
export async function loadConfig() {
  const root = fileURLToPath(new URL('../../',import.meta.url));
  try { loadEnvFile(resolve(root,'.env')); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const {env,origins,trustedProxies} = parseEnvironment(process.env);
  const transport = new StellarTransport(env.RPC_URL,env.RPC_TIMEOUT_MS,env.RPC_CONCURRENCY);
  if (!env.DEPLOYMENTS_FILE) return {env,origins,trustedProxies,chain:new MainnetProfile(transport)};
  const manifest = manifestSchema.parse(JSON.parse(await readFile(resolve(root,env.DEPLOYMENTS_FILE),'utf8')));
  return {env,origins,trustedProxies,chain:new StellarChain(manifest,transport,{maxPools:env.MAX_DISCOVERY_POOLS,pageSize:env.DISCOVERY_PAGE_SIZE,timeoutMs:env.DISCOVERY_TIMEOUT_MS},new HorizonTrades(env.HORIZON_URL,env.RPC_TIMEOUT_MS))};
}
