import { Networks } from '@stellar/stellar-sdk';
import type { Transport } from './chain.js';
import { ServiceError } from './domain.js';

export class MainnetProfile {
  readonly network = 'mainnet' as const;

  constructor(private readonly transport: Pick<Transport, 'network' | 'latest'>) {}

  async status() {
    try {
      const network = await this.transport.network();
      if (network.passphrase !== Networks.PUBLIC) {
        throw new ServiceError('WRONG_NETWORK', 'RPC is not Stellar Mainnet');
      }
      const {sequence, closeTime} = await this.transport.latest();
      return {network:this.network, sequence, closeTime, readOnly:true, mainnetEnabled:false, submitsTransactions:false};
    } catch (error) {
      if (error instanceof ServiceError) throw error;
      throw new ServiceError('RPC_UNAVAILABLE', 'Unable to verify the Mainnet RPC');
    }
  }
}
