import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("Release2", (module) => {
  const initialOwner = module.getParameter("initialOwner");
  const initialRecorder = module.getParameter("initialRecorder");
  const receiptRegistry = module.getParameter("receiptRegistry");

  const agents = module.contract("AgentRegistry", [initialOwner]);
  const reputation = module.contract("ReputationRegistry", [
    initialOwner,
    initialRecorder,
    receiptRegistry,
  ]);

  return { agents, reputation };
});
