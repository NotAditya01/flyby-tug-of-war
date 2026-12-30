import { Arena } from './types.js';
import { Result, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef } from '@stellar/stellar-sdk/contract';
import { Address } from '@stellar/stellar-sdk';
export interface Client {
    /**
     * Hands the shared arena record to a Flyby session.
     */
    open(args: {
        operator: number;
        engine_app: Uint8Array;
    }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
    /**
     * The arena on Stellar: the last committed state while on a session, else stored state.
     */
    arena(options?: MethodOptions): Promise<AssembledTransaction<Result<Arena, Error>>>;
    /**
     * Requests that the session return the shared arena record home.
     */
    close(options?: MethodOptions): Promise<AssembledTransaction<number>>;
    /**
     * Reclaims the last committed arena state if a session does not answer `close`.
     */
    rollback(options?: MethodOptions): Promise<AssembledTransaction<Result<Arena, Error>>>;
    /**
     * Monotonicity rules enforced by Stellar on every commit and undelegation.
     * Does not call `extend_ttl` because the hub operator pays for commits.
     */
    flyby_check(args: {
        key: Uint8Array;
        old: Uint8Array;
        new: Uint8Array;
    }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
    /**
     * Saves the returned arena state when undelegated by the hub.
     * Does not call `extend_ttl`.
     */
    flyby_undelegate(args: {
        key: Uint8Array;
        state: Uint8Array;
    }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
}
export declare class Client extends ContractClient {
    readonly options: ContractClientOptions;
    constructor(options: ContractClientOptions);
    static deploy<T = Client>(args: {
        hub: string | Address;
        owner: string | Address;
    }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & {
        salt?: Uint8Array;
        address?: string;
    } & ({
        wasmHash: Uint8Array | string;
        format?: "hex" | "base64";
        externalRef?: never;
    } | {
        externalRef: ExternalExecutableRef;
        wasmHash?: never;
        format?: never;
    })): Promise<AssembledTransaction<T>>;
    readonly fromJson: {
        open: (json: string) => AssembledTransaction<Result<bigint, Error>>;
        arena: (json: string) => AssembledTransaction<Result<Arena, Error>>;
        close: (json: string) => AssembledTransaction<number>;
        rollback: (json: string) => AssembledTransaction<Result<Arena, Error>>;
        flyby_check: (json: string) => AssembledTransaction<Result<null, Error>>;
        flyby_undelegate: (json: string) => AssembledTransaction<Result<null, Error>>;
    };
    /** @deprecated Use fromJson instead. */
    readonly fromJSON: {
        open: (json: string) => AssembledTransaction<Result<bigint, Error>>;
        arena: (json: string) => AssembledTransaction<Result<Arena, Error>>;
        close: (json: string) => AssembledTransaction<number>;
        rollback: (json: string) => AssembledTransaction<Result<Arena, Error>>;
        flyby_check: (json: string) => AssembledTransaction<Result<null, Error>>;
        flyby_undelegate: (json: string) => AssembledTransaction<Result<null, Error>>;
    };
}
