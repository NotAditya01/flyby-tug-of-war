// Generated from tugofwar.rv32a - FlybyApp interface v0.1.0
// Generated from tugofwar.rv32a - TugOfWar interface v0.1.0
// DO NOT EDIT. Re-run codegen to update.

import * as __gh_protocol from "@thruputchain/protocol";
import * as __gh_protocol_utils from "@thruputchain/protocol/utils";
import * as __gh_contract_spec from "@thruputchain/contract-spec";
import * as __gh_client_contract from "@thruputchain/client/contract";

const __gh_s = __gh_contract_spec.contractSpecString;

const __gh_entrypoints = {
  FlybyApp: {
    v0_1: {
      flybyReceive: __gh_protocol.contractEntrypointID(__gh_protocol_utils.fromHex("cfeea54a3b0857b7")),
      flybyRelease: __gh_protocol.contractEntrypointID(__gh_protocol_utils.fromHex("309a240177029fe7")),
    },
  },
  TugOfWar: {
    v0_1: {
      arena: __gh_protocol.contractEntrypointID(__gh_protocol_utils.fromHex("4c060632971c504e")),
      commit: __gh_protocol.contractEntrypointID(__gh_protocol_utils.fromHex("943dadd15f6c66a5")),
      initialize: __gh_protocol.contractEntrypointID(__gh_protocol_utils.fromHex("8f17dc1ecacf6577")),
      pull: __gh_protocol.contractEntrypointID(__gh_protocol_utils.fromHex("be09fddedfbf46ee")),
      settleRound: __gh_protocol.contractEntrypointID(__gh_protocol_utils.fromHex("ca53157429930c36")),
    },
  },
} as const;

export namespace flyby_engine {

  export namespace v0_1 {

    export type StellarAddress =
      { case: "Account"; value: readonly [__gh_client_contract.FixedBytes<32>] }
      | { case: "Contract"; value: readonly [__gh_client_contract.FixedBytes<32>] };
  }
}

export namespace tugofwar {

  export namespace v0_1 {

    export interface Config { "port": __gh_protocol.ContractAddress; "home": __gh_codegen.flyby_engine$v0_1$StellarAddress; "tasks": __gh_protocol.ContractAddress; }

    export type TugOfWarError = 1n | 2n | 3n | 4n | 5n | 6n | 7n;

    export interface PullEvent extends __gh_client_contract.DecodedContractEvent<
      "PullEvent",
      { "delegation": bigint },
      { "team": bigint; "power": bigint }
    > {}

    export interface PullEventFilter {
      "delegation"?: __gh_client_contract.ContractEventFilterValue<bigint>;
    }

    export interface RoundEvent extends __gh_client_contract.DecodedContractEvent<
      "RoundEvent",
      { "delegation": bigint },
      { "round": bigint; "winner": bigint; "cyan_pulls": bigint; "ember_pulls": bigint }
    > {}

    export interface RoundEventFilter {
      "delegation"?: __gh_client_contract.ContractEventFilterValue<bigint>;
    }

    export namespace record {

      export interface Arena { "cyan_pulls": bigint; "ember_pulls": bigint; "cyan_wins": bigint; "ember_wins": bigint; "round": bigint; "total_pulls": bigint; }
    }
  }
}

export namespace FlybyApp {

  export namespace v0_1 {

    export interface FlybyReceiveArgs {
      delegation: bigint;
      app: __gh_codegen.flyby_engine$v0_1$StellarAddress;
      key: globalThis.Uint8Array;
      state: globalThis.Uint8Array;
      data: globalThis.Uint8Array;
    }
    export type FlybyReceiveResult = void;

    export interface FlybyReleaseArgs {
      delegation: bigint;
    }
    export type FlybyReleaseResult = void;

    export type DeclaredException = never;
    export type Exception = __gh_client_contract.ContractException<DeclaredException>;
  }
}

export namespace TugOfWar {

  export namespace v0_1 {

    export interface ArenaArgs {
      delegation: bigint;
    }
    export type ArenaResult = __gh_codegen.tugofwar$v0_1$record$Arena | null;

