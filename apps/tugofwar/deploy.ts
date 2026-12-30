// Puts Tug-of-War on Stellar and on a session. Usage: see ../launch.ts

import { gas } from "@flyby/sdk";
import { TugOfWar } from "./src/tugofwar.ts";
import { Client as Home } from "@flyby/sdk/bindings/stellar/tugofwar/index.js";
import { launch } from "../launch.ts";

await launch({
  stellar: "flyby_tugofwar",
  engine: "tugofwar.rv32a",
  Home,
  initialize: (at, { port, home, tasks }) =>
    TugOfWar.v0_1.initialize.invocation(at, gas(), { config: { port, home, tasks } }),
  join: (home, session) => home.open(session),
  lends: { key: "arena", close: (home) => home.close(), rollback: (home) => home.rollback() },
});
