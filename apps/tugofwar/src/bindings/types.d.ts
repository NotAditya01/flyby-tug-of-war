/**
* Error Enum: Error
*/
export declare const Error: {
    1: {
        message: string;
    };
    2: {
        message: string;
    };
    3: {
        message: string;
    };
    /**
     * The arena is already delegated to a session.
     */
    4: {
        message: string;
    };
};
/**
 * Struct: Arena
 */
export interface Arena {
    cyan_pulls: bigint;
    cyan_wins: bigint;
    ember_pulls: bigint;
    ember_wins: bigint;
    round: bigint;
    total_pulls: bigint;
}