    export interface CommitArgs {
      delegation: bigint;
    }
    export type CommitResult = void;

    export interface InitializeArgs {
      config: __gh_codegen.tugofwar$v0_1$Config;
    }
    export type InitializeResult = void;

    export interface PullArgs {
      delegation: bigint;
      team: bigint;
      power: bigint;
    }
    export type PullResult = void;

    export interface SettleRoundArgs {
      delegation: bigint;
    }
    export type SettleRoundResult = void;

    export type DeclaredException =
      {
        kind: "declared";
        name: "TugOfWarError";
        selector: 0x803d5d679bb441e4n;
        value: __gh_codegen.tugofwar$v0_1$TugOfWarError;
      };
    export type Exception = __gh_client_contract.ContractException<DeclaredException>;
  }
}

export const spec: __gh_client_contract.ContractSpec = {
  interfaces: [
    {
      name: __gh_s("FlybyApp"),
      vers: __gh_s("0.1.0"),
      throws: [
      ],
      methods: [
        {
          name: __gh_s("flyby_receive"),
          args: [
            { name: __gh_s("delegation"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
            { name: __gh_s("app"), ty: { v: __gh_contract_spec.ContractTypeKind.Named, named: { name: { crate_name: __gh_s("flyby-engine"), major: __gh_s("0.1"), module_path: __gh_s("flyby_engine"), declared: __gh_s("StellarAddress") }, args: [] } } },
            { name: __gh_s("key"), ty: { v: __gh_contract_spec.ContractTypeKind.Vector, vector: { element: { v: __gh_contract_spec.ContractTypeKind.U8 }, max_len: 128n } } },
            { name: __gh_s("state"), ty: { v: __gh_contract_spec.ContractTypeKind.Vector, vector: { element: { v: __gh_contract_spec.ContractTypeKind.U8 }, max_len: 4096n } } },
            { name: __gh_s("data"), ty: { v: __gh_contract_spec.ContractTypeKind.Vector, vector: { element: { v: __gh_contract_spec.ContractTypeKind.U8 }, max_len: 768n } } },
          ],
          return_type: { v: __gh_contract_spec.ContractTypeKind.Void },
          effect: __gh_client_contract.ContractMethodEffect.EffectStateChanging,
        },
        {
          name: __gh_s("flyby_release"),
          args: [
            { name: __gh_s("delegation"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
          ],
          return_type: { v: __gh_contract_spec.ContractTypeKind.Void },
          effect: __gh_client_contract.ContractMethodEffect.EffectStateChanging,
        },
      ],
    },
    {
      name: __gh_s("TugOfWar"),
      vers: __gh_s("0.1.0"),
      throws: [
        { selector: 0x803d5d679bb441e4n, ty: { v: __gh_contract_spec.ContractTypeKind.Named, named: { name: { crate_name: __gh_s("tugofwar"), major: __gh_s("0.1"), module_path: __gh_s("tugofwar"), declared: __gh_s("TugOfWarError") }, args: [] } } },
      ],
      methods: [
        {
          name: __gh_s("arena"),
          args: [
            { name: __gh_s("delegation"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
          ],
          return_type: { v: __gh_contract_spec.ContractTypeKind.Option, option_inner: { v: __gh_contract_spec.ContractTypeKind.Named, named: { name: { crate_name: __gh_s("tugofwar"), major: __gh_s("0.1"), module_path: __gh_s("tugofwar::record"), declared: __gh_s("Arena") }, args: [] } } },
          effect: null,
        },
        {
          name: __gh_s("commit"),
          args: [
            { name: __gh_s("delegation"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
          ],
          return_type: { v: __gh_contract_spec.ContractTypeKind.Void },
          effect: null,
        },
        {
          name: __gh_s("initialize"),
          args: [
            { name: __gh_s("config"), ty: { v: __gh_contract_spec.ContractTypeKind.Named, named: { name: { crate_name: __gh_s("tugofwar"), major: __gh_s("0.1"), module_path: __gh_s("tugofwar"), declared: __gh_s("Config") }, args: [] } } },
          ],
          return_type: { v: __gh_contract_spec.ContractTypeKind.Void },
          effect: null,
        },
        {
          name: __gh_s("pull"),
          args: [
            { name: __gh_s("delegation"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
            { name: __gh_s("team"), ty: { v: __gh_contract_spec.ContractTypeKind.U32 } },
            { name: __gh_s("power"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
          ],
          return_type: { v: __gh_contract_spec.ContractTypeKind.Void },
          effect: null,
        },
        {
          name: __gh_s("settle_round"),
          args: [
            { name: __gh_s("delegation"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
          ],
          return_type: { v: __gh_contract_spec.ContractTypeKind.Void },
          effect: null,
        },
      ],
    },
  ],
  type_defs: [
    {
      v: __gh_contract_spec.ContractTypeDefKind.TypeDefUnion,
      union_def: {
        name: { crate_name: __gh_s("flyby-engine"), major: __gh_s("0.1"), module_path: __gh_s("flyby_engine"), declared: __gh_s("StellarAddress") },
        type_params: [],
        cases: [
          {
            name: __gh_s("Account"),
            discriminant: 0n,
            case_type: { v: __gh_contract_spec.ContractUnionCaseKind.UnionCaseTuple, tuple: [{ v: __gh_contract_spec.ContractTypeKind.Array, array: { element: { v: __gh_contract_spec.ContractTypeKind.U8 }, len: 32n } }] },
          },
          {
            name: __gh_s("Contract"),
            discriminant: 1n,
            case_type: { v: __gh_contract_spec.ContractUnionCaseKind.UnionCaseTuple, tuple: [{ v: __gh_contract_spec.ContractTypeKind.Array, array: { element: { v: __gh_contract_spec.ContractTypeKind.U8 }, len: 32n } }] },
          },
        ],
      },
    },
    {
      v: __gh_contract_spec.ContractTypeDefKind.TypeDefStruct,
      struct_def: {
        name: { crate_name: __gh_s("tugofwar"), major: __gh_s("0.1"), module_path: __gh_s("tugofwar"), declared: __gh_s("Config") },
        type_params: [],
        fields: [
          { name: __gh_s("port"), ty: { v: __gh_contract_spec.ContractTypeKind.Address } },
          { name: __gh_s("home"), ty: { v: __gh_contract_spec.ContractTypeKind.Named, named: { name: { crate_name: __gh_s("flyby-engine"), major: __gh_s("0.1"), module_path: __gh_s("flyby_engine"), declared: __gh_s("StellarAddress") }, args: [] } } },
          { name: __gh_s("tasks"), ty: { v: __gh_contract_spec.ContractTypeKind.Address } },
        ],
      },
    },
    {
      v: __gh_contract_spec.ContractTypeDefKind.TypeDefEnum,
      enum_def: {
        name: { crate_name: __gh_s("tugofwar"), major: __gh_s("0.1"), module_path: __gh_s("tugofwar"), declared: __gh_s("TugOfWarError") },
        variants: [
          { name: __gh_s("AlreadyInitialized"), value: 1n },
          { name: __gh_s("Stranger"), value: 2n },
          { name: __gh_s("NotAllowed"), value: 3n },
          { name: __gh_s("NotHere"), value: 4n },
          { name: __gh_s("BadState"), value: 5n },
          { name: __gh_s("BadTeam"), value: 6n },
          { name: __gh_s("RoundNotReady"), value: 7n },
        ],
      },
    },
    {
      v: __gh_contract_spec.ContractTypeDefKind.TypeDefStruct,
      struct_def: {
        name: { crate_name: __gh_s("tugofwar"), major: __gh_s("0.1"), module_path: __gh_s("tugofwar::record"), declared: __gh_s("Arena") },
        type_params: [],
        fields: [
          { name: __gh_s("cyan_pulls"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
          { name: __gh_s("ember_pulls"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
          { name: __gh_s("cyan_wins"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
          { name: __gh_s("ember_wins"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
          { name: __gh_s("round"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
          { name: __gh_s("total_pulls"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
        ],
      },
    },
  ],
  events: [
    {
      name: { crate_name: __gh_s("tugofwar"), major: __gh_s("0.1"), module_path: __gh_s("tugofwar"), declared: __gh_s("PullEvent") },
      signature: __gh_protocol.topic(__gh_protocol_utils.fromHex("bb76c64956377b562147d2b3359426fcd080c04d4626fcea4a4b4e8650701b2b")),
      topics: [
        { name: __gh_s("delegation"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
      ],
      fields: [
        { name: __gh_s("team"), ty: { v: __gh_contract_spec.ContractTypeKind.U32 } },
        { name: __gh_s("power"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
      ],
    },
    {
      name: { crate_name: __gh_s("tugofwar"), major: __gh_s("0.1"), module_path: __gh_s("tugofwar"), declared: __gh_s("RoundEvent") },
      signature: __gh_protocol.topic(__gh_protocol_utils.fromHex("ec3b87cf3e72d01420817215456dc77ad4f0a7b959524b49477826df1f357ba1")),
      topics: [
        { name: __gh_s("delegation"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
      ],
      fields: [
        { name: __gh_s("round"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
        { name: __gh_s("winner"), ty: { v: __gh_contract_spec.ContractTypeKind.U32 } },
        { name: __gh_s("cyan_pulls"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
        { name: __gh_s("ember_pulls"), ty: { v: __gh_contract_spec.ContractTypeKind.U64 } },
      ],
    },
  ],
};

const __gh_codecs = __gh_client_contract.createContractCodecContext(spec.type_defs);

export const FlybyApp = {
  v0_1: {
    /** Declared effect: stateChanging. Author declaration; not compiler/runtime enforced. */
    flybyReceive: __gh_client_contract.defineContractMethod<
      FlybyApp.v0_1.FlybyReceiveArgs,
      FlybyApp.v0_1.FlybyReceiveResult,
      FlybyApp.v0_1.DeclaredException
    >({
      interfaceName: "FlybyApp",
      interfaceVersion: "0.1.0",
      abiName: "flyby_receive",
      publicName: "flybyReceive",
      entrypoint: __gh_entrypoints.FlybyApp.v0_1.flybyReceive,
      effect: spec.interfaces[0]!.methods[0]!.effect,
      args: [
        {
          abiName: "delegation",
          publicName: "delegation",
          type: spec.interfaces[0]!.methods[0]!.args[0]!.ty,
        },
        {
          abiName: "app",
          publicName: "app",
          type: spec.interfaces[0]!.methods[0]!.args[1]!.ty,
        },
        {
          abiName: "key",
          publicName: "key",
          type: spec.interfaces[0]!.methods[0]!.args[2]!.ty,
        },
        {
          abiName: "state",
          publicName: "state",
          type: spec.interfaces[0]!.methods[0]!.args[3]!.ty,
        },
        {
          abiName: "data",
          publicName: "data",
          type: spec.interfaces[0]!.methods[0]!.args[4]!.ty,
        },
      ],
      returnType: spec.interfaces[0]!.methods[0]!.return_type,
      throws: [
      ],
      codecs: __gh_codecs,
    }),
    /** Declared effect: stateChanging. Author declaration; not compiler/runtime enforced. */
    flybyRelease: __gh_client_contract.defineContractMethod<
      FlybyApp.v0_1.FlybyReleaseArgs,
      FlybyApp.v0_1.FlybyReleaseResult,
      FlybyApp.v0_1.DeclaredException
    >({
      interfaceName: "FlybyApp",
      interfaceVersion: "0.1.0",
      abiName: "flyby_release",
      publicName: "flybyRelease",
      entrypoint: __gh_entrypoints.FlybyApp.v0_1.flybyRelease,
      effect: spec.interfaces[0]!.methods[1]!.effect,
      args: [
        {
          abiName: "delegation",
          publicName: "delegation",
          type: spec.interfaces[0]!.methods[1]!.args[0]!.ty,
        },
      ],
      returnType: spec.interfaces[0]!.methods[1]!.return_type,
      throws: [
      ],
      codecs: __gh_codecs,
    }),
  },
} as const;

export const TugOfWar = {
  v0_1: {
    arena: __gh_client_contract.defineContractMethod<
      TugOfWar.v0_1.ArenaArgs,
      TugOfWar.v0_1.ArenaResult,
      TugOfWar.v0_1.DeclaredException
    >({
      interfaceName: "TugOfWar",
      interfaceVersion: "0.1.0",
      abiName: "arena",
      publicName: "arena",
      entrypoint: __gh_entrypoints.TugOfWar.v0_1.arena,
      effect: spec.interfaces[1]!.methods[0]!.effect,
      args: [
        {
          abiName: "delegation",
          publicName: "delegation",
          type: spec.interfaces[1]!.methods[0]!.args[0]!.ty,
        },
      ],
      returnType: spec.interfaces[1]!.methods[0]!.return_type,
      throws: [
        {
          selector: 0x803d5d679bb441e4n,
          name: "TugOfWarError",
          type: spec.interfaces[1]!.throws[0]!.ty,
        },
      ],
      codecs: __gh_codecs,
    }),
    commit: __gh_client_contract.defineContractMethod<
      TugOfWar.v0_1.CommitArgs,
      TugOfWar.v0_1.CommitResult,
      TugOfWar.v0_1.DeclaredException
    >({
      interfaceName: "TugOfWar",
      interfaceVersion: "0.1.0",
      abiName: "commit",
      publicName: "commit",
      entrypoint: __gh_entrypoints.TugOfWar.v0_1.commit,
      effect: spec.interfaces[1]!.methods[1]!.effect,
      args: [
        {
          abiName: "delegation",
          publicName: "delegation",
          type: spec.interfaces[1]!.methods[1]!.args[0]!.ty,
        },
      ],
      returnType: spec.interfaces[1]!.methods[1]!.return_type,
      throws: [
        {
          selector: 0x803d5d679bb441e4n,
          name: "TugOfWarError",
          type: spec.interfaces[1]!.throws[0]!.ty,
        },
      ],
      codecs: __gh_codecs,
    }),
    initialize: __gh_client_contract.defineContractMethod<
      TugOfWar.v0_1.InitializeArgs,
      TugOfWar.v0_1.InitializeResult,
      TugOfWar.v0_1.DeclaredException
    >({
      interfaceName: "TugOfWar",
      interfaceVersion: "0.1.0",
      abiName: "initialize",
      publicName: "initialize",
      entrypoint: __gh_entrypoints.TugOfWar.v0_1.initialize,
      effect: spec.interfaces[1]!.methods[2]!.effect,
      args: [
        {
          abiName: "config",
          publicName: "config",
          type: spec.interfaces[1]!.methods[2]!.args[0]!.ty,
        },
      ],
      returnType: spec.interfaces[1]!.methods[2]!.return_type,
      throws: [
        {
          selector: 0x803d5d679bb441e4n,
          name: "TugOfWarError",
          type: spec.interfaces[1]!.throws[0]!.ty,
        },
      ],
      codecs: __gh_codecs,
    }),
    pull: __gh_client_contract.defineContractMethod<
      TugOfWar.v0_1.PullArgs,
      TugOfWar.v0_1.PullResult,
      TugOfWar.v0_1.DeclaredException
    >({
      interfaceName: "TugOfWar",
      interfaceVersion: "0.1.0",
      abiName: "pull",
      publicName: "pull",
      entrypoint: __gh_entrypoints.TugOfWar.v0_1.pull,
      effect: spec.interfaces[1]!.methods[3]!.effect,
      args: [
        {
          abiName: "delegation",
          publicName: "delegation",
          type: spec.interfaces[1]!.methods[3]!.args[0]!.ty,
        },
        {
          abiName: "team",
          publicName: "team",
          type: spec.interfaces[1]!.methods[3]!.args[1]!.ty,
        },
        {
          abiName: "power",
          publicName: "power",
          type: spec.interfaces[1]!.methods[3]!.args[2]!.ty,
        },
      ],
      returnType: spec.interfaces[1]!.methods[3]!.return_type,
      throws: [
        {
          selector: 0x803d5d679bb441e4n,
          name: "TugOfWarError",
          type: spec.interfaces[1]!.throws[0]!.ty,
        },
      ],
      codecs: __gh_codecs,
    }),
    settleRound: __gh_client_contract.defineContractMethod<
      TugOfWar.v0_1.SettleRoundArgs,
      TugOfWar.v0_1.SettleRoundResult,
      TugOfWar.v0_1.DeclaredException
    >({
      interfaceName: "TugOfWar",
      interfaceVersion: "0.1.0",
      abiName: "settle_round",
      publicName: "settleRound",
      entrypoint: __gh_entrypoints.TugOfWar.v0_1.settleRound,
      effect: spec.interfaces[1]!.methods[4]!.effect,
      args: [
        {
          abiName: "delegation",
          publicName: "delegation",
          type: spec.interfaces[1]!.methods[4]!.args[0]!.ty,
        },
      ],
      returnType: spec.interfaces[1]!.methods[4]!.return_type,
      throws: [
        {
          selector: 0x803d5d679bb441e4n,
          name: "TugOfWarError",
          type: spec.interfaces[1]!.throws[0]!.ty,
        },
      ],
      codecs: __gh_codecs,
    }),
  },
} as const;

export const tugofwar = {
  v0_1: {
    PullEvent: __gh_client_contract.defineContractEvent<
      "PullEvent",
      tugofwar.v0_1.PullEvent["topics"],
      tugofwar.v0_1.PullEvent["fields"],
      tugofwar.v0_1.PullEventFilter
    >({
      name: "PullEvent",
      signature: spec.events[0]!.signature,
      topics: [
        {
          name: "delegation",
          type: spec.events[0]!.topics[0]!.ty,
          representation: "u64",
        },
      ],
      fields: [
        { name: "team", type: spec.events[0]!.fields[0]!.ty },
        { name: "power", type: spec.events[0]!.fields[1]!.ty },
      ],
      codecs: __gh_codecs,
    }),
    RoundEvent: __gh_client_contract.defineContractEvent<
      "RoundEvent",
      tugofwar.v0_1.RoundEvent["topics"],
      tugofwar.v0_1.RoundEvent["fields"],
      tugofwar.v0_1.RoundEventFilter
    >({
      name: "RoundEvent",
      signature: spec.events[1]!.signature,
      topics: [
        {
          name: "delegation",
          type: spec.events[1]!.topics[0]!.ty,
          representation: "u64",
        },
      ],
      fields: [
        { name: "round", type: spec.events[1]!.fields[0]!.ty },
        { name: "winner", type: spec.events[1]!.fields[1]!.ty },
        { name: "cyan_pulls", type: spec.events[1]!.fields[2]!.ty },
        { name: "ember_pulls", type: spec.events[1]!.fields[3]!.ty },
      ],
      codecs: __gh_codecs,
    }),
    TugOfWarError: {
      "AlreadyInitialized": 1n,
      "Stranger": 2n,
      "NotAllowed": 3n,
      "NotHere": 4n,
      "BadState": 5n,
      "BadTeam": 6n,
      "RoundNotReady": 7n,
    },
  },
} as const;

export type FlybyAppEvent = tugofwar.v0_1.PullEvent | tugofwar.v0_1.RoundEvent;

export function decodeEvent(__gh_event: { topics: globalThis.Uint8Array[]; data: globalThis.Uint8Array }): FlybyAppEvent | null {
  return tugofwar.v0_1.PullEvent.decode(__gh_event) ?? tugofwar.v0_1.RoundEvent.decode(__gh_event);
}

// The types the namespaces above refer to, under names no declaration can capture.
export namespace __gh_codegen {
  export type flyby_engine$v0_1$StellarAddress = flyby_engine.v0_1.StellarAddress;
  export type tugofwar$v0_1$Config = tugofwar.v0_1.Config;
  export type tugofwar$v0_1$TugOfWarError = tugofwar.v0_1.TugOfWarError;
  export type tugofwar$v0_1$record$Arena = tugofwar.v0_1.record.Arena;
}
